import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Cpu,
  Download,
  Image as ImageIcon,
  Menu,
  MessageSquare,
  Moon,
  Phone,
  Puzzle,
  Sun,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  CharacterCard,
  ChatSession,
  ComfyWorkflowConfig,
  GeneratedMediaItem,
  LocalStackConfig,
  ServiceProbeResult,
  WorkspaceTab,
} from './types';
import {
  SEED_CHARACTERS,
  SEED_COMFY_WORKFLOW,
  SEED_GALLERY,
  SEED_GENERATORS,
  SEED_LOREBOOK,
  SEED_MEMORIES,
  SEED_PLUGINS,
  SEED_REGEX_RULES,
  SEED_SESSIONS,
  SEED_STACK_CONFIG,
} from './data/seedData';
import {
  downloadTextFile,
  loadLocalState,
  saveLocalState,
  type HearthLocalState,
} from './utils/storage';
import {
  probeComfyUI,
  probeLocalStt,
  probeLocalTts,
  probeOllama,
} from './engine/localClients';
import { ChatStudioView } from './components/ChatStudioView';
import { VoiceCallView } from './components/VoiceCallView';
import { CharactersView } from './components/CharactersView';
import { LorebookView } from './components/LorebookView';
import { PluginsView } from './components/PluginsView';
import { ComfyMediaView } from './components/ComfyMediaView';
import { LocalStackView } from './components/LocalStackView';
import { DEFAULT_VOICE_CALL_SETTINGS, type VoiceCallSettings } from './engine/voiceCall';

const INITIAL_STATE: HearthLocalState = {
  characters: SEED_CHARACTERS,
  sessions: SEED_SESSIONS,
  lorebook: SEED_LOREBOOK,
  memories: SEED_MEMORIES,
  plugins: SEED_PLUGINS,
  generators: SEED_GENERATORS,
  regexRules: SEED_REGEX_RULES,
  comfyWorkflow: SEED_COMFY_WORKFLOW,
  gallery: SEED_GALLERY,
  stackConfig: SEED_STACK_CONFIG,
  voiceCallSettings: DEFAULT_VOICE_CALL_SETTINGS,
  activeCharacterId: SEED_CHARACTERS[0].id,
  theme: 'dark',
};

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'chat', label: 'Chat Studio', icon: MessageSquare },
  { id: 'voice', label: 'Voice Call', icon: Phone },
  { id: 'characters', label: 'Characters', icon: Users },
  { id: 'lorebook', label: 'Lorebook & RAG', icon: BookOpen },
  { id: 'plugins', label: 'PerGens Plugins', icon: Puzzle },
  { id: 'comfyui', label: 'ComfyUI Lab', icon: ImageIcon },
  { id: 'stack', label: 'Local Stack', icon: Cpu },
];

function createDefaultSession(character: CharacterCard): ChatSession {
  const now = new Date().toISOString();
  return {
    id: `session-${character.id}`,
    characterId: character.id,
    title: `${character.name} Session`,
    personaName: 'Rowan',
    personaDescription: 'Observant traveler carrying a notebook and brass compass.',
    authorsNote: '',
    authorsNoteDepth: 2,
    messages: [
      {
        id: `msg-${Date.now()}`,
        role: 'assistant',
        senderName: character.name,
        swipes: [character.firstMessage, ...character.alternateGreetings].filter(Boolean),
        activeSwipe: 0,
        timestamp: now,
        generatedBy: 'ollama',
      },
    ],
    tracker: {
      location: character.scenario.slice(0, 48) || 'Opening Scene',
      mood: 'Steady',
      timeOfDay: 'Evening',
      health: 100,
      maxHealth: 100,
      inventory: ['Journal', 'Lantern'],
      relationships: { [character.name]: 'Acquaintance' },
      activeObjective: 'Explore the opening scene',
    },
    summary: '',
    updatedAt: now,
  };
}

