import type {
  CharacterCard,
  ChatSession,
  ComfyWorkflowConfig,
  GeneratedMediaItem,
  LocalStackConfig,
  LorebookEntry,
  MemoryChunk,
  PerGensGenerator,
  PerGensPlugin,
  RegexRule,
} from '../types';

import type { VoiceCallSettings } from '../engine/voiceCall';

export const STORAGE_KEY = 'hearthlocal_studio_v1';

export interface HearthLocalState {
  characters: CharacterCard[];
  sessions: Record<string, ChatSession>;
  lorebook: LorebookEntry[];
  memories: MemoryChunk[];
  plugins: PerGensPlugin[];
  generators: PerGensGenerator[];
  regexRules: RegexRule[];
  comfyWorkflow: ComfyWorkflowConfig;
  gallery: GeneratedMediaItem[];
  stackConfig: LocalStackConfig;
  voiceCallSettings?: VoiceCallSettings;
  activeCharacterId: string;
  theme: 'dark' | 'light';
}

export function loadLocalState<T>(fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<T>;
    return { ...fallback, ...parsed };
  } catch {
    return fallback;
  }
}

export function saveLocalState(state: HearthLocalState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota overflow gracefully
  }
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadBinaryFile(filename: string, bytes: Uint8Array, mime: string): void {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
