export interface MacroContext {
  charName: string;
  userName: string;
  lastMessage?: string;
  tables?: Record<string, string[]>;
  rng?: () => number;
  now?: Date;
}

export interface DiceRollResult {
  expression: string;
  rolls: number[];
  modifier: number;
  total: number;
}

/**
 * Deterministic mulberry32 PRNG for reproducible tests or seeded runs.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Parses and rolls RPG dice expressions like "2d6+3", "1d20-1", "d100".
 */
export function rollDice(
  expression: string,
  rng: () => number = Math.random
): DiceRollResult | null {
  const cleaned = expression.trim().toLowerCase().replace(/\s+/g, '');
  const match = /^(\d*)d(\d+)([+-]\d+)?$/.exec(cleaned);
  if (!match) return null;

  const count = Math.min(Math.max(parseInt(match[1] || '1', 10), 1), 100);
  const sides = Math.min(Math.max(parseInt(match[2], 10), 2), 1000);
  const modifier = match[3] ? parseInt(match[3], 10) : 0;

  const rolls: number[] = [];
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const val = Math.floor(rng() * sides) + 1;
    rolls.push(val);
    sum += val;
  }

  return {
    expression: `${count}d${sides}${modifier === 0 ? '' : modifier > 0 ? `+${modifier}` : modifier}`,
    rolls,
    modifier,
    total: sum + modifier,
  };
}

/**
 * Picks a weighted option from Perchance-style syntax like:
 *   "silver coin^3" -> weight 3
 *   "ancient relic^0.5" -> weight 0.5
 *   "rusty key" -> weight 1
 */
export function pickWeightedOption(options: string[], rng: () => number = Math.random): string {
  if (options.length === 0) return '';
  const parsed = options.map((raw) => {
    const weightMatch = /\^(\d+(?:\.\d+)?)\s*$/.exec(raw);
    if (weightMatch) {
      const weight = Math.max(parseFloat(weightMatch[1]), 0.0001);
      return {
        text: raw.slice(0, weightMatch.index),
        weight,
      };
    }
    return { text: raw, weight: 1 };
  });

  const totalWeight = parsed.reduce((acc, item) => acc + item.weight, 0);
  let cursor = rng() * totalWeight;
  for (const item of parsed) {
    cursor -= item.weight;
    if (cursor <= 0) return item.text;
  }
  return parsed[parsed.length - 1].text;
}

/**
 * Splits top-level pipe-delimited options inside a single {...} block without
 * breaking nested braces.
 */
function splitTopLevelPipes(content: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    if (ch === '{') depth++;
    else if (ch === '}') depth = Math.max(0, depth - 1);
    else if (ch === '|' && depth === 0) {
      parts.push(content.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(content.slice(start));
  return parts;
}

/**
 * Evaluates SillyTavern macros ({{char}}, {{user}}, {{time}}, {{date}}, {{roll:2d6}})
 * AND Perchance / PerGens procedural grammar ({a|b^2|c}, [tableName]) recursively.
 */
export function evaluatePerGensTemplate(
  input: string,
  ctx: MacroContext,
  maxDepth = 12
): string {
  const rng = ctx.rng ?? Math.random;
  const now = ctx.now ?? new Date();
  const tables = ctx.tables ?? {};

  const resolveStep = (text: string, depth: number): string => {
    if (depth >= maxDepth) return text;
    let out = text;

    // 1. Standard SillyTavern macros
    out = out.replace(/\{\{char\}\}/gi, ctx.charName);
    out = out.replace(/\{\{user\}\}/gi, ctx.userName);
    out = out.replace(/\{\{time\}\}/gi, now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    out = out.replace(/\{\{date\}\}/gi, now.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' }));
    if (ctx.lastMessage !== undefined) {
      out = out.replace(/\{\{lastMessage\}\}/gi, ctx.lastMessage);
    }

    // 2. Dice macro {{roll:2d6+1}}
    out = out.replace(/\{\{roll:([^}]+)\}\}/gi, (_, expr: string) => {
      const res = rollDice(expr, rng);
      if (!res) return `[invalid roll: ${expr}]`;
      return `${res.total} (${res.expression}: ${res.rolls.join('+')}${res.modifier ? (res.modifier > 0 ? `+${res.modifier}` : res.modifier) : ''})`;
    });

    // 3. Perchance table lookups [tableName]
    out = out.replace(/\[([a-zA-Z0-9_-]+)\]/g, (full, key: string) => {
      const list = tables[key];
      if (!list || list.length === 0) return full;
      const chosen = pickWeightedOption(list, rng);
      return resolveStep(chosen, depth + 1);
    });

    // 4. Perchance curly choices {a|b|c} (skip double-brace {{...}})
    let result = '';
    let i = 0;
    while (i < out.length) {
      if (out[i] === '{' && out[i + 1] !== '{') {
        let braceDepth = 1;
        let j = i + 1;
        while (j < out.length && braceDepth > 0) {
          if (out[j] === '{') braceDepth++;
          else if (out[j] === '}') braceDepth--;
          j++;
        }
        if (braceDepth === 0) {
          const inner = out.slice(i + 1, j - 1);
          const options = splitTopLevelPipes(inner);
          const picked = pickWeightedOption(options, rng);
          result += resolveStep(picked, depth + 1);
          i = j;
          continue;
        }
      }
      result += out[i];
      i++;
    }

    return result;
  };

  return resolveStep(input, 0);
}

/**
 * Parses a Perchance-style plain-text table block into Record<string, string[]>.
 * Format:
 *   weather
 *     cold coastal fog^2
 *     driving rain
 *   rumor
 *     the harbor bell rang twice
 */
export function parseTableDefinition(source: string): Record<string, string[]> {
  const tables: Record<string, string[]> = {};
  let currentKey: string | null = null;

  for (const rawLine of source.split(/\r?\n/)) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;
    const isIndented = /^\s+/.test(rawLine);
    if (!isIndented) {
      currentKey = rawLine.trim().replace(/:$/, '');
      if (!tables[currentKey]) {
        tables[currentKey] = [];
      }
    } else if (currentKey) {
      tables[currentKey].push(rawLine.trim());
    }
  }
  return tables;
}

export function serializeTableDefinition(tables: Record<string, string[]>): string {
  return Object.entries(tables)
    .map(([key, rows]) => `${key}\n${rows.map((row) => `  ${row}`).join('\n')}`)
    .join('\n\n');
}