export default function App() {
  const [state, setState] = useState<HearthLocalState>(() => loadLocalState(INITIAL_STATE));
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('chat');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingComposerText, setPendingComposerText] = useState('');
  const [pendingComfyPrompt, setPendingComfyPrompt] = useState('');
  const [backupNotice, setBackupNotice] = useState<string | null>(null);

  const [probes, setProbes] = useState<
    Record<'ollama' | 'comfyui' | 'tts' | 'stt', ServiceProbeResult>
  >({
    ollama: {
      id: 'ollama',
      status: 'idle',
      detail: 'Click "Probe Local Services" once Ollama is running with OLLAMA_ORIGINS="*".',
    },
    comfyui: {
      id: 'comfyui',
      status: 'idle',
      detail: 'Start ComfyUI with --enable-cors-header "*" to render directly from chat.',
    },
    tts: {
      id: 'tts',
      status: 'idle',
      detail: 'Kokoro-FastAPI on 127.0.0.1:8880 or automatic OS Offline Voice fallback.',
    },
    stt: {
      id: 'stt',
      status: 'idle',
      detail: 'Optional Faster-Whisper or whisper.cpp server for offline voice dictation.',
    },
  });

  const backupInputRef = useRef<HTMLInputElement | null>(null);

  // Persist offline state to localStorage
  useEffect(() => {
    saveLocalState(state);
  }, [state]);

  // Keep <html class="dark"> in sync with theme toggle
  useEffect(() => {
    const root = document.documentElement;
    if (state.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [state.theme]);

  const activeCharacter = useMemo(
    () =>
      state.characters.find((c) => c.id === state.activeCharacterId) ??
      state.characters[0] ??
      SEED_CHARACTERS[0],
    [state.characters, state.activeCharacterId]
  );

  const activeSession = useMemo(
    () => state.sessions[activeCharacter.id] ?? createDefaultSession(activeCharacter),
    [state.sessions, activeCharacter]
  );

  const handleProbeAll = useCallback(async () => {
    setProbes((prev) => ({
      ollama: { ...prev.ollama, status: 'checking' },
      comfyui: { ...prev.comfyui, status: 'checking' },
      tts: { ...prev.tts, status: 'checking' },
      stt: { ...prev.stt, status: 'checking' },
    }));

    const [ollamaRes, comfyRes, ttsRes, sttRes] = await Promise.all([
      probeOllama(state.stackConfig.ollamaUrl),
      probeComfyUI(state.stackConfig.comfyUrl),
      probeLocalTts(state.stackConfig),
      probeLocalStt(state.stackConfig.sttUrl),
    ]);

    setProbes({
      ollama: ollamaRes,
      comfyui: comfyRes,
      tts: ttsRes,
      stt: sttRes,
    });
  }, [state.stackConfig]);

  const handleProbeComfy = useCallback(async () => {
    setProbes((prev) => ({ ...prev, comfyui: { ...prev.comfyui, status: 'checking' } }));
    const res = await probeComfyUI(state.stackConfig.comfyUrl);
    setProbes((prev) => ({ ...prev, comfyui: res }));
  }, [state.stackConfig.comfyUrl]);

  const handleUpdateSession = (updated: ChatSession) => {
    setState((prev) => ({
      ...prev,
      sessions: {
        ...prev.sessions,
        [updated.characterId]: updated,
      },
    }));
  };

  const handleUpdateStackConfig = (patch: Partial<LocalStackConfig>) => {
    setState((prev) => ({
      ...prev,
      stackConfig: { ...prev.stackConfig, ...patch },
    }));
  };

  const handleSaveCharacter = (card: CharacterCard) => {
    setState((prev) => {
      const exists = prev.characters.some((c) => c.id === card.id);
      const nextChars = exists
        ? prev.characters.map((c) => (c.id === card.id ? card : c))
        : [card, ...prev.characters];
      const nextSessions = prev.sessions[card.id]
        ? prev.sessions
        : { ...prev.sessions, [card.id]: createDefaultSession(card) };

      return {
        ...prev,
        characters: nextChars,
        sessions: nextSessions,
      };
    });
  };

  const handleDeleteCharacter = (id: string) => {
    setState((prev) => {
      const remaining = prev.characters.filter((c) => c.id !== id);
      if (remaining.length === 0) return prev;
      return {
        ...prev,
        characters: remaining,
        activeCharacterId: prev.activeCharacterId === id ? remaining[0].id : prev.activeCharacterId,
      };
    });
  };

  const handleExportFullBackup = () => {
    downloadTextFile(
      `hearthlocal-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(state, null, 2),
      'application/json'
    );
    setBackupNotice('Exported full offline workspace backup (.json).');
    setTimeout(() => setBackupNotice(null), 3000);
  };

  const handleImportFullBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const parsed = JSON.parse(await file.text()) as Partial<HearthLocalState>;
      if (!Array.isArray(parsed.characters) || parsed.characters.length === 0) {
        setBackupNotice('Backup file is missing character data.');
        return;
      }
      setState((prev) => ({ ...prev, ...parsed }));
      setBackupNotice('Restored offline workspace backup.');
      setTimeout(() => setBackupNotice(null), 3000);
    } catch {
      setBackupNotice('Could not parse backup JSON file.');
    }
  };

  const activeNavLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Chat Studio';

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-stone-50 text-stone-900 dark:bg-[#0c0e12] dark:text-stone-100">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Primary Workspace Sidebar (240px) */}
      <aside
        aria-label="Primary workspace navigation"
        className={`fixed md:static inset-y-0 left-0 z-50 w-60 shrink-0 border-r border-stone-200 dark:border-[#232834] bg-white dark:bg-[#0f1218] flex flex-col transition-transform duration-150 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="h-14 px-5 border-b border-stone-200 dark:border-[#232834] flex items-center justify-between">
          <span className="text-base font-bold tracking-tight text-stone-900 dark:text-stone-50 whitespace-nowrap">
            HearthLocal
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="md:hidden p-1 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                aria-current={active ? 'page' : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-amber-600/12 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400'
                    : 'text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-[#171c26] hover:text-stone-900 dark:hover:text-stone-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Quiet Local Data Controls in Sidebar Footer */}
        <div className="p-3 border-t border-stone-200 dark:border-[#232834] space-y-2">
          <div className="px-2 text-xs text-stone-500 dark:text-stone-400 space-y-0.5">
            <div className="font-medium text-stone-700 dark:text-stone-300">100% Local Storage</div>
            <div className="font-mono tabular-nums">
              {state.characters.length} cards · {state.lorebook.length} lore
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 dark:border-[#252b38] text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#181d27] flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Restore</span>
            </button>
            <button
              type="button"
              onClick={handleExportFullBackup}
              className="flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 dark:border-[#252b38] text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#181d27] flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Backup</span>
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".json"
              onChange={handleImportFullBackup}
              className="hidden"
              aria-label="Restore full offline workspace JSON backup"
            />
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Contextual Breadcrumb Top Bar */}
        <header className="h-14 shrink-0 px-4 sm:px-6 border-b border-stone-200 dark:border-[#232834] bg-white dark:bg-[#0f1218] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden p-2 -ml-1 text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-stone-500 dark:text-stone-400 whitespace-nowrap hidden sm:inline">
                HearthLocal
              </span>
              <span className="text-stone-400 dark:text-stone-600 hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap truncate">
                {activeNavLabel}
              </span>
              {(activeTab === 'chat' || activeTab === 'voice') && (
                <>
                  <span className="text-stone-400 dark:text-stone-600 hidden md:inline" aria-hidden="true">/</span>
                  <span className="text-stone-600 dark:text-stone-300 truncate hidden md:inline">
                    {activeCharacter.name}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {backupNotice && (
              <span className="text-xs text-amber-600 dark:text-amber-400 hidden lg:inline whitespace-nowrap">
                {backupNotice}
              </span>
            )}
            <button
              type="button"
              onClick={() =>
                setState((prev) => ({
                  ...prev,
                  theme: prev.theme === 'dark' ? 'light' : 'dark',
                }))
              }
              aria-label={state.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-2 rounded-md border border-stone-200 dark:border-[#252b38] text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#191e28] transition-colors"
            >
              {state.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('stack')}
              className="px-3.5 py-2 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              Offline Setup
            </button>
          </div>
        </header>

        {/* Active Workspace Viewport */}
        <main className="flex-1 min-h-0 overflow-hidden">
          {activeTab === 'chat' && (
            <ChatStudioView
              characters={state.characters}
              activeCharacter={activeCharacter}
              session={activeSession}
              lorebook={state.lorebook}
              memories={state.memories}
              plugins={state.plugins}
              generators={state.generators}
              regexRules={state.regexRules}
              stackConfig={state.stackConfig}
              comfyWorkflow={state.comfyWorkflow}
              ollamaProbe={probes.ollama}
              onSelectCharacter={(id) => setState((prev) => ({ ...prev, activeCharacterId: id }))}
              onUpdateSession={handleUpdateSession}
              onAddMemory={(text, characterId) =>
                setState((prev) => ({
                  ...prev,
                  memories: [
                    {
                      id: `mem-${Date.now()}`,
                      characterId,
                      text,
                      source: 'pinned',
                      createdAt: new Date().toISOString(),
                    },
                    ...prev.memories,
                  ],
                }))
              }
              onUpdateStackConfig={handleUpdateStackConfig}
              onOpenStackTab={() => setActiveTab('stack')}
              onStartVoiceCall={() => setActiveTab('voice')}
              onAddGalleryImage={(prompt, imageUrl, source) =>
                setState((prev) => ({
                  ...prev,
                  gallery: [
                    {
                      id: `media-${Date.now()}`,
                      prompt,
                      negativePrompt: prev.comfyWorkflow.negativePrompt,
                      imageUrl,
                      checkpoint: prev.comfyWorkflow.checkpoint,
                      width: prev.comfyWorkflow.width,
                      height: prev.comfyWorkflow.height,
                      steps: prev.comfyWorkflow.steps,
                      seed: Math.floor(Math.random() * 1_000_000),
                      createdAt: new Date().toISOString(),
                      source,
                      characterId: activeCharacter.id,
                    },
                    ...prev.gallery,
                  ],
                }))
              }
              pendingComposerText={pendingComposerText}
              onConsumePendingComposerText={() => setPendingComposerText('')}
            />
          )}

          {activeTab === 'voice' && (
            <VoiceCallView
              characters={state.characters}
              activeCharacter={activeCharacter}
              session={activeSession}
              lorebook={state.lorebook}
              memories={state.memories}
              plugins={state.plugins}
              generators={state.generators}
              regexRules={state.regexRules}
              stackConfig={state.stackConfig}
              voiceSettings={{ ...DEFAULT_VOICE_CALL_SETTINGS, ...state.voiceCallSettings }}
              ollamaProbe={probes.ollama}
              onSelectCharacter={(id) => setState((prev) => ({ ...prev, activeCharacterId: id }))}
              onUpdateSession={handleUpdateSession}
              onUpdateStackConfig={handleUpdateStackConfig}
              onUpdateVoiceSettings={(patch: Partial<VoiceCallSettings>) =>
                setState((prev) => ({
                  ...prev,
                  voiceCallSettings: {
                    ...DEFAULT_VOICE_CALL_SETTINGS,
                    ...prev.voiceCallSettings,
                    ...patch,
                  },
                }))
              }
              onOpenChatStudio={() => setActiveTab('chat')}
              onOpenStackTab={() => setActiveTab('stack')}
            />
          )}

          {activeTab === 'characters' && (
            <CharactersView
              characters={state.characters}
              activeCharacterId={activeCharacter.id}
              onSaveCharacter={handleSaveCharacter}
              onDeleteCharacter={handleDeleteCharacter}
              onOpenChat={(id) => {
                setState((prev) => ({ ...prev, activeCharacterId: id }));
                setActiveTab('chat');
              }}
            />
          )}

          {activeTab === 'lorebook' && (
            <LorebookView
              entries={state.lorebook}
              memories={state.memories}
              characters={state.characters}
              stackConfig={state.stackConfig}
              onUpdateEntries={(lorebook) => setState((prev) => ({ ...prev, lorebook }))}
              onUpdateMemories={(memories) => setState((prev) => ({ ...prev, memories }))}
            />
          )}

          {activeTab === 'plugins' && (
            <PluginsView
              plugins={state.plugins}
              generators={state.generators}
              regexRules={state.regexRules}
              activeCharacter={activeCharacter}
              personaName={activeSession.personaName}
              onUpdatePlugins={(plugins) => setState((prev) => ({ ...prev, plugins }))}
              onUpdateGenerators={(generators) => setState((prev) => ({ ...prev, generators }))}
              onUpdateRegexRules={(regexRules) => setState((prev) => ({ ...prev, regexRules }))}
              onSendToChat={(text) => {
                setPendingComposerText(text);
                setActiveTab('chat');
              }}
              onSendToComfy={(prompt) => {
                setPendingComfyPrompt(prompt);
                setActiveTab('comfyui');
              }}
            />
          )}

          {activeTab === 'comfyui' && (
            <ComfyMediaView
              workflow={state.comfyWorkflow}
              gallery={state.gallery}
              stackConfig={state.stackConfig}
              activeCharacter={activeCharacter}
              comfyProbe={probes.comfyui}
              pendingComfyPrompt={pendingComfyPrompt}
              onConsumePendingComfyPrompt={() => setPendingComfyPrompt('')}
              onUpdateWorkflow={(patch: Partial<ComfyWorkflowConfig>) =>
                setState((prev) => ({
                  ...prev,
                  comfyWorkflow: { ...prev.comfyWorkflow, ...patch },
                }))
              }
              onAddGalleryItem={(item: GeneratedMediaItem) =>
                setState((prev) => ({ ...prev, gallery: [item, ...prev.gallery] }))
              }
              onSetCharacterAvatar={(characterId, imageUrl) =>
                setState((prev) => ({
                  ...prev,
                  characters: prev.characters.map((c) =>
                    c.id === characterId ? { ...c, avatar: imageUrl } : c
                  ),
                }))
              }
              onProbeComfy={handleProbeComfy}
            />
          )}

          {activeTab === 'stack' && (
            <LocalStackView
              stackConfig={state.stackConfig}
              probes={probes}
              onUpdateConfig={handleUpdateStackConfig}
              onProbeAll={handleProbeAll}
            />
          )}
        </main>
      </div>
    </div>
  );
}
