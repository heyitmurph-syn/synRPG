import type { ChatMessage, LorebookEntry, MemoryChunk } from '../types';

/**
 * Rough token estimator (approx 4 chars per token for English prose, clamped >= 1).
 */
export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

export function getActiveMessageText(message: ChatMessage): string {
  return message.swipes[message.activeSwipe] ?? message.swipes[0] ?? '';
}

function matchesKey(haystack: string, key: string, caseSensitive: boolean, useRegex: boolean): boolean {
  const cleanKey = key.trim();
  if (!cleanKey) return false;

  if (useRegex) {
    try {
      const regex = new RegExp(cleanKey, caseSensitive ? '' : 'i');
      return regex.test(haystack);
    } catch {
      return false;
    }
  }

  if (caseSensitive) {
    return haystack.includes(cleanKey);
  }
  return haystack.toLowerCase().includes(cleanKey.toLowerCase());
}

export interface LorebookScanResult {
  triggered: LorebookEntry[];
  beforeChar: LorebookEntry[];
  afterChar: LorebookEntry[];
  usedTokens: number;
  skippedByBudget: LorebookEntry[];
}

/**
 * Scans recent chat messages against Lorebook entries, honoring constant flags,
 * scan depth, primary + secondary keys (AND / NOT), priority order, and token budget.
 */
export function scanLorebook(
  entries: LorebookEntry[],
  messages: ChatMessage[],
  tokenBudget: number
): LorebookScanResult {
  const enabledEntries = entries
    .filter((entry) => entry.enabled)
    .sort((a, b) => b.priority - a.priority);

  const triggered: LorebookEntry[] = [];
  const skippedByBudget: LorebookEntry[] = [];
  let usedTokens = 0;

  for (const entry of enabledEntries) {
    let matched = entry.constant;

    if (!matched) {
      const depth = Math.max(1, entry.scanDepth || 4);
      const recentSlice = messages.slice(-depth);
      const haystack = recentSlice.map(getActiveMessageText).join('\n');

      const primaryHit = entry.keys.some((key) =>
        matchesKey(haystack, key, entry.caseSensitive, entry.useRegex)
      );

      if (primaryHit) {
        if (entry.secondaryKeys.length === 0) {
          matched = true;
        } else {
          const secondaryHit = entry.secondaryKeys.some((key) =>
            matchesKey(haystack, key, entry.caseSensitive, entry.useRegex)
          );
          matched = entry.secondaryLogic === 'AND' ? secondaryHit : !secondaryHit;
        }
      }
    }

    if (!matched) continue;

    const cost = estimateTokens(entry.content);
    if (usedTokens + cost <= tokenBudget) {
      triggered.push(entry);
      usedTokens += cost;
    } else {
      skippedByBudget.push(entry);
    }
  }

  return {
    triggered,
    beforeChar: triggered.filter((e) => e.insertionPosition === 'before_char'),
    afterChar: triggered.filter((e) => e.insertionPosition === 'after_char'),
    usedTokens,
    skippedByBudget,
  };
}

/**
 * Cosine similarity for real embedding vectors from Ollama (nomic-embed-text / bge-m3).
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'were',
  'your', 'into', 'about', 'there', 'their', 'what', 'when', 'where',
  'which', 'would', 'could', 'should', 'been', 'being', 'they', 'them',
]);

function tokenizeForLocalRag(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !STOP_WORDS.has(tok));
}

export interface RetrievedMemory {
  chunk: MemoryChunk;
  score: number;
  method: 'vector' | 'lexical';
}

/**
 * Retrieves top-K relevant memory chunks using Ollama cosine vector similarity
 * when embeddings exist, or deterministic offline TF-IDF/Jaccard fallback when air-gapped.
 */
export function retrieveMemories(
  query: string,
  chunks: MemoryChunk[],
  topK = 3,
  queryEmbedding?: number[]
): RetrievedMemory[] {
  if (chunks.length === 0 || !query.trim()) return [];

  const queryTokens = tokenizeForLocalRag(query);
  const querySet = new Set(queryTokens);

  const scored: RetrievedMemory[] = chunks.map((chunk) => {
    if (queryEmbedding && chunk.embedding && chunk.embedding.length === queryEmbedding.length) {
      return {
        chunk,
        score: cosineSimilarity(queryEmbedding, chunk.embedding),
        method: 'vector',
      };
    }

    const docTokens = tokenizeForLocalRag(chunk.text);
    if (docTokens.length === 0 || querySet.size === 0) {
      return { chunk, score: 0, method: 'lexical' };
    }

    let overlap = 0;
    const seen = new Set<string>();
    for (const tok of docTokens) {
      if (querySet.has(tok) && !seen.has(tok)) {
        overlap++;
        seen.add(tok);
      }
    }
    const union = querySet.size + new Set(docTokens).size - overlap;
    const score = union > 0 ? overlap / Math.sqrt(querySet.size * new Set(docTokens).size) : 0;
    return { chunk, score, method: 'lexical' };
  });

  return scored
    .filter((item) => item.score > 0.08)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
