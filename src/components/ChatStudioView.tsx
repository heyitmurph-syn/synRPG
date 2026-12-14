import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Dice5,
  Image as ImageIcon,
  Mic,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Send,
  SlidersHorizontal,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type {
  CharacterCard,
  ChatMessage,
  ChatSession,
  ComfyWorkflowConfig,
  LocalStackConfig,
  LorebookEntry,
  MemoryChunk,
  PerGensGenerator,
  PerGensPlugin,
  RegexRule,
  ServiceProbeResult,
} from '../types';
import { assemblePrompt, applyRegexRules, parseSlashCommand } from '../engine/promptBuilder';
import { evaluatePerGensTemplate } from '../engine/pergens';
import { estimateTokens, getActiveMessageText } from '../engine/lorebook';
import {
  buildOfflineSandboxReply,
  generateComfyImage,
  speakLocally,
  streamOllamaChat,
} from '../engine/localClients';
import { SafeImage } from './SafeImage';

interface ChatStudioViewProps {
  characters: CharacterCard[];
  activeCharacter: CharacterCard;
  session: ChatSession;
  lorebook: LorebookEntry[];
  memories: MemoryChunk[];
  plugins: PerGensPlugin[];
  generators: PerGensGenerator[];
  regexRules: RegexRule[];
  stackConfig: LocalStackConfig;
  comfyWorkflow: ComfyWorkflowConfig;
  ollamaProbe: ServiceProbeResult;
  onSelectCharacter: (characterId: string) => void;
  onUpdateSession: (updated: ChatSession) => void;
  onAddMemory: (text: string, characterId: string) => void;
  onUpdateStackConfig: (patch: Partial<LocalStackConfig>) => void;
  onOpenStackTab: () => void;
  onStartVoiceCall: () => void;
  onAddGalleryImage: (prompt: string, imageUrl: string, source: 'comfyui' | 'sample') => void;
  pendingComposerText: string;
  onConsumePendingComposerText: () => void;
}

/**
 * Safely renders narrative prose (*italics* and **bold**) without innerHTML.
 */
function FormattedProse({ text }: { text: string }) {
  const paragraphs = text.split(/\n{2,}/);
  return (
    <div className="space-y-3">
      {paragraphs.map((para, pIdx) => {
        const tokens = para.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
        return (
          <p key={pIdx} className="leading-relaxed whitespace-pre-wrap">
            {tokens.map((tok, tIdx) => {
              if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
                return (
                  <strong key={tIdx} className="font-semibold text-stone-900 dark:text-stone-50">
                    {tok.slice(2, -2)}
                  </strong>
                );
              }
              if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
                return (
                  <em key={tIdx} className="italic text-stone-600 dark:text-stone-300">
                    {tok.slice(1, -1)}
                  </em>
                );
              }
              return <React.Fragment key={tIdx}>{tok}</React.Fragment>;
            })}
          </p>
        );
      })}
    </div>
  );
}

