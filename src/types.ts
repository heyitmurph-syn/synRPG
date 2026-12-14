export type WorkspaceTab =
  | 'chat'
  | 'voice'
  | 'characters'
  | 'lorebook'
  | 'plugins'
  | 'comfyui'
  | 'stack';

export type VramTier = '8gb' | '12gb' | '16gb' | '24gb';

export interface CharacterCard {
  id: string;
  name: string;
  tagline: string;
  avatar: string;
  description: string;
  personality: string;
  scenario: string;
  firstMessage: string;
  alternateGreetings: string[];
  exampleDialogue: string;
  systemPrompt: string;
  creatorNotes: string;
  tags: string[];
  voiceId: string;
  comfyPromptPrefix: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  senderName: string;
  swipes: string[];
  activeSwipe: number;
  timestamp: string;
  imageUrl?: string;
  imagePrompt?: string;
  triggeredLoreIds?: string[];
  generatedBy?: 'ollama' | 'sandbox' | 'command';
  tokenEstimate?: number;
}

export interface CharacterStateTracker {
  location: string;
  mood: string;
  timeOfDay: string;
  health: number;
  maxHealth: number;
  inventory: string[];
  relationships: Record<string, string>;
  activeObjective: string;
}

export interface ChatSession {
  id: string;
  characterId: string;
  title: string;
  personaName: string;
  personaDescription: string;
  authorsNote: string;
  authorsNoteDepth: number;
  messages: ChatMessage[];
  tracker: CharacterStateTracker;
  summary: string;
  updatedAt: string;
}

export interface LorebookEntry {
  id: string;
  title: string;
  keys: string[];
  secondaryKeys: string[];
  secondaryLogic: 'AND' | 'NOT';
  content: string;
  enabled: boolean;
  constant: boolean;
  caseSensitive: boolean;
  useRegex: boolean;
  priority: number;
  insertionPosition: 'before_char' | 'after_char';
  scanDepth: number;
  bookName: string;
}

export interface MemoryChunk {
  id: string;
  characterId: string;
  text: string;
  source: 'summary' | 'pinned' | 'chat';
  createdAt: string;
  embedding?: number[];
}

export type PluginId =
  | 'scene_director'
  | 'state_hud'
  | 'auto_summarizer'
  | 'visual_prompter'
  | 'dice_oracle'
  | 'regex_cleaner'
  | 'voice_router';

export interface PerGensPlugin {
  id: PluginId;
  name: string;
  category: 'Narrative' | 'Mechanics' | 'Media' | 'Memory' | 'Formatting';
  description: string;
  enabled: boolean;
  settings: Record<string, string | number | boolean>;
}

export interface PerGensGenerator {
  id: string;
  name: string;
  description: string;
  category: string;
  tables: Record<string, string[]>;
  template: string;
}

export interface RegexRule {
  id: string;
  name: string;
  pattern: string;
  replacement: string;
  flags: string;
  enabled: boolean;
  scope: 'ai_output' | 'user_input' | 'both';
}

export interface ComfyWorkflowConfig {
  checkpoint: string;
  loraName: string;
  loraStrength: number;
  positivePrefix: string;
  negativePrompt: string;
  width: number;
  height: number;
  steps: number;
  cfg: number;
  samplerName: string;
  scheduler: string;
  seed: number;
}

export interface GeneratedMediaItem {
  id: string;
  prompt: string;
  negativePrompt: string;
  imageUrl: string;
  checkpoint: string;
  width: number;
  height: number;
  steps: number;
  seed: number;
  createdAt: string;
  source: 'comfyui' | 'sample';
  characterId?: string;
}

export interface LocalStackConfig {
  ollamaUrl: string;
  ollamaModel: string;
  embeddingModel: string;
  visionModel: string;
  comfyUrl: string;
  ttsProvider: 'kokoro' | 'piper' | 'alltalk' | 'browser';
  ttsUrl: string;
  ttsVoice: string;
  sttUrl: string;
  contextWindow: number;
  maxResponseTokens: number;
  lorebookTokenBudget: number;
  temperature: number;
  topP: number;
  repeatPenalty: number;
  vramTier: VramTier;
  enableQdrant: boolean;
  qdrantUrl: string;
  proseFont: 'serif' | 'sans';
}

export interface ServiceProbeResult {
  id: 'ollama' | 'comfyui' | 'tts' | 'stt' | 'embeddings';
  status: 'idle' | 'checking' | 'connected' | 'unreachable';
  detail: string;
  latencyMs?: number;
  detectedModels?: string[];
}
