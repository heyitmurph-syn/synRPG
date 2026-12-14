import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Radio,
  Send,
  Settings2,
  Square,
  Volume2,
} from 'lucide-react';
import type {
  CharacterCard,
  ChatMessage,
  ChatSession,
  LocalStackConfig,
  LorebookEntry,
  MemoryChunk,
  PerGensGenerator,
  PerGensPlugin,
  RegexRule,
  ServiceProbeResult,
} from '../types';
import { assemblePrompt, applyRegexRules } from '../engine/promptBuilder';
import { estimateTokens, getActiveMessageText } from '../engine/lorebook';
import {
  buildOfflineSandboxReply,
  speakSentenceCancellable,
  streamOllamaChat,
  transcribeWithLocalWhisper,
  type SpeechPlaybackHandle,
} from '../engine/localClients';
import {
  buildVoiceCallSystemDirective,
  cleanTextForSpeech,
  computeAudioRms,
  formatCallDuration,
  SentenceStreamChunker,
  type VoiceCallSettings,
  type VoiceCallStatus,
} from '../engine/voiceCall';
import { SafeImage } from './SafeImage';

interface VoiceCallViewProps {
  characters: CharacterCard[];
  activeCharacter: CharacterCard;
  session: ChatSession;
  lorebook: LorebookEntry[];
  memories: MemoryChunk[];
  plugins: PerGensPlugin[];
  generators: PerGensGenerator[];
  regexRules: RegexRule[];
  stackConfig: LocalStackConfig;
  voiceSettings: VoiceCallSettings;
  ollamaProbe: ServiceProbeResult;
  onSelectCharacter: (id: string) => void;
  onUpdateSession: (session: ChatSession) => void;
  onUpdateStackConfig: (patch: Partial<LocalStackConfig>) => void;
  onUpdateVoiceSettings: (patch: Partial<VoiceCallSettings>) => void;
  onOpenChatStudio: () => void;
  onOpenStackTab: () => void;
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const WAVE_BAR_COUNT = 24;

export function VoiceCallView({
  characters,
  activeCharacter,
  session,
  lorebook,
  memories,
  plugins,
  generators,
  regexRules,
  stackConfig,
  voiceSettings,
  ollamaProbe,
  onSelectCharacter,
  onUpdateSession,
  onUpdateStackConfig,
  onUpdateVoiceSettings,
  onOpenChatStudio,
  onOpenStackTab,
}: VoiceCallViewProps) {
  const [callActive, setCallActive] = useState(false);
  const [status, setStatus] = useState<VoiceCallStatus>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [rightTab, setRightTab] = useState<'transcript' | 'settings'>('transcript');
  const [liveCaption, setLiveCaption] = useState('');
  const [spokenInput, setSpokenInput] = useState('');
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState(0);
  const [lastTurnStats, setLastTurnStats] = useState<{
    firstSentenceMs: number;
    engine: 'ollama' | 'sandbox';
    sentencesSpoken: number;
  } | null>(null);
  const [isPushHolding, setIsPushHolding] = useState(false);

  // Refs for clean async lifecycle & instant barge-in cancellation
  const callActiveRef = useRef(false);
  const isMutedRef = useRef(false);
  const sessionRef = useRef(session);
  const statusRef = useRef<VoiceCallStatus>('idle');
  const ollamaAbortRef = useRef<AbortController | null>(null);
  const speechQueueRef = useRef<string[]>([]);
  const speechActiveHandleRef = useRef<SpeechPlaybackHandle | null>(null);
  const speechWorkerRunningRef = useRef(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const interimBufferRef = useRef('');
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [session.messages.length]);

  // Call duration timer
  useEffect(() => {
    if (!callActive) {
      setElapsedSeconds(0);
      return;
    }
    const interval = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [callActive]);

  const stopSilenceTimer = useCallback(() => {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stopBrowserRecognition = useCallback(() => {
    stopSilenceTimer();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore already-stopped recognition
      }
      recognitionRef.current = null;
    }
  }, [stopSilenceTimer]);

  const stopAudioMeter = useCallback(() => {
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
      analyserRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const cancelSpeechAndGeneration = useCallback(() => {
    ollamaAbortRef.current?.abort();
    ollamaAbortRef.current = null;
    speechQueueRef.current = [];
    speechActiveHandleRef.current?.cancel();
    speechActiveHandleRef.current = null;
    speechWorkerRunningRef.current = false;
  }, []);

  const startMicStreamAndMeter = useCallback(async (): Promise<MediaStream | null> => {
    if (mediaStreamRef.current) return mediaStreamRef.current;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        audioCtxRef.current = ctx;
        analyserRef.current = analyser;

        const buffer = new Uint8Array(analyser.frequencyBinCount);
        const sampleMeter = () => {
          if (!callActiveRef.current) return;
          if (analyserRef.current && !isMutedRef.current && statusRef.current === 'listening') {
            analyserRef.current.getByteTimeDomainData(buffer);
            setAudioLevel(computeAudioRms(buffer));
          } else if (statusRef.current === 'speaking') {
            setAudioLevel(0.45 + Math.abs(Math.sin(performance.now() / 160)) * 0.4);
          } else {
            setAudioLevel(0.05);
          }
          meterRafRef.current = requestAnimationFrame(sampleMeter);
        };
        meterRafRef.current = requestAnimationFrame(sampleMeter);
      }
      return stream;
    } catch {
      return null;
    }
  }, []);

  // Forward-declared ref so speech worker can resume listening after finishing
  const startListeningTurnRef = useRef<() => void>(() => {});

  const drainSpeechQueue = useCallback(async () => {
    if (speechWorkerRunningRef.current) return;
    speechWorkerRunningRef.current = true;

    while (speechQueueRef.current.length > 0 && callActiveRef.current) {
      const nextSentence = speechQueueRef.current.shift();
      if (!nextSentence) continue;

      setStatus('speaking');
      setLiveCaption(nextSentence);

      const handle = speakSentenceCancellable(nextSentence, stackConfig, {
        voiceOverride: activeCharacter.voiceId,
        rate: voiceSettings.speechRate,
      });
      speechActiveHandleRef.current = handle;
      await handle.promise;
      speechActiveHandleRef.current = null;
    }

    speechWorkerRunningRef.current = false;

    if (callActiveRef.current && !ollamaAbortRef.current) {
      if (voiceSettings.autoListenAfterReply && voiceSettings.mode === 'hands_free' && !isMutedRef.current) {
        startListeningTurnRef.current();
      } else {
        setStatus('listening');
      }
    }
  }, [stackConfig, activeCharacter.voiceId, voiceSettings.speechRate, voiceSettings.autoListenAfterReply, voiceSettings.mode]);

  const enqueueSentence = useCallback(
    (sentence: string) => {
      if (!sentence.trim()) return;
      speechQueueRef.current.push(sentence.trim());
      void drainSpeechQueue();
    },
    [drainSpeechQueue]
  );

  const handleSubmitSpokenTurn = useCallback(
    async (utterance: string) => {
      const cleanUtterance = utterance.trim();
      if (!cleanUtterance) return;

      stopBrowserRecognition();
      cancelSpeechAndGeneration();

      const startedAt = performance.now();
      let firstSentenceMs: number | null = null;
      let sentencesSpoken = 0;

      const userTimestamp = new Date().toISOString();
      const userMsg: ChatMessage = {
        id: `msg-${Date.now()}-vu`,
        role: 'user',
        senderName: sessionRef.current.personaName || 'Traveler',
        swipes: [cleanUtterance],
        activeSwipe: 0,
        timestamp: userTimestamp,
        tokenEstimate: estimateTokens(cleanUtterance),
      };

      const workingSession: ChatSession = {
        ...sessionRef.current,
        messages: [...sessionRef.current.messages, userMsg],
        updatedAt: userTimestamp,
      };
      sessionRef.current = workingSession;
      onUpdateSession(workingSession);

      setStatus('thinking');
      setLiveCaption(`${activeCharacter.name} is thinking via Ollama (${stackConfig.ollamaModel})...`);
      setCallNotice(null);

      // Assemble full SillyTavern prompt stack + live Voice Call conversational directive
      const assembled = assemblePrompt({
        character: activeCharacter,
        session: workingSession,
        lorebook,
        memories,
        plugins,
        config: stackConfig,
      });

      const voiceDirective = buildVoiceCallSystemDirective(
        activeCharacter.name,
        workingSession.personaName || 'Traveler',
        voiceSettings
      );

      const voiceMessages = [
        ...assembled.messages,
        {
          role: 'system' as const,
          content: voiceDirective,
          label: 'Voice Call Directive',
        },
      ];

      const controller = new AbortController();
      ollamaAbortRef.current = controller;

      const assistantId = `msg-${Date.now()}-va`;
      const chunker = new SentenceStreamChunker(voiceSettings.speakDialogueOnly);

      const commitAssistantText = (rawText: string, engine: 'ollama' | 'sandbox') => {
        const cleaned = applyRegexRules(rawText, regexRules, 'ai_output').trim() || rawText;
        const exists = sessionRef.current.messages.some((m) => m.id === assistantId);
        const updatedMsgs = exists
          ? sessionRef.current.messages.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    swipes: [cleaned],
                    activeSwipe: 0,
                    generatedBy: engine,
                    triggeredLoreIds: assembled.triggeredLore.map((l) => l.id),
                    tokenEstimate: estimateTokens(cleaned),
                  }
                : m
            )
          : [
              ...sessionRef.current.messages,
              {
                id: assistantId,
                role: 'assistant' as const,
                senderName: activeCharacter.name,
                swipes: [cleaned],
                activeSwipe: 0,
                timestamp: new Date().toISOString(),
                generatedBy: engine,
                triggeredLoreIds: assembled.triggeredLore.map((l) => l.id),
                tokenEstimate: estimateTokens(cleaned),
              },
            ];

        const nextSess: ChatSession = {
          ...sessionRef.current,
          messages: updatedMsgs,
          updatedAt: new Date().toISOString(),
        };
        sessionRef.current = nextSess;
        onUpdateSession(nextSess);
      };

      try {
        const finalReply = await streamOllamaChat({
          config: stackConfig,
          messages: voiceMessages,
          signal: controller.signal,
          onToken: (accumulated) => {
            commitAssistantText(accumulated, 'ollama');
            if (voiceSettings.sentenceStreaming) {
              const ready = chunker.pushAccumulated(accumulated);
              for (const sentence of ready) {
                if (firstSentenceMs === null) {
                  firstSentenceMs = Math.round(performance.now() - startedAt);
                }
                sentencesSpoken++;
                enqueueSentence(sentence);
              }
            }
          },
        });

        commitAssistantText(finalReply, 'ollama');
        const remaining = voiceSettings.sentenceStreaming
          ? chunker.flush()
          : [cleanTextForSpeech(finalReply, voiceSettings.speakDialogueOnly)].filter(Boolean);

        for (const sentence of remaining) {
          if (firstSentenceMs === null) {
            firstSentenceMs = Math.round(performance.now() - startedAt);
          }
          sentencesSpoken++;
          enqueueSentence(sentence);
        }

        setLastTurnStats({
          firstSentenceMs: firstSentenceMs ?? Math.round(performance.now() - startedAt),
          engine: 'ollama',
          sentencesSpoken,
        });
      } catch (err) {
        if ((err as Error).name === 'AbortError') {
          setCallNotice('Interrupted current response.');
        } else {
          // Transparent offline local voice preview when Ollama isn't reachable on localhost
          const fallbackRaw = buildOfflineSandboxReply({
            character: activeCharacter,
            session: workingSession,
            userText: cleanUtterance,
            triggeredLore: assembled.triggeredLore,
            generators,
          });
          commitAssistantText(fallbackRaw, 'sandbox');
          setCallNotice(
            `Ollama unreachable at ${stackConfig.ollamaUrl} — previewing sentence-chunked local voice pipeline.`
          );

          const sentences = [
            ...chunker.pushAccumulated(fallbackRaw),
            ...chunker.flush(),
          ];
          const spokenBatch = sentences.length > 0
            ? sentences
            : [cleanTextForSpeech(fallbackRaw, voiceSettings.speakDialogueOnly)].filter(Boolean);

          firstSentenceMs = Math.round(performance.now() - startedAt);
          for (const s of spokenBatch) {
            sentencesSpoken++;
            enqueueSentence(s);
          }

          setLastTurnStats({
            firstSentenceMs,
            engine: 'sandbox',
            sentencesSpoken,
          });
        }
      } finally {
        ollamaAbortRef.current = null;
        if (
          callActiveRef.current &&
          !speechWorkerRunningRef.current &&
          speechQueueRef.current.length === 0
        ) {
          setStatus('listening');
        }
      }
    },
    [
      activeCharacter,
      cancelSpeechAndGeneration,
      enqueueSentence,
      generators,
      lorebook,
      memories,
      onUpdateSession,
      plugins,
      regexRules,
      stackConfig,
      stopBrowserRecognition,
      voiceSettings,
    ]
  );

