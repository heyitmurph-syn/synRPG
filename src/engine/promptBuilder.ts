import type {
  CharacterCard,
  ChatSession,
  LocalStackConfig,
  LorebookEntry,
  MemoryChunk,
  PerGensPlugin,
  RegexRule,
} from '../types';
import { estimateTokens, getActiveMessageText, retrieveMemories, scanLorebook } from './lorebook';
import { evaluatePerGensTemplate, rollDice } from './pergens';

export interface AssembledPromptMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  label: string;
}

export interface PromptAssemblyResult {
  messages: AssembledPromptMessage[];
  totalTokens: number;
  maxTokens: number;
  triggeredLore: LorebookEntry[];
  skippedLore: LorebookEntry[];
  retrievedMemories: MemoryChunk[];
  historyIncludedCount: number;
  historyDroppedCount: number;
  breakdown: {
    systemAndChar: number;
    lorebook: number;
    memoriesAndPlugins: number;
    history: number;
  };
}

/**
 * Safely applies SillyTavern-style Regex scripts to input or output text.
 */
export function applyRegexRules(
  text: string,
  rules: RegexRule[],
  scope: 'ai_output' | 'user_input'
): string {
  let result = text;
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (rule.scope !== 'both' && rule.scope !== scope) continue;
    if (!rule.pattern) continue;
    try {
      const safeFlags = rule.flags.replace(/[^gimsuy]/g, '') || 'g';
      const regex = new RegExp(rule.pattern, safeFlags);
      result = result.replace(regex, rule.replacement);
    } catch {
      // Ignore malformed user regex cleanly without crashing runtime
    }
  }
  return result;
}

/**
 * Builds the PerGens active plugin system directive string injected into prompt context.
 */
export function buildPluginDirectives(
  plugins: PerGensPlugin[],
  session: ChatSession,
  character: CharacterCard
): string {
  const parts: string[] = [];

  const director = plugins.find((p) => p.id === 'scene_director' && p.enabled);
  if (director) {
    parts.push(
      `[Scene Director] Tone: ${director.settings.tone}. Pacing: ${director.settings.pacing}. Perspective: ${director.settings.pov}. Target length: ${director.settings.paragraphCount} paragraphs.`
    );
  }

  const stateHud = plugins.find((p) => p.id === 'state_hud' && p.enabled);
  if (stateHud) {
    const t = session.tracker;
    parts.push(
      `[Character State] Location: ${t.location} | Time: ${t.timeOfDay} | Mood: ${t.mood} | Condition: ${t.health}/${t.maxHealth} | Objective: ${t.activeObjective} | Inventory: ${t.inventory.join(', ') || 'None'}.`
    );
  }

  const visual = plugins.find((p) => p.id === 'visual_prompter' && p.enabled);
  if (visual && visual.settings.appendImageTag) {
    parts.push(
      `[Visual Prompter] Keep sensory visual details grounded for ComfyUI scene extraction (style hint: ${character.comfyPromptPrefix || 'cinematic painterly'}).`
    );
  }

  if (session.summary.trim()) {
    parts.push(`[Episodic Memory Summary]\n${session.summary.trim()}`);
  }

  return parts.join('\n');
}

/**
 * Assembles the full SillyTavern prompt stack respecting context window,
 * lorebook budget, Author's Note injection depth, and local RAG memories.
 */