export function ChatStudioView({
  characters,
  activeCharacter,
  session,
  lorebook,
  memories,
  plugins,
  generators,
  regexRules,
  stackConfig,
  comfyWorkflow,
  ollamaProbe,
  onSelectCharacter,
  onUpdateSession,
  onAddMemory,
  onUpdateStackConfig,
  onOpenStackTab,
  onStartVoiceCall,
  onAddGalleryImage,
  pendingComposerText,
  onConsumePendingComposerText,
}: ChatStudioViewProps) {
  const [composer, setComposer] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'context' | 'state' | 'sampler'>('context');
  const [showInspector, setShowInspector] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [showPayloadModal, setShowPayloadModal] = useState(false);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [newItemText, setNewItemText] = useState('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [renderingMsgId, setRenderingMsgId] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (pendingComposerText) {
      setComposer((prev) => (prev ? `${prev}\n${pendingComposerText}` : pendingComposerText));
      onConsumePendingComposerText();
    }
  }, [pendingComposerText, onConsumePendingComposerText]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [session.messages.length, activeCharacter.id]);

  const assembled = useMemo(
    () =>
      assemblePrompt({
        character: activeCharacter,
        session,
        lorebook,
        memories,
        plugins,
        config: stackConfig,
      }),
    [activeCharacter, session, lorebook, memories, plugins, stackConfig]
  );

  const mergedTables = useMemo(
    () =>
      generators.reduce<Record<string, string[]>>((acc, gen) => ({ ...acc, ...gen.tables }), {}),
    [generators]
  );

  const tokenPercent = Math.min(100, Math.round((assembled.totalTokens / Math.max(1, assembled.maxTokens)) * 100));

  const generateAssistantReply = async (
    workingSession: ChatSession,
    userText: string,
    appendSwipeToMessageId?: string
  ) => {
    setIsGenerating(true);
    setStatusNotice(null);

    const promptStack = assemblePrompt({
      character: activeCharacter,
      session: workingSession,
      lorebook,
      memories,
      plugins,
      config: stackConfig,
    });

    const controller = new AbortController();
    abortRef.current = controller;

    const targetMessageId = appendSwipeToMessageId ?? `msg-${Date.now()}`;
    const timestamp = new Date().toISOString();

    const applyAssistantText = (
      rawText: string,
      engine: 'ollama' | 'sandbox'
    ): ChatSession => {
      const cleaned = applyRegexRules(rawText, regexRules, 'ai_output').trim() || rawText;
      if (appendSwipeToMessageId) {
        const updatedMsgs = workingSession.messages.map((m) => {
          if (m.id !== appendSwipeToMessageId) return m;
          const nextSwipes = [...m.swipes];
          const swipeIdx = nextSwipes.length - 1;
          nextSwipes[swipeIdx] = cleaned;
          return {
            ...m,
            swipes: nextSwipes,
            activeSwipe: swipeIdx,
            generatedBy: engine,
            triggeredLoreIds: promptStack.triggeredLore.map((l) => l.id),
            tokenEstimate: estimateTokens(cleaned),
          };
        });
        return { ...workingSession, messages: updatedMsgs, updatedAt: timestamp };
      }

      const exists = workingSession.messages.some((m) => m.id === targetMessageId);
      const updatedMsgs = exists
        ? workingSession.messages.map((m) =>
            m.id === targetMessageId
              ? {
                  ...m,
                  swipes: [cleaned],
                  activeSwipe: 0,
                  generatedBy: engine,
                  triggeredLoreIds: promptStack.triggeredLore.map((l) => l.id),
                  tokenEstimate: estimateTokens(cleaned),
                }
              : m
          )
        : [
            ...workingSession.messages,
            {
              id: targetMessageId,
              role: 'assistant' as const,
              senderName: activeCharacter.name,
              swipes: [cleaned],
              activeSwipe: 0,
              timestamp,
              generatedBy: engine,
              triggeredLoreIds: promptStack.triggeredLore.map((l) => l.id),
              tokenEstimate: estimateTokens(cleaned),
            },
          ];

      return { ...workingSession, messages: updatedMsgs, updatedAt: timestamp };
    };

    // Prepare placeholder swipe slot if regenerating
    let liveSession = workingSession;
    if (appendSwipeToMessageId) {
      liveSession = {
        ...workingSession,
        messages: workingSession.messages.map((m) =>
          m.id === appendSwipeToMessageId
            ? { ...m, swipes: [...m.swipes, ''], activeSwipe: m.swipes.length }
            : m
        ),
      };
      onUpdateSession(liveSession);
    }

    try {
      const streamed = await streamOllamaChat({
        config: stackConfig,
        messages: promptStack.messages,
        signal: controller.signal,
        onToken: (partial) => {
          const next = applyAssistantText(partial, 'ollama');
          onUpdateSession(next);
        },
      });
      const finalSession = applyAssistantText(streamed, 'ollama');
      onUpdateSession(finalSession);
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setStatusNotice('Generation stopped.');
      } else {
        // Transparent offline sandbox fallback when Ollama is not reachable on this host
        const fallbackText = buildOfflineSandboxReply({
          character: activeCharacter,
          session: liveSession,
          userText,
          triggeredLore: promptStack.triggeredLore,
          generators,
        });
        const finalSession = applyAssistantText(fallbackText, 'sandbox');
        onUpdateSession(finalSession);
        setStatusNotice(
          `Ollama unreachable at ${stackConfig.ollamaUrl} — rendered deterministic PerGens offline preview.`
        );
      }
    } finally {
      setIsGenerating(false);
      abortRef.current = null;
    }
  };

  const handleTriggerComfyScene = async (sceneText: string, attachToMessageId?: string) => {
    const promptText = [
      activeCharacter.comfyPromptPrefix,
      sceneText.replace(/[*_`"]/g, '').slice(0, 220),
    ]
      .filter(Boolean)
      .join(', ');

    if (attachToMessageId) setRenderingMsgId(attachToMessageId);
    setStatusNotice(`Dispatching scene to ComfyUI at ${stackConfig.comfyUrl}...`);

    try {
      const { imageUrl } = await generateComfyImage({
        baseUrl: stackConfig.comfyUrl,
        workflow: comfyWorkflow,
        prompt: promptText,
      });
      onAddGalleryImage(promptText, imageUrl, 'comfyui');
      if (attachToMessageId) {
        onUpdateSession({
          ...session,
          messages: session.messages.map((m) =>
            m.id === attachToMessageId ? { ...m, imageUrl, imagePrompt: promptText } : m
          ),
        });
      }
      setStatusNotice('ComfyUI scene rendered and attached.');
    } catch {
      setStatusNotice(
        `ComfyUI unreachable at ${stackConfig.comfyUrl}. Start ComfyUI with --enable-cors-header "*" or inspect workflow in ComfyUI Lab.`
      );
    } finally {
      setRenderingMsgId(null);
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const rawInput = composer.trim();
    if (!rawInput || isGenerating) return;

    const cmd = parseSlashCommand(rawInput);
    if (cmd.type !== 'none') {
      setComposer('');
      if (cmd.type === 'roll' || cmd.type === 'sys' || cmd.type === 'help') {
        const sysMsg: ChatMessage = {
          id: `msg-${Date.now()}`,
          role: 'system',
          senderName: cmd.type === 'roll' ? 'Dice Oracle' : 'Narrator',
          swipes: [cmd.output],
          activeSwipe: 0,
          timestamp: new Date().toISOString(),
          generatedBy: 'command',
        };
        onUpdateSession({
          ...session,
          messages: [...session.messages, sysMsg],
          updatedAt: sysMsg.timestamp,
        });
        return;
      }
      if (cmd.type === 'remember') {
        if (cmd.text) {
          onAddMemory(cmd.text, activeCharacter.id);
          setStatusNotice(`Pinned to local RAG memory: "${cmd.text}"`);
        }
        return;
      }
      if (cmd.type === 'state') {
        const nextTracker = { ...session.tracker };
        if (cmd.field === 'location') nextTracker.location = cmd.value;
        else if (cmd.field === 'mood') nextTracker.mood = cmd.value;
        else if (cmd.field === 'time') nextTracker.timeOfDay = cmd.value;
        else if (cmd.field === 'objective') nextTracker.activeObjective = cmd.value;
        else if (cmd.field === 'item' && cmd.value) {
          nextTracker.inventory = [...nextTracker.inventory, cmd.value];
        }
        onUpdateSession({ ...session, tracker: nextTracker, updatedAt: new Date().toISOString() });
        setStatusNotice(`Updated character state (${cmd.field}).`);
        return;
      }
      if (cmd.type === 'imagine') {
        const targetPrompt =
          cmd.prompt ||
          getActiveMessageText(session.messages[session.messages.length - 1] ?? {
            id: '',
            role: 'assistant',
            senderName: activeCharacter.name,
            swipes: [activeCharacter.scenario],
            activeSwipe: 0,
            timestamp: '',
          });
        await handleTriggerComfyScene(targetPrompt, session.messages[session.messages.length - 1]?.id);
        return;
      }
    }

    // Expand SillyTavern macros & PerGens choices inside user message
    const expanded = applyRegexRules(
      evaluatePerGensTemplate(rawInput, {
        charName: activeCharacter.name,
        userName: session.personaName || 'Traveler',
        tables: mergedTables,
      }),
      regexRules,
      'user_input'
    );

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}-u`,
      role: 'user',
      senderName: session.personaName || 'Traveler',
      swipes: [expanded],
      activeSwipe: 0,
      timestamp: new Date().toISOString(),
      tokenEstimate: estimateTokens(expanded),
    };

    const nextSession: ChatSession = {
      ...session,
      messages: [...session.messages, userMsg],
      updatedAt: userMsg.timestamp,
    };

    setComposer('');
    onUpdateSession(nextSession);
    await generateAssistantReply(nextSession, expanded);
  };

  const handleRegenerate = async (msg: ChatMessage) => {
    if (isGenerating || msg.role !== 'assistant') return;
    const lastUser = [...session.messages].reverse().find((m) => m.role === 'user');
    await generateAssistantReply(
      session,
      lastUser ? getActiveMessageText(lastUser) : activeCharacter.scenario,
      msg.id
    );
  };

  const handleSwipe = (msgId: string, delta: number) => {
    onUpdateSession({
      ...session,
      messages: session.messages.map((m) => {
        if (m.id !== msgId) return m;
        const nextIdx = (m.activeSwipe + delta + m.swipes.length) % m.swipes.length;
        return { ...m, activeSwipe: nextIdx };
      }),
    });
  };

  const handleSaveEdit = (msgId: string) => {
    const trimmed = editingDraft.trim();
    if (!trimmed) return;
    onUpdateSession({
      ...session,
      messages: session.messages.map((m) => {
        if (m.id !== msgId) return m;
        const nextSwipes = [...m.swipes];
        nextSwipes[m.activeSwipe] = trimmed;
        return { ...m, swipes: nextSwipes };
      }),
    });
    setEditingMsgId(null);
    setEditingDraft('');
  };

  const handleDeleteMessage = (msgId: string) => {
    onUpdateSession({
      ...session,
      messages: session.messages.filter((m) => m.id !== msgId),
    });
  };

  const handleResetChat = () => {
    const firstMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      role: 'assistant',
      senderName: activeCharacter.name,
      swipes: [activeCharacter.firstMessage, ...activeCharacter.alternateGreetings].filter(Boolean),
      activeSwipe: 0,
      timestamp: new Date().toISOString(),
      generatedBy: 'ollama',
    };
    onUpdateSession({
      ...session,
      messages: [firstMsg],
      updatedAt: firstMsg.timestamp,
    });
    setStatusNotice('Started fresh branch from character greeting.');
  };

  const handleReadAloud = async (text: string) => {
    const engine = await speakLocally(text, stackConfig, activeCharacter.voiceId);
    if (engine === 'kokoro') {
      setStatusNotice(`Speaking via local Kokoro voice (${activeCharacter.voiceId}).`);
    } else if (engine === 'browser') {
      setStatusNotice('Speaking via offline OS voice (Kokoro server not running).');
    } else {
      setStatusNotice('No speech synthesis engine available in this browser.');
    }
  };

  const handleVoiceDictation = () => {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setStatusNotice(
        `Browser voice capture unavailable here. Point Faster-Whisper STT to ${stackConfig.sttUrl} in Local Stack.`
      );
      return;
    }

    const recognition = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
    };
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    setIsRecording(true);
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) {
        setComposer((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    recognition.onerror = () => {
      setIsRecording(false);
      setStatusNotice('Microphone access denied or unavailable.');
    };
    recognition.onend = () => setIsRecording(false);
    recognition.start();
  };

  const handleRunQuickOracle = () => {
    const gen = generators[0];
    if (!gen) return;
    const output = evaluatePerGensTemplate(gen.template, {
      charName: activeCharacter.name,
      userName: session.personaName || 'Traveler',
      tables: mergedTables,
    });
    const sysMsg: ChatMessage = {
      id: `msg-${Date.now()}-oracle`,
      role: 'system',
      senderName: gen.name,
      swipes: [output],
      activeSwipe: 0,
      timestamp: new Date().toISOString(),
      generatedBy: 'command',
    };
    onUpdateSession({
      ...session,
      messages: [...session.messages, sysMsg],
      updatedAt: sysMsg.timestamp,
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col lg:flex-row">
      {/* Compact Character Roster Strip */}
      <aside
        aria-label="Character roster"
        className="w-full lg:w-60 shrink-0 border-b lg:border-b-0 lg:border-r border-stone-200 dark:border-[#232834] bg-stone-50/70 dark:bg-[#101319] flex flex-col"
      >
        <div className="px-4 py-3 border-b border-stone-200 dark:border-[#232834] flex items-center justify-between">
          <h2 className="text-xs font-semibold tracking-wide text-stone-500 dark:text-stone-400">
            Active Roster ({characters.length})
          </h2>
          <button
            type="button"
            onClick={handleResetChat}
            className="text-xs font-medium text-stone-500 hover:text-amber-600 dark:text-stone-400 dark:hover:text-amber-400 transition-colors whitespace-nowrap shrink-0"
          >
            New Branch
          </button>
        </div>

        <div className="flex lg:flex-col gap-1.5 p-2 overflow-x-auto lg:overflow-y-auto">
          {characters.map((char) => {
            const active = char.id === activeCharacter.id;
            return (
              <button
                key={char.id}
                type="button"
                onClick={() => onSelectCharacter(char.id)}
                className={`flex items-center gap-3 p-2 rounded-lg text-left transition-colors shrink-0 lg:shrink lg:w-full ${
                  active
                    ? 'bg-amber-600/12 dark:bg-amber-500/12 text-stone-900 dark:text-stone-100 ring-1 ring-amber-600/30 dark:ring-amber-500/30'
                    : 'hover:bg-stone-200/70 dark:hover:bg-[#181d26] text-stone-700 dark:text-stone-300'
                }`}
              >
                <SafeImage
                  src={char.avatar}
                  alt={char.name}
                  fallbackLabel={char.name}
                  className="w-10 h-10 rounded-md shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate">{char.name}</div>
                  <div className="text-xs text-stone-500 dark:text-stone-400 truncate">
                    {char.tagline.split('·')[0].trim()}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main Roleplay Conversation Stream */}
      <section className="flex-1 min-w-0 flex flex-col bg-white dark:bg-[#0c0e12]">
        {/* Scene Header Sub-bar */}
        <div className="px-5 py-3 border-b border-stone-200 dark:border-[#232834] flex items-center justify-between gap-4 bg-white dark:bg-[#101319]">
          <div className="flex items-center gap-3 min-w-0">
            <SafeImage
              src={activeCharacter.avatar}
              alt={activeCharacter.name}
              fallbackLabel={activeCharacter.name}
              className="w-9 h-9 rounded-md shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                {activeCharacter.name}
              </h1>
              <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 min-w-0">
                <span className="truncate hidden sm:inline">{session.tracker.location}</span>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                  {assembled.totalTokens.toLocaleString()} / {assembled.maxTokens.toLocaleString()} tok
                </span>
                <span className="hidden xl:inline" aria-hidden="true">·</span>
                <span className="whitespace-nowrap hidden xl:inline">
                  {ollamaProbe.status === 'connected' ? stackConfig.ollamaModel : 'Offline Sandbox'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onStartVoiceCall}
              aria-label={`Start voice call with ${activeCharacter.name}`}
              className="px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 border border-amber-500/35 bg-amber-500/10 rounded-md hover:bg-amber-500/20 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Voice Call</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateStackConfig({
                  proseFont: stackConfig.proseFont === 'serif' ? 'sans' : 'serif',
                })
              }
              className="hidden sm:inline-flex px-2.5 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-[#262c39] rounded-md hover:bg-stone-100 dark:hover:bg-[#191e28] transition-colors whitespace-nowrap shrink-0"
            >
              {stackConfig.proseFont === 'serif' ? 'Serif Prose' : 'Sans Prose'}
            </button>
            <button
              type="button"
              onClick={() => setShowInspector((v) => !v)}
              aria-label="Toggle Context Inspector"
              className="px-2.5 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-[#262c39] rounded-md hover:bg-stone-100 dark:hover:bg-[#191e28] transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Inspector</span>
            </button>
          </div>
        </div>

        {/* Messages Area */}
        <div
          data-testid="chat-message-list"
          className="flex-1 overflow-y-auto px-5 py-6 space-y-6"
        >
          <div className="max-w-3xl mx-auto space-y-6">
            {session.messages.map((msg, index) => {
              const rawText = getActiveMessageText(msg);
              const text = rawText
                .replace(/\{\{user\}\}/gi, session.personaName || 'Traveler')
                .replace(/\{\{char\}\}/gi, activeCharacter.name);
              const isUser = msg.role === 'user';
              const isSystem = msg.role === 'system';
              const isEditing = editingMsgId === msg.id;

              return (
                <article
                  key={msg.id}
                  className={`group rounded-xl border transition-colors ${
                    isSystem
                      ? 'bg-stone-100/80 dark:bg-[#131720] border-stone-200 dark:border-[#232834] px-4 py-3'
                      : isUser
                        ? 'bg-amber-50/60 dark:bg-[#161922] border-amber-200/70 dark:border-amber-500/20 px-5 py-4'
                        : 'bg-white dark:bg-[#13161c] border-stone-200 dark:border-[#232834] px-5 py-4'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    {!isSystem && (
                      <SafeImage
                        src={isUser ? undefined : activeCharacter.avatar}
                        alt={msg.senderName}
                        fallbackLabel={msg.senderName}
                        className="w-10 h-10 rounded-md shrink-0 mt-0.5"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 mb-2.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs min-w-0">
                          <span className="font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                            {msg.senderName}
                          </span>
                          <span className="text-stone-400" aria-hidden="true">·</span>
                          <span className="text-stone-500 dark:text-stone-400 font-mono tabular-nums whitespace-nowrap">
                            #{index + 1}
                          </span>
                          {msg.generatedBy === 'sandbox' && (
                            <>
                              <span className="text-stone-400" aria-hidden="true">·</span>
                              <span className="text-amber-600 dark:text-amber-400 whitespace-nowrap">
                                PerGens Preview
                              </span>
                            </>
                          )}
                          {msg.triggeredLoreIds && msg.triggeredLoreIds.length > 0 && (
                            <>
                              <span className="text-stone-400" aria-hidden="true">·</span>
                              <span className="text-stone-500 dark:text-stone-400 tabular-nums whitespace-nowrap">
                                {msg.triggeredLoreIds.length} lore
                              </span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                          {msg.role === 'assistant' && msg.swipes.length > 1 && (
                            <div className="flex items-center gap-0.5 mr-1 text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
                              <button
                                type="button"
                                onClick={() => handleSwipe(msg.id, -1)}
                                aria-label={`Previous swipe for message ${index + 1}`}
                                className="p-1 hover:text-stone-900 dark:hover:text-stone-100 rounded"
                              >
                                <ChevronLeft className="w-3.5 h-3.5" />
                              </button>
                              <span>
                                {msg.activeSwipe + 1}/{msg.swipes.length}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleSwipe(msg.id, 1)}
                                aria-label={`Next swipe for message ${index + 1}`}
                                className="p-1 hover:text-stone-900 dark:hover:text-stone-100 rounded"
                              >
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          {!isSystem && (
                            <button
                              type="button"
                              onClick={() => handleReadAloud(text)}
                              aria-label={`Speak message ${index + 1}`}
                              className="p-1.5 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded hover:bg-stone-100 dark:hover:bg-[#1e2430]"
                              title="Read aloud via local TTS"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {msg.role === 'assistant' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleTriggerComfyScene(text, msg.id)}
                                disabled={renderingMsgId === msg.id}
                                aria-label={`Illustrate message ${index + 1} with ComfyUI`}
                                className="p-1.5 text-stone-500 hover:text-amber-600 dark:text-stone-400 dark:hover:text-amber-400 rounded hover:bg-stone-100 dark:hover:bg-[#1e2430]"
                                title="Send scene to local ComfyUI"
                              >
                                <ImageIcon className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRegenerate(msg)}
                                disabled={isGenerating}
                                aria-label={`Regenerate message ${index + 1}`}
                                className="p-1.5 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded hover:bg-stone-100 dark:hover:bg-[#1e2430]"
                                title="Generate new swipe"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditingDraft(text);
                            }}
                            aria-label={`Edit message ${index + 1}`}
                            className="p-1.5 text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 rounded hover:bg-stone-100 dark:hover:bg-[#1e2430]"
                            title="Edit message"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          {session.messages.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMessage(msg.id)}
                              aria-label={`Delete message ${index + 1}`}
                              className="p-1.5 text-stone-500 hover:text-red-600 dark:text-stone-400 dark:hover:text-red-400 rounded hover:bg-stone-100 dark:hover:bg-[#1e2430]"
                              title="Delete message"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditing ? (
                        <div className="space-y-2">
                          <textarea
                            value={editingDraft}
                            onChange={(e) => setEditingDraft(e.target.value)}
                            rows={4}
                            aria-label="Edit message content"
                            className="w-full rounded-lg border border-stone-300 dark:border-[#2e3545] bg-white dark:bg-[#0c0e12] px-3 py-2 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                          />
                          <div className="flex items-center gap-2 justify-end">
                            <button
                              type="button"
                              onClick={() => setEditingMsgId(null)}
                              className="px-3 py-1.5 text-xs font-medium text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(msg.id)}
                              className="px-3 py-1.5 text-xs font-medium bg-amber-600 hover:bg-amber-500 text-white rounded-md"
                            >
                              Save Edit
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          className={`text-[15px] text-stone-800 dark:text-stone-200 ${
                            isSystem
                              ? 'text-xs font-mono text-stone-600 dark:text-stone-300'
                              : stackConfig.proseFont === 'serif'
                                ? 'font-serif text-[16px]'
                                : 'font-sans'
                          }`}
                        >
                          <FormattedProse text={text} />
                        </div>
                      )}

                      {msg.imageUrl && (
                        <figure className="mt-4 overflow-hidden rounded-lg border border-stone-200 dark:border-[#232834]">
                          <SafeImage
                            src={msg.imageUrl}
                            alt={msg.imagePrompt || 'ComfyUI rendered scene'}
                            fallbackLabel="Scene"
                            className="w-full max-h-80 object-cover"
                          />
                          {msg.imagePrompt && (
                            <figcaption className="px-3 py-2 text-xs text-stone-500 dark:text-stone-400 bg-stone-50 dark:bg-[#0f1218] truncate">
                              ComfyUI: {msg.imagePrompt}
                            </figcaption>
                          )}
                        </figure>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
            <div ref={scrollEndRef} />
          </div>
        </div>

        {/* Status Feedback Banner (only when needed) */}
        {statusNotice && (
          <div className="px-5 py-2 border-t border-stone-200 dark:border-[#232834] bg-stone-50 dark:bg-[#131720] flex items-center justify-between gap-3 text-xs text-stone-600 dark:text-stone-300">
            <span>{statusNotice}</span>
            <div className="flex items-center gap-3 shrink-0">
              {ollamaProbe.status !== 'connected' && (
                <button
                  type="button"
                  onClick={onOpenStackTab}
                  className="font-medium text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap"
                >
                  Open Local Stack Setup
                </button>
              )}
              <button
                type="button"
                onClick={() => setStatusNotice(null)}
                aria-label="Dismiss notice"
                className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Composer Bar */}
        <form
          onSubmit={handleSend}
          className="p-4 border-t border-stone-200 dark:border-[#232834] bg-white dark:bg-[#101319]"
        >
          <div className="max-w-3xl mx-auto space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setComposer((c) => (c ? `${c} /roll 1d20` : '/roll 1d20'))}
                className="px-2.5 py-1 rounded-md border border-stone-200 dark:border-[#252b38] text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#181d27] flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Dice5 className="w-3.5 h-3.5" />
                <span>Roll d20</span>
              </button>
              <button
                type="button"
                onClick={handleRunQuickOracle}
                className="px-2.5 py-1 rounded-md border border-stone-200 dark:border-[#252b38] text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#181d27] whitespace-nowrap shrink-0"
              >
                PerGens Twist
              </button>
              <button
                type="button"
                onClick={() => setComposer('/imagine ')}
                className="px-2.5 py-1 rounded-md border border-stone-200 dark:border-[#252b38] text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#181d27] whitespace-nowrap shrink-0"
              >
                /imagine
              </button>
              <button
                type="button"
                onClick={() => setComposer('/remember ')}
                className="px-2.5 py-1 rounded-md border border-stone-200 dark:border-[#252b38] text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#181d27] whitespace-nowrap shrink-0"
              >
                /remember
              </button>
              <span className="text-stone-400 dark:text-stone-500 ml-auto hidden xl:inline whitespace-nowrap font-mono text-[11px]">
                {'{{char}}'} · {'{{user}}'} · {'{a|b}'}
              </span>
            </div>

            <div className="flex items-end gap-2">
              <textarea
                value={composer}
                onChange={(e) => setComposer(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                rows={2}
                placeholder={`Reply to ${activeCharacter.name} as ${session.personaName}... (Enter to send, /help for commands)`}
                aria-label="Chat message input"
                className="flex-1 resize-none rounded-lg border border-stone-300 dark:border-[#2a303f] bg-stone-50 dark:bg-[#0c0e12] px-3.5 py-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
              />

              <button
                type="button"
                onClick={handleVoiceDictation}
                aria-label="Dictate message with microphone"
                className={`p-2.5 rounded-lg border transition-colors shrink-0 ${
                  isRecording
                    ? 'border-red-500 bg-red-500/15 text-red-500'
                    : 'border-stone-200 dark:border-[#2a303f] text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-[#181d27]'
                }`}
                title="Voice input (Local Whisper / OS)"
              >
                <Mic className="w-4 h-4" />
              </button>

              {isGenerating ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="px-4 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!composer.trim()}
                  className="px-4 py-2.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-sm font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <Send className="w-4 h-4" />
                  <span>Send</span>
                </button>
              )}
            </div>
          </div>
        </form>
      </section>

      {/* Right Context & PerGens State Inspector */}
      {showInspector && (
        <aside
          aria-label="Context and state inspector"
          className="w-full lg:w-80 shrink-0 border-t lg:border-t-0 lg:border-l border-stone-200 dark:border-[#232834] bg-stone-50/70 dark:bg-[#101319] flex flex-col overflow-y-auto"
        >
          <div className="p-3 border-b border-stone-200 dark:border-[#232834]">
            <div
              role="tablist"
              aria-label="Inspector views"
              className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-stone-200/70 dark:bg-[#171b24]"
            >
              {(['context', 'state', 'sampler'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === tab}
                  onClick={() => setInspectorTab(tab)}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors capitalize whitespace-nowrap ${
                    inspectorTab === tab
                      ? 'bg-white dark:bg-[#232938] text-stone-900 dark:text-stone-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  {tab === 'state' ? 'State HUD' : tab}
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 space-y-5 flex-1 text-sm">
            {inspectorTab === 'context' && (
              <>
                {/* Token Budget Meter */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-stone-700 dark:text-stone-200">
                      Context Budget
                    </span>
                    <span className="font-mono tabular-nums text-stone-500 dark:text-stone-400">
                      {assembled.totalTokens.toLocaleString()} / {assembled.maxTokens.toLocaleString()} ({tokenPercent}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-stone-200 dark:bg-[#1d222e] overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        tokenPercent > 85 ? 'bg-red-500' : tokenPercent > 65 ? 'bg-amber-500' : 'bg-emerald-600'
                      }`}
                      style={{ width: `${tokenPercent}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums pt-1">
                    <div>Card + Sys: {assembled.breakdown.systemAndChar}</div>
                    <div>Lorebook: {assembled.breakdown.lorebook}</div>
                    <div>Memory/HUD: {assembled.breakdown.memoriesAndPlugins}</div>
                    <div>History: {assembled.breakdown.history}</div>
                  </div>
                </div>

                {/* Triggered Lorebook Entries */}
                <div className="space-y-2 pt-3 border-t border-stone-200 dark:border-[#232834]">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-stone-700 dark:text-stone-200 flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-amber-500" />
                      Triggered Lore ({assembled.triggeredLore.length})
                    </span>
                    <span className="font-mono tabular-nums text-stone-500 dark:text-stone-400">
                      {assembled.retrievedMemories.length} RAG
                    </span>
                  </div>

                  {assembled.triggeredLore.length === 0 ? (
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      Mention keywords like &ldquo;Clockwork Citadel&rdquo; or &ldquo;Meridian&rdquo; to inject World Info.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {assembled.triggeredLore.map((entry) => (
                        <li
                          key={entry.id}
                          className="text-xs px-2.5 py-2 rounded-md border border-stone-200 dark:border-[#242a37] bg-white dark:bg-[#141820]"
                        >
                          <div className="font-medium text-stone-800 dark:text-stone-200 flex items-center justify-between gap-2">
                            <span className="truncate">{entry.title}</span>
                            <span className="text-[11px] font-mono text-stone-400 shrink-0">
                              {entry.constant ? 'const' : `p${entry.priority}`}
                            </span>
                          </div>
                          <p className="text-stone-500 dark:text-stone-400 line-clamp-2 mt-0.5">
                            {entry.content}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Author's Note */}
                <div className="space-y-2 pt-3 border-t border-stone-200 dark:border-[#232834]">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="authors-note-input"
                      className="text-xs font-semibold text-stone-700 dark:text-stone-200"
                    >
                      Author&apos;s Note
                    </label>
                    <label className="text-xs text-stone-500 dark:text-stone-400 flex items-center gap-1.5 font-mono tabular-nums">
                      <span>Depth</span>
                      <input
                        type="number"
                        min={0}
                        max={8}
                        value={session.authorsNoteDepth}
                        onChange={(e) =>
                          onUpdateSession({
                            ...session,
                            authorsNoteDepth: Math.max(0, Math.min(8, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-11 px-1.5 py-0.5 rounded border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] text-stone-900 dark:text-stone-100 text-xs"
                      />
                    </label>
                  </div>
                  <textarea
                    id="authors-note-input"
                    rows={3}
                    value={session.authorsNote}
                    onChange={(e) => onUpdateSession({ ...session, authorsNote: e.target.value })}
                    placeholder="Injected N messages from the bottom of context..."
                    className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-2 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                  />
                </div>

                {/* User Persona */}
                <div className="space-y-2 pt-3 border-t border-stone-200 dark:border-[#232834]">
                  <label
                    htmlFor="persona-name-input"
                    className="block text-xs font-semibold text-stone-700 dark:text-stone-200"
                  >
                    User Persona
                  </label>
                  <input
                    id="persona-name-input"
                    type="text"
                    value={session.personaName}
                    onChange={(e) => onUpdateSession({ ...session, personaName: e.target.value })}
                    className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 text-xs text-stone-900 dark:text-stone-100"
                  />
                  <textarea
                    rows={2}
                    aria-label="User persona description"
                    value={session.personaDescription}
                    onChange={(e) =>
                      onUpdateSession({ ...session, personaDescription: e.target.value })
                    }
                    className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 text-xs text-stone-900 dark:text-stone-100"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setShowPayloadModal(true)}
                  className="w-full py-2 px-3 text-xs font-medium rounded-md border border-stone-300 dark:border-[#2c3342] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#191e28] transition-colors"
                >
                  Inspect Full Ollama Prompt Stack
                </button>
              </>
            )}

            {inspectorTab === 'state' && (
              <div className="space-y-4">
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  PerGens live state tracker. Values here are automatically injected into the system stack while State HUD is enabled.
                </p>

                <div className="space-y-3">
                  <div>
                    <label htmlFor="hud-location" className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1">
                      Location
                    </label>
                    <input
                      id="hud-location"
                      type="text"
                      value={session.tracker.location}
                      onChange={(e) =>
                        onUpdateSession({
                          ...session,
                          tracker: { ...session.tracker, location: e.target.value },
                        })
                      }
                      className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="hud-mood" className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1">
                        Mood
                      </label>
                      <input
                        id="hud-mood"
                        type="text"
                        value={session.tracker.mood}
                        onChange={(e) =>
                          onUpdateSession({
                            ...session,
                            tracker: { ...session.tracker, mood: e.target.value },
                          })
                        }
                        className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="hud-time" className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1">
                        Time / Weather
                      </label>
                      <input
                        id="hud-time"
                        type="text"
                        value={session.tracker.timeOfDay}
                        onChange={(e) =>
                          onUpdateSession({
                            ...session,
                            tracker: { ...session.tracker, timeOfDay: e.target.value },
                          })
                        }
                        className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="hud-objective" className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1">
                      Active Objective
                    </label>
                    <input
                      id="hud-objective"
                      type="text"
                      value={session.tracker.activeObjective}
                      onChange={(e) =>
                        onUpdateSession({
                          ...session,
                          tracker: { ...session.tracker, activeObjective: e.target.value },
                        })
                      }
                      className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 text-xs"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-stone-600 dark:text-stone-300">Condition / HP</span>
                      <span className="font-mono tabular-nums text-stone-500">
                        {session.tracker.health} / {session.tracker.maxHealth}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Condition health slider"
                      min={0}
                      max={session.tracker.maxHealth}
                      value={session.tracker.health}
                      onChange={(e) =>
                        onUpdateSession({
                          ...session,
                          tracker: { ...session.tracker, health: Number(e.target.value) },
                        })
                      }
                      className="w-full accent-amber-600"
                    />
                  </div>

                  <div className="pt-2 border-t border-stone-200 dark:border-[#232834]">
                    <div className="text-xs font-semibold text-stone-700 dark:text-stone-200 mb-2">
                      Inventory ({session.tracker.inventory.length})
                    </div>
                    <ul className="space-y-1 mb-2">
                      {session.tracker.inventory.map((item, idx) => (
                        <li
                          key={`${item}-${idx}`}
                          className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded bg-white dark:bg-[#141820] border border-stone-200 dark:border-[#242a37]"
                        >
                          <span className="truncate">{item}</span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSession({
                                ...session,
                                tracker: {
                                  ...session.tracker,
                                  inventory: session.tracker.inventory.filter((_, i) => i !== idx),
                                },
                              })
                            }
                            aria-label={`Remove ${item}`}
                            className="text-stone-400 hover:text-red-500"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={newItemText}
                        onChange={(e) => setNewItemText(e.target.value)}
                        placeholder="Add item..."
                        aria-label="Add inventory item"
                        className="flex-1 rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newItemText.trim()) return;
                          onUpdateSession({
                            ...session,
                            tracker: {
                              ...session.tracker,
                              inventory: [...session.tracker.inventory, newItemText.trim()],
                            },
                          });
                          setNewItemText('');
                        }}
                        aria-label="Add item to inventory"
                        className="px-2.5 py-1 rounded-md bg-stone-800 dark:bg-amber-600 text-white text-xs font-medium"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {inspectorTab === 'sampler' && (
              <div className="space-y-4">
                <div>
                  <label htmlFor="sampler-model" className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1">
                    Ollama Model Tag
                  </label>
                  <input
                    id="sampler-model"
                    type="text"
                    value={stackConfig.ollamaModel}
                    onChange={(e) => onUpdateStackConfig({ ollamaModel: e.target.value })}
                    className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 text-xs font-mono"
                  />
                  {ollamaProbe.detectedModels && ollamaProbe.detectedModels.length > 0 && (
                    <select
                      aria-label="Choose detected Ollama model"
                      value={stackConfig.ollamaModel}
                      onChange={(e) => onUpdateStackConfig({ ollamaModel: e.target.value })}
                      className="mt-1.5 w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2 py-1.5 text-xs font-mono"
                    >
                      {ollamaProbe.detectedModels.map((model) => (
                        <option key={model} value={model}>
                          {model}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label htmlFor="sampler-temp" className="text-stone-600 dark:text-stone-300">Temperature</label>
                    <span className="font-mono tabular-nums">{stackConfig.temperature.toFixed(2)}</span>
                  </div>
                  <input
                    id="sampler-temp"
                    type="range"
                    min={0.1}
                    max={1.5}
                    step={0.05}
                    value={stackConfig.temperature}
                    onChange={(e) => onUpdateStackConfig({ temperature: Number(e.target.value) })}
                    className="w-full accent-amber-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label htmlFor="sampler-topp" className="text-stone-600 dark:text-stone-300">Top-P</label>
                    <span className="font-mono tabular-nums">{stackConfig.topP.toFixed(2)}</span>
                  </div>
                  <input
                    id="sampler-topp"
                    type="range"
                    min={0.5}
                    max={1}
                    step={0.02}
                    value={stackConfig.topP}
                    onChange={(e) => onUpdateStackConfig({ topP: Number(e.target.value) })}
                    className="w-full accent-amber-600"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <label htmlFor="sampler-rep" className="text-stone-600 dark:text-stone-300">Repeat Penalty</label>
                    <span className="font-mono tabular-nums">{stackConfig.repeatPenalty.toFixed(2)}</span>
                  </div>
                  <input
                    id="sampler-rep"
                    type="range"
                    min={1.0}
                    max={1.35}
                    step={0.02}
                    value={stackConfig.repeatPenalty}
                    onChange={(e) => onUpdateStackConfig({ repeatPenalty: Number(e.target.value) })}
                    className="w-full accent-amber-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label htmlFor="sampler-ctx" className="block text-xs text-stone-600 dark:text-stone-300 mb-1">
                      Context (num_ctx)
                    </label>
                    <select
                      id="sampler-ctx"
                      value={stackConfig.contextWindow}
                      onChange={(e) => onUpdateStackConfig({ contextWindow: Number(e.target.value) })}
                      className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2 py-1.5 text-xs font-mono"
                    >
                      <option value={4096}>4,096</option>
                      <option value={8192}>8,192</option>
                      <option value={16384}>16,384</option>
                      <option value={32768}>32,768</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="sampler-max" className="block text-xs text-stone-600 dark:text-stone-300 mb-1">
                      Max Reply
                    </label>
                    <input
                      id="sampler-max"
                      type="number"
                      min={128}
                      max={4096}
                      step={64}
                      value={stackConfig.maxResponseTokens}
                      onChange={(e) =>
                        onUpdateStackConfig({ maxResponseTokens: Number(e.target.value) || 512 })
                      }
                      className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2 py-1.5 text-xs font-mono tabular-nums"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Ollama Prompt Stack Modal */}
      {showPayloadModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Assembled Ollama prompt stack"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-3xl max-h-[82vh] flex flex-col rounded-xl border border-stone-300 dark:border-[#2b3242] bg-white dark:bg-[#13161c] shadow-xl">
            <div className="px-5 py-3.5 border-b border-stone-200 dark:border-[#232834] flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  Assembled SillyTavern Prompt Stack (Ollama /api/chat)
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                  {assembled.messages.length} messages · {assembled.totalTokens} estimated tokens · {assembled.triggeredLore.length} lorebook entries
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPayloadModal(false)}
                aria-label="Close prompt stack modal"
                className="p-1.5 text-stone-500 hover:text-stone-900 dark:hover:text-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3">
              {assembled.messages.map((m, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-stone-200 dark:border-[#252b38] bg-stone-50 dark:bg-[#0c0e12] p-3"
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="font-semibold text-amber-600 dark:text-amber-400">
                      {m.role.toUpperCase()} — {m.label}
                    </span>
                    <span className="font-mono tabular-nums text-stone-400">
                      ~{estimateTokens(m.content)} tok
                    </span>
                  </div>
                  <pre className="text-xs font-mono whitespace-pre-wrap text-stone-700 dark:text-stone-300 leading-relaxed">
                    {m.content}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