  const startListeningTurn = useCallback(() => {
    if (!callActiveRef.current || isMutedRef.current) return;
    stopBrowserRecognition();
    interimBufferRef.current = '';
    setStatus('listening');

    if (voiceSettings.sttEngine === 'whisper') {
      setLiveCaption(
        voiceSettings.mode === 'push_to_talk'
          ? 'Hold Push-to-Talk (or Spacebar) to record for Local Whisper...'
          : 'Press Record Turn or type below to send to Local Whisper...'
      );
      return;
    }

    const SpeechRec =
      (window as unknown as {
        SpeechRecognition?: new () => BrowserSpeechRecognition;
        webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
      }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => BrowserSpeechRecognition })
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      setLiveCaption(
        'Browser speech capture unavailable — type a spoken line below or switch STT to Local Whisper.'
      );
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      recognitionRef.current = rec;
      setLiveCaption('Listening...');

      rec.onresult = (event) => {
        let finalText = '';
        let interimText = '';
        for (let i = 0; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript ?? '';
          if (event.results[i].isFinal) finalText += `${piece} `;
          else interimText += piece;
        }
        const combined = `${finalText}${interimText}`.trim();
        interimBufferRef.current = combined;
        setLiveCaption(combined || 'Listening...');

        if (voiceSettings.mode === 'hands_free' && combined.length > 0) {
          stopSilenceTimer();
          silenceTimerRef.current = window.setTimeout(() => {
            const committed = interimBufferRef.current.trim();
            if (committed && callActiveRef.current && statusRef.current === 'listening') {
              void handleSubmitSpokenTurn(committed);
            }
          }, voiceSettings.silenceTimeoutMs);
        }
      };

      rec.onerror = (evt) => {
        if (evt.error === 'not-allowed') {
          setCallNotice('Microphone permission blocked. Use the spoken text input below or allow mic access.');
        }
      };

      rec.onend = () => {
        if (
          callActiveRef.current &&
          !isMutedRef.current &&
          statusRef.current === 'listening' &&
          voiceSettings.mode === 'hands_free'
        ) {
          // Keep hands-free call alive if recognition ended cleanly without text
          if (interimBufferRef.current.trim()) {
            void handleSubmitSpokenTurn(interimBufferRef.current.trim());
          }
        }
      };

      rec.start();
    } catch {
      setLiveCaption('Ready for voice input — type below or allow microphone access.');
    }
  }, [
    handleSubmitSpokenTurn,
    stopBrowserRecognition,
    stopSilenceTimer,
    voiceSettings.mode,
    voiceSettings.silenceTimeoutMs,
    voiceSettings.sttEngine,
  ]);

  useEffect(() => {
    startListeningTurnRef.current = startListeningTurn;
  }, [startListeningTurn]);

  const handleStartCall = async () => {
    callActiveRef.current = true;
    setCallActive(true);
    setIsMuted(false);
    isMutedRef.current = false;
    setCallNotice(null);
    setStatus('listening');
    setLiveCaption(`Connected to ${activeCharacter.name} via Ollama (${stackConfig.ollamaModel})`);

    await startMicStreamAndMeter();
    startListeningTurn();
  };

  const handleEndCall = useCallback(() => {
    callActiveRef.current = false;
    setCallActive(false);
    setStatus('idle');
    setLiveCaption('');
    stopBrowserRecognition();
    cancelSpeechAndGeneration();
    stopAudioMeter();
  }, [cancelSpeechAndGeneration, stopAudioMeter, stopBrowserRecognition]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      callActiveRef.current = false;
      stopBrowserRecognition();
      cancelSpeechAndGeneration();
      stopAudioMeter();
    };
  }, [cancelSpeechAndGeneration, stopAudioMeter, stopBrowserRecognition]);

  const handleInterrupt = () => {
    cancelSpeechAndGeneration();
    if (callActiveRef.current) {
      setCallNotice('Interrupted — listening for your next line.');
      startListeningTurn();
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    isMutedRef.current = nextMuted;
    if (nextMuted) {
      stopBrowserRecognition();
      setLiveCaption('Microphone muted.');
    } else if (callActiveRef.current && statusRef.current === 'listening') {
      startListeningTurn();
    }
  };

  // Push-to-Talk recording for Local Whisper or Browser STT
  const handlePushStart = async () => {
    if (!callActiveRef.current) return;
    cancelSpeechAndGeneration();
    setIsPushHolding(true);

    if (voiceSettings.sttEngine === 'whisper') {
      const stream = await startMicStreamAndMeter();
      if (!stream || typeof MediaRecorder === 'undefined') {
        setCallNotice('Microphone unavailable for Whisper recording. Type a spoken line below.');
        setIsPushHolding(false);
        return;
      }
      recordedChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.start();
      setStatus('listening');
      setLiveCaption('Recording audio for Local Whisper...');
    } else {
      startListeningTurn();
    }
  };

  const handlePushRelease = async () => {
    if (!isPushHolding) return;
    setIsPushHolding(false);

    if (voiceSettings.sttEngine === 'whisper' && mediaRecorderRef.current) {
      const recorder = mediaRecorderRef.current;
      mediaRecorderRef.current = null;
      const blob = await new Promise<Blob>((resolve) => {
        recorder.onstop = () => resolve(new Blob(recordedChunksRef.current, { type: 'audio/webm' }));
        recorder.stop();
      });
      setStatus('transcribing');
      setLiveCaption(`Transcribing via Local Whisper (${stackConfig.sttUrl})...`);
      try {
        const text = await transcribeWithLocalWhisper(stackConfig.sttUrl, blob);
        if (text) {
          await handleSubmitSpokenTurn(text);
        } else {
          setStatus('listening');
          setLiveCaption('No speech detected. Hold Push-to-Talk to try again.');
        }
      } catch {
        setStatus('listening');
        setCallNotice(
          `Local Whisper unreachable at ${stackConfig.sttUrl}. Switch STT to Browser/OS Speech or start Faster-Whisper.`
        );
      }
      return;
    }

    const spoken = interimBufferRef.current.trim();
    stopBrowserRecognition();
    if (spoken) {
      await handleSubmitSpokenTurn(spoken);
    }
  };

  const handleManualSpokenSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = spokenInput.trim();
    if (!text) return;
    setSpokenInput('');
    if (!callActiveRef.current) {
      callActiveRef.current = true;
      setCallActive(true);
    }
    await handleSubmitSpokenTurn(text);
  };

  const waveBars = useMemo(() => {
    return Array.from({ length: WAVE_BAR_COUNT }, (_, idx) => {
      const distFromCenter = Math.abs(idx - (WAVE_BAR_COUNT - 1) / 2) / (WAVE_BAR_COUNT / 2);
      const envelope = Math.max(0.2, 1 - distFromCenter * 0.78);
      if (!callActive) return 10;
      if (status === 'thinking') {
        return Math.round(14 + Math.abs(Math.sin(idx * 0.65)) * 18);
      }
      const dynamic = Math.max(0.08, audioLevel) * envelope;
      return Math.min(100, Math.max(10, Math.round(dynamic * 95)));
    });
  }, [audioLevel, callActive, status]);

  const statusText: Record<VoiceCallStatus, string> = {
    idle: 'Ready to Call',
    listening: isMuted ? 'Muted' : 'Listening',
    transcribing: 'Transcribing (Whisper)',
    thinking: `Ollama Generating (${stackConfig.ollamaModel})`,
    speaking: `Speaking (${activeCharacter.voiceId})`,
  };

  return (
    <div className="h-full flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden bg-white dark:bg-[#0c0e12]">
      {/* Left / Main Voice Call Stage */}
      <section className="shrink-0 lg:shrink lg:flex-1 min-w-0 flex flex-col justify-between lg:overflow-y-auto p-5 sm:p-8">
        {/* Top Stage Bar: Character Picker & Live Status */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-stone-200 dark:border-[#232834]">
          <div className="flex items-center gap-3 min-w-0">
            <label htmlFor="voice-char-select" className="sr-only">
              Select character to call
            </label>
            <select
              id="voice-char-select"
              value={activeCharacter.id}
              disabled={callActive}
              onChange={(e) => onSelectCharacter(e.target.value)}
              className="rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-1.5 text-sm font-semibold text-stone-900 dark:text-stone-100 disabled:opacity-60"
            >
              {characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <span className="text-xs text-stone-500 dark:text-stone-400 truncate hidden sm:inline">
              Ollama: <span className="font-mono">{stackConfig.ollamaModel}</span> · Voice:{' '}
              <span className="font-mono">{activeCharacter.voiceId}</span>
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
            <span
              data-testid="voice-call-status"
              className={
                callActive
                  ? status === 'speaking'
                    ? 'text-amber-600 dark:text-amber-400 font-semibold'
                    : 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-stone-500 dark:text-stone-400'
              }
            >
              {statusText[status]}
            </span>
            <span className="text-stone-400" aria-hidden="true">·</span>
            <span data-testid="voice-call-timer" className="text-stone-700 dark:text-stone-200">
              {formatCallDuration(elapsedSeconds)}
            </span>
          </div>
        </div>

        {/* Center Acoustic Portrait Stage */}
        <div className="my-auto py-6 flex flex-col items-center text-center max-w-xl mx-auto w-full space-y-6">
          <div className="relative">
            <div
              className={`rounded-2xl p-1.5 border transition-colors ${
                callActive && status === 'speaking'
                  ? 'border-amber-500 bg-amber-500/10'
                  : callActive && status === 'listening' && !isMuted
                    ? 'border-emerald-500/70 bg-emerald-500/5'
                    : 'border-stone-200 dark:border-[#262c39] bg-stone-100 dark:bg-[#13161c]'
              }`}
            >
              <SafeImage
                src={activeCharacter.avatar}
                alt={activeCharacter.name}
                fallbackLabel={activeCharacter.name}
                className="w-36 h-36 sm:w-44 sm:h-44 rounded-xl"
              />
            </div>
          </div>

          <div className="space-y-1">
            <h1 className="text-xl font-semibold text-stone-900 dark:text-stone-100">
              {activeCharacter.name}
            </h1>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {activeCharacter.tagline}
            </p>
          </div>

          {/* Real-Time Acoustic Level Bars */}
          <div
            aria-hidden="true"
            className="h-12 flex items-center justify-center gap-1.5 w-full max-w-xs"
          >
            {waveBars.map((heightPct, idx) => (
              <span
                key={idx}
                className={`w-1.5 rounded-full transition-all duration-100 ${
                  !callActive
                    ? 'bg-stone-300 dark:bg-[#252b38]'
                    : status === 'speaking'
                      ? 'bg-amber-500'
                      : status === 'thinking'
                        ? 'bg-stone-400 dark:bg-stone-500'
                        : 'bg-emerald-500'
                }`}
                style={{ height: `${heightPct}%` }}
              />
            ))}
          </div>

          {/* Live Caption / Streaming Subtitle */}
          <div
            data-testid="voice-live-caption"
            className="w-full min-h-[56px] rounded-xl border border-stone-200 dark:border-[#232834] bg-stone-50 dark:bg-[#13161c] px-4 py-3 text-sm text-stone-700 dark:text-stone-200 flex items-center justify-center"
          >
            <p className="font-serif leading-relaxed">
              {liveCaption ||
                `Start a local voice call powered by Ollama (${stackConfig.ollamaModel}) with sentence-by-sentence streaming speech.`}
            </p>
          </div>

          {/* Primary Call Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            {!callActive ? (
              <button
                type="button"
                onClick={handleStartCall}
                className="px-6 py-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Phone className="w-4 h-4" />
                <span>Start Voice Call</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-pressed={isMuted}
                  className={`px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap ${
                    isMuted
                      ? 'border-red-500/50 bg-red-500/10 text-red-600 dark:text-red-300'
                      : 'border-stone-300 dark:border-[#2a3140] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#191e28]'
                  }`}
                >
                  {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  <span>{isMuted ? 'Unmute Mic' : 'Mute Mic'}</span>
                </button>

                {voiceSettings.mode === 'push_to_talk' && (
                  <button
                    type="button"
                    onMouseDown={() => void handlePushStart()}
                    onMouseUp={() => void handlePushRelease()}
                    onTouchStart={() => void handlePushStart()}
                    onTouchEnd={() => void handlePushRelease()}
                    className={`px-4 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                      isPushHolding
                        ? 'bg-emerald-600 text-white'
                        : 'bg-amber-600 hover:bg-amber-500 text-white'
                    }`}
                  >
                    <Radio className="w-4 h-4" />
                    <span>{isPushHolding ? 'Release to Send' : 'Hold to Speak'}</span>
                  </button>
                )}

                {(status === 'thinking' || status === 'speaking') && (
                  <button
                    type="button"
                    onClick={handleInterrupt}
                    className="px-4 py-2.5 rounded-lg border border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 text-xs font-medium flex items-center gap-2 whitespace-nowrap"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>Interrupt</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleEndCall}
                  className="px-5 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>End Call</span>
                </button>
              </>
            )}
          </div>

          {lastTurnStats && (
            <div className="text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
              Last turn: {lastTurnStats.firstSentenceMs}ms to first sentence ·{' '}
              {lastTurnStats.sentencesSpoken} spoken chunk(s) ·{' '}
              {lastTurnStats.engine === 'ollama' ? 'Live Ollama Stream' : 'Offline Pipeline Preview'}
            </div>
          )}

          {callNotice && (
            <div className="w-full rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2 text-left">
              <span>{callNotice}</span>
              {ollamaProbe.status !== 'connected' && (
                <button
                  type="button"
                  onClick={onOpenStackTab}
                  className="font-semibold underline whitespace-nowrap"
                >
                  Configure Ollama
                </button>
              )}
            </div>
          )}
        </div>

        {/* Bottom Spoken Input Bar (Keyboard / No-Mic Testing & Accessibility) */}
        <form
          onSubmit={handleManualSpokenSubmit}
          className="pt-4 border-t border-stone-200 dark:border-[#232834] max-w-2xl mx-auto w-full space-y-2"
        >
          <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
            <span>Speak via microphone or send a direct spoken line to Ollama</span>
            <span className="font-mono">
              {voiceSettings.mode === 'hands_free' ? 'Hands-Free VAD' : 'Push-to-Talk'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={spokenInput}
              onChange={(e) => setSpokenInput(e.target.value)}
              placeholder={`Say something aloud to ${activeCharacter.name}...`}
              aria-label="Direct spoken line input"
              className="flex-1 rounded-lg border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3.5 py-2.5 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400"
            />
            <button
              type="submit"
              disabled={!spokenInput.trim() || status === 'thinking'}
              className="px-4 py-2.5 rounded-lg bg-stone-900 dark:bg-amber-600 hover:bg-stone-800 dark:hover:bg-amber-500 disabled:opacity-45 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Speak Turn</span>
            </button>
          </div>
        </form>
      </section>

      {/* Right Column: Live Call Transcript & Ollama Voice Pipeline Settings */}
      <aside
        aria-label="Voice call transcript and settings"
        className="w-full lg:w-96 shrink-0 border-t lg:border-t-0 lg:border-l border-stone-200 dark:border-[#232834] bg-stone-50/70 dark:bg-[#101319] flex flex-col lg:min-h-0"
      >
        <div className="p-3 border-b border-stone-200 dark:border-[#232834] flex items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Voice call panels"
            className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-stone-200/70 dark:bg-[#171b24] flex-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={rightTab === 'transcript'}
              onClick={() => setRightTab('transcript')}
              className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                rightTab === 'transcript'
                  ? 'bg-white dark:bg-[#232938] text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              Call Transcript ({session.messages.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rightTab === 'settings'}
              onClick={() => setRightTab('settings')}
              className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
                rightTab === 'settings'
                  ? 'bg-white dark:bg-[#232938] text-stone-900 dark:text-stone-100 shadow-xs'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
              }`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Ollama Voice</span>
            </button>
          </div>
        </div>

        {rightTab === 'transcript' ? (
          <div className="flex-1 flex flex-col lg:min-h-0">
            <div className="max-h-96 lg:max-h-none lg:flex-1 overflow-y-auto p-4 space-y-3">
              {session.messages.map((msg, idx) => {
                const raw = getActiveMessageText(msg)
                  .replace(/\{\{user\}\}/gi, session.personaName || 'Traveler')
                  .replace(/\{\{char\}\}/gi, activeCharacter.name);
                return (
                  <div
                    key={msg.id}
                    className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                      msg.role === 'user'
                        ? 'border-amber-200/80 dark:border-amber-500/20 bg-amber-50/50 dark:bg-[#161922]'
                        : 'border-stone-200 dark:border-[#232834] bg-white dark:bg-[#13161c]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-stone-900 dark:text-stone-100">
                        {msg.senderName} · #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const spoken = cleanTextForSpeech(raw, voiceSettings.speakDialogueOnly);
                          if (spoken) {
                            void speakSentenceCancellable(spoken, stackConfig, {
                              voiceOverride: activeCharacter.voiceId,
                              rate: voiceSettings.speechRate,
                            }).promise;
                          }
                        }}
                        aria-label={`Replay line ${idx + 1}`}
                        className="p-1 text-stone-400 hover:text-amber-500 rounded"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-wrap">
                      {raw}
                    </p>
                  </div>
                );
              })}
              <div ref={transcriptEndRef} />
            </div>

            <div className="p-3 border-t border-stone-200 dark:border-[#232834]">
              <button
                type="button"
                onClick={onOpenChatStudio}
                className="w-full py-2 px-3 rounded-md border border-stone-300 dark:border-[#2a3140] text-xs font-medium text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#191e28] flex items-center justify-center gap-1.5"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Synced with Chat Studio — Open Text View</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
            <div>
              <label htmlFor="vc-ollama-model" className="block font-medium text-stone-700 dark:text-stone-300 mb-1">
                Ollama Voice Model
              </label>
              <input
                id="vc-ollama-model"
                type="text"
                value={stackConfig.ollamaModel}
                onChange={(e) => onUpdateStackConfig({ ollamaModel: e.target.value })}
                className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 font-mono"
              />
              <p className="text-stone-500 dark:text-stone-400 mt-1">
                Fast 8B–12B quantized models (e.g. mistral-nemo:12b, gemma3:12b, llama3.1:8b) keep first-sentence latency under 1.5s.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="vc-mode" className="block font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Turn Mode
                </label>
                <select
                  id="vc-mode"
                  value={voiceSettings.mode}
                  onChange={(e) =>
                    onUpdateVoiceSettings({
                      mode: e.target.value as VoiceCallSettings['mode'],
                    })
                  }
                  className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2 py-1.5"
                >
                  <option value="hands_free">Hands-Free VAD</option>
                  <option value="push_to_talk">Push-to-Talk</option>
                </select>
              </div>
              <div>
                <label htmlFor="vc-stt" className="block font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Speech Input (STT)
                </label>
                <select
                  id="vc-stt"
                  value={voiceSettings.sttEngine}
                  onChange={(e) =>
                    onUpdateVoiceSettings({
                      sttEngine: e.target.value as VoiceCallSettings['sttEngine'],
                    })
                  }
                  className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2 py-1.5"
                >
                  <option value="browser">Browser / OS Speech</option>
                  <option value="whisper">Local Whisper Server</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="vc-style" className="block font-medium text-stone-700 dark:text-stone-300 mb-1">
                Spoken Reply Cadence
              </label>
              <select
                id="vc-style"
                value={voiceSettings.responseStyle}
                onChange={(e) =>
                  onUpdateVoiceSettings({
                    responseStyle: e.target.value as VoiceCallSettings['responseStyle'],
                  })
                }
                className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5"
              >
                <option value="concise">Concise (1–2 rapid sentences)</option>
                <option value="natural">Natural (1–3 conversational sentences)</option>
                <option value="expressive">Expressive (2–4 dramatic sentences)</option>
              </select>
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="vc-rate" className="font-medium text-stone-700 dark:text-stone-300">
                  Speech Rate
                </label>
                <span className="font-mono tabular-nums text-stone-500">
                  {voiceSettings.speechRate.toFixed(2)}×
                </span>
              </div>
              <input
                id="vc-rate"
                type="range"
                min={0.8}
                max={1.4}
                step={0.05}
                value={voiceSettings.speechRate}
                onChange={(e) => onUpdateVoiceSettings({ speechRate: Number(e.target.value) })}
                className="w-full accent-amber-600"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="vc-silence" className="font-medium text-stone-700 dark:text-stone-300">
                  Hands-Free Pause Auto-Send
                </label>
                <span className="font-mono tabular-nums text-stone-500">
                  {(voiceSettings.silenceTimeoutMs / 1000).toFixed(1)}s
                </span>
              </div>
              <input
                id="vc-silence"
                type="range"
                min={800}
                max={2600}
                step={200}
                value={voiceSettings.silenceTimeoutMs}
                onChange={(e) =>
                  onUpdateVoiceSettings({ silenceTimeoutMs: Number(e.target.value) })
                }
                className="w-full accent-amber-600"
              />
            </div>

            <div className="space-y-2.5 pt-3 border-t border-stone-200 dark:border-[#232834]">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={voiceSettings.sentenceStreaming}
                  onChange={(e) =>
                    onUpdateVoiceSettings({ sentenceStreaming: e.target.checked })
                  }
                  className="mt-0.5 accent-amber-600"
                />
                <span>
                  <strong className="block text-stone-800 dark:text-stone-200">
                    Sentence-Chunked Streaming TTS
                  </strong>
                  <span className="text-stone-500 dark:text-stone-400">
                    Begin speaking sentence 1 while Ollama is still streaming tokens.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={voiceSettings.speakDialogueOnly}
                  onChange={(e) =>
                    onUpdateVoiceSettings({ speakDialogueOnly: e.target.checked })
                  }
                  className="mt-0.5 accent-amber-600"
                />
                <span>
                  <strong className="block text-stone-800 dark:text-stone-200">
                    Speak Dialogue Only (Strip *Actions*)
                  </strong>
                  <span className="text-stone-500 dark:text-stone-400">
                    Skip italicized stage directions and hidden &lt;think&gt; reasoning blocks when speaking aloud.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={voiceSettings.autoListenAfterReply}
                  onChange={(e) =>
                    onUpdateVoiceSettings({ autoListenAfterReply: e.target.checked })
                  }
                  className="mt-0.5 accent-amber-600"
                />
                <span>
                  <strong className="block text-stone-800 dark:text-stone-200">
                    Auto-Listen After Reply
                  </strong>
                  <span className="text-stone-500 dark:text-stone-400">
                    Re-open microphone automatically once {activeCharacter.name} finishes speaking.
                  </span>
                </span>
              </label>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