export function assemblePrompt(params: {
  character: CharacterCard;
  session: ChatSession;
  lorebook: LorebookEntry[];
  memories: MemoryChunk[];
  plugins: PerGensPlugin[];
  config: LocalStackConfig;
}): PromptAssemblyResult {
  const { character, session, lorebook, memories, plugins, config } = params;
  const macroCtx = {
    charName: character.name,
    userName: session.personaName || 'Traveler',
  };

  const expand = (text: string) => evaluatePerGensTemplate(text, macroCtx);

  const loreScan = scanLorebook(lorebook, session.messages, config.lorebookTokenBudget);

  const latestQuery = session.messages
    .slice(-2)
    .map(getActiveMessageText)
    .join(' ');
  const charMemories = memories.filter(
    (m) => m.characterId === character.id || m.characterId === 'global'
  );
  const retrieved = retrieveMemories(latestQuery, charMemories, 3);

  const systemSections: string[] = [];
  const baseSystem = expand(
    character.systemPrompt ||
      `Write {{char}}'s next reply in a grounded, immersive roleplay with {{user}}. Stay consistent with character voice, setting details, and prior events.`
  );
  systemSections.push(baseSystem);

  if (loreScan.beforeChar.length > 0) {
    systemSections.push(
      `[World Lore]\n${loreScan.beforeChar.map((e) => expand(e.content)).join('\n')}`
    );
  }

  const charBlock = [
    `[Character: ${character.name}]`,
    character.description ? `Description: ${expand(character.description)}` : '',
    character.personality ? `Personality: ${expand(character.personality)}` : '',
    character.scenario ? `Scenario: ${expand(character.scenario)}` : '',
    session.personaDescription
      ? `[User Persona: ${macroCtx.userName}]\n${expand(session.personaDescription)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
  systemSections.push(charBlock);

  if (character.exampleDialogue.trim()) {
    systemSections.push(`[Example Dialogue]\n${expand(character.exampleDialogue)}`);
  }

  if (loreScan.afterChar.length > 0) {
    systemSections.push(
      `[Additional Lore]\n${loreScan.afterChar.map((e) => expand(e.content)).join('\n')}`
    );
  }

  const pluginText = buildPluginDirectives(plugins, session, character);
  const memoryText =
    retrieved.length > 0
      ? `[Recalled Memories]\n${retrieved.map((r) => `- ${r.chunk.text}`).join('\n')}`
      : '';

  if (memoryText) systemSections.push(memoryText);
  if (pluginText) systemSections.push(pluginText);

  const systemPromptContent = systemSections.join('\n\n');
  const systemAndCharTokens = estimateTokens(baseSystem) + estimateTokens(charBlock) + estimateTokens(character.exampleDialogue);
  const memoriesAndPluginsTokens = estimateTokens(pluginText) + estimateTokens(memoryText);

  const reservedForReply = Math.min(config.maxResponseTokens, Math.floor(config.contextWindow * 0.35));
  const authorsNoteExpanded = session.authorsNote.trim()
    ? `[Author's Note] ${expand(session.authorsNote)}`
    : '';
  const authorsNoteTokens = estimateTokens(authorsNoteExpanded);

  const availableForHistory = Math.max(
    256,
    config.contextWindow -
      reservedForReply -
      estimateTokens(systemPromptContent) -
      authorsNoteTokens
  );

  // Fill history newest-first until budget is reached
  const chosenHistory: AssembledPromptMessage[] = [];
  let historyTokens = 0;

  for (let i = session.messages.length - 1; i >= 0; i--) {
    const msg = session.messages[i];
    const content = getActiveMessageText(msg);
    const cost = estimateTokens(content) + 4;
    if (historyTokens + cost > availableForHistory && chosenHistory.length > 0) {
      break;
    }
    chosenHistory.unshift({
      role: msg.role === 'user' ? 'user' : msg.role === 'assistant' ? 'assistant' : 'system',
      content,
      label: msg.senderName,
    });
    historyTokens += cost;
  }

  // Inject Author's Note at configured depth from the end of history
  if (authorsNoteExpanded) {
    const depth = Math.max(0, Math.min(session.authorsNoteDepth, chosenHistory.length));
    const insertIdx = chosenHistory.length - depth;
    chosenHistory.splice(insertIdx, 0, {
      role: 'system',
      content: authorsNoteExpanded,
      label: "Author's Note",
    });
  }

  const assembled: AssembledPromptMessage[] = [
    { role: 'system', content: systemPromptContent, label: 'System & Character Context' },
    ...chosenHistory,
  ];

  const totalTokens =
    estimateTokens(systemPromptContent) + historyTokens + authorsNoteTokens;

  return {
    messages: assembled,
    totalTokens,
    maxTokens: config.contextWindow,
    triggeredLore: loreScan.triggered,
    skippedLore: loreScan.skippedByBudget,
    retrievedMemories: retrieved.map((r) => r.chunk),
    historyIncludedCount: chosenHistory.length - (authorsNoteExpanded ? 1 : 0),
    historyDroppedCount: Math.max(
      0,
      session.messages.length - (chosenHistory.length - (authorsNoteExpanded ? 1 : 0))
    ),
    breakdown: {
      systemAndChar: systemAndCharTokens,
      lorebook: loreScan.usedTokens,
      memoriesAndPlugins: memoriesAndPluginsTokens + authorsNoteTokens,
      history: historyTokens,
    },
  };
}

export type SlashCommandAction =
  | { type: 'none' }
  | { type: 'roll'; output: string }
  | { type: 'sys'; output: string }
  | { type: 'imagine'; prompt: string }
  | { type: 'remember'; text: string }
  | { type: 'state'; field: string; value: string }
  | { type: 'help'; output: string };

/**
 * Parses SillyTavern / PerGens-style slash commands in the chat composer.
 */
export function parseSlashCommand(input: string, rng: () => number = Math.random): SlashCommandAction {
  const trimmed = input.trim();
  if (!trimmed.startsWith('/')) return { type: 'none' };

  const spaceIdx = trimmed.indexOf(' ');
  const cmd = (spaceIdx === -1 ? trimmed.slice(1) : trimmed.slice(1, spaceIdx)).toLowerCase();
  const arg = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim();

  switch (cmd) {
    case 'roll': {
      const expr = arg || '1d20';
      const rolled = rollDice(expr, rng);
      if (!rolled) {
        return {
          type: 'roll',
          output: `Invalid dice syntax "${expr}". Try /roll 2d6+3 or /roll 1d20.`,
        };
      }
      return {
        type: 'roll',
        output: `Rolled ${rolled.expression} -> ${rolled.total} [${rolled.rolls.join(', ')}]${
          rolled.modifier ? ` (${rolled.modifier > 0 ? `+${rolled.modifier}` : rolled.modifier})` : ''
        }`,
      };
    }
    case 'sys':
    case 'narrate':
      return {
        type: 'sys',
        output: arg || 'The room falls quiet for a beat, waiting for the next move.',
      };
    case 'imagine':
    case 'img':
      return {
        type: 'imagine',
        prompt: arg,
      };
    case 'remember':
    case 'pin':
      return {
        type: 'remember',
        text: arg,
      };
    case 'state': {
      const eqIdx = arg.indexOf('=');
      if (eqIdx === -1) {
        return {
          type: 'help',
          output: 'Usage: /state location=Harbor Pier or /state mood=Guarded or /state item=Brass Key',
        };
      }
      return {
        type: 'state',
        field: arg.slice(0, eqIdx).trim().toLowerCase(),
        value: arg.slice(eqIdx + 1).trim(),
      };
    }
    case 'help':
      return {
        type: 'help',
        output:
          'Commands: /roll 2d6+2 · /sys <narration> · /imagine <scene prompt> · /remember <fact> · /state location=<place>',
      };
    default:
      return { type: 'none' };
  }
}
