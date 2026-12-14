import type {
  CharacterCard,
  ChatSession,
  ComfyWorkflowConfig,
  LocalStackConfig,
  LorebookEntry,
  PerGensGenerator,
  ServiceProbeResult,
} from '../types';
import { buildComfyWorkflowJson } from './packager';
import { evaluatePerGensTemplate } from './pergens';
import type { AssembledPromptMessage } from './promptBuilder';

function cleanBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, '');
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 3500
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function probeOllama(baseUrl: string): Promise<ServiceProbeResult> {
  const started = performance.now();
  try {
    const res = await fetchWithTimeout(`${cleanBaseUrl(baseUrl)}/api/tags`);
    if (!res.ok) {
      return {
        id: 'ollama',
        status: 'unreachable',
        detail: `HTTP ${res.status} — ensure OLLAMA_ORIGINS="*" is set.`,
      };
    }
    const data = (await res.json()) as { models?: Array<{ name: string }> };
    const names = (data.models ?? []).map((m) => m.name);
    return {
      id: 'ollama',
      status: 'connected',
      latencyMs: Math.round(performance.now() - started),
      detectedModels: names,
      detail: names.length > 0 ? `${names.length} local model(s) ready` : 'Reachable (no models pulled yet)',
    };
  } catch {
    return {
      id: 'ollama',
      status: 'unreachable',
      detail: 'Not reachable from browser. Run with OLLAMA_ORIGINS="*" on localhost.',
    };
  }
}

export async function probeComfyUI(baseUrl: string): Promise<ServiceProbeResult> {
  const started = performance.now();
  try {
    const res = await fetchWithTimeout(`${cleanBaseUrl(baseUrl)}/system_stats`);
    if (!res.ok) {
      return {
        id: 'comfyui',
        status: 'unreachable',
        detail: `HTTP ${res.status} — launch with --enable-cors-header "*"`,
      };
    }
    const stats = (await res.json()) as {
      devices?: Array<{ name?: string; vram_total?: number }>;
    };
    const gpuName = stats.devices?.[0]?.name || 'ComfyUI Ready';
    return {
      id: 'comfyui',
      status: 'connected',
      latencyMs: Math.round(performance.now() - started),
      detail: gpuName,
    };
  } catch {
    return {
      id: 'comfyui',
      status: 'unreachable',
      detail: 'Not reachable. Start ComfyUI with --enable-cors-header "*"',
    };
  }
}

export async function probeLocalTts(config: LocalStackConfig): Promise<ServiceProbeResult> {
  if (config.ttsProvider === 'browser') {
    const available = typeof window !== 'undefined' && 'speechSynthesis' in window;
    return {
      id: 'tts',
      status: available ? 'connected' : 'unreachable',
      detail: available ? 'Offline OS SpeechSynthesis ready' : 'Browser speech synthesis unavailable',
    };
  }
  const started = performance.now();
  try {
    const endpoint =
      config.ttsProvider === 'kokoro'
        ? `${cleanBaseUrl(config.ttsUrl)}/v1/audio/voices`
        : `${cleanBaseUrl(config.ttsUrl)}/`;
    const res = await fetchWithTimeout(endpoint);
    if (!res.ok) {
      return { id: 'tts', status: 'unreachable', detail: `HTTP ${res.status} at ${config.ttsUrl}` };
    }
    return {
      id: 'tts',
      status: 'connected',
      latencyMs: Math.round(performance.now() - started),
      detail: `${config.ttsProvider.toUpperCase()} server reachable`,
    };
  } catch {
    return {
      id: 'tts',
      status: 'unreachable',
      detail: `Start ${config.ttsProvider} on ${config.ttsUrl} or switch to OS Offline Voice.`,
    };
  }
}

export async function probeLocalStt(baseUrl: string): Promise<ServiceProbeResult> {
  const started = performance.now();
  try {
    const res = await fetchWithTimeout(`${cleanBaseUrl(baseUrl)}/health`);
    if (!res.ok) {
      return { id: 'stt', status: 'unreachable', detail: `HTTP ${res.status} at ${baseUrl}` };
    }
    return {
      id: 'stt',
      status: 'connected',
      latencyMs: Math.round(performance.now() - started),
      detail: 'Whisper server reachable',
    };
  } catch {
    return {
      id: 'stt',
      status: 'unreachable',
      detail: 'Start faster-whisper-server or whisper.cpp on localhost.',
    };
  }
}

/**
 * Streams a real chat completion from local Ollama (/api/chat).
 * Throws if Ollama is unreachable so the caller can show a transparent offline preview.
 */
export async function streamOllamaChat(params: {
  config: LocalStackConfig;
  messages: AssembledPromptMessage[];
  onToken: (accumulated: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const { config, messages, onToken, signal } = params;
  const res = await fetch(`${cleanBaseUrl(config.ollamaUrl)}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify({
      model: config.ollamaModel,
      stream: true,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      options: {
        temperature: config.temperature,
        top_p: config.topP,
        repeat_penalty: config.repeatPenalty,
        num_ctx: config.contextWindow,
        num_predict: config.maxResponseTokens,
      },
    }),
  });

  if (!res.ok || !res.body) {
    throw new Error(`Ollama returned HTTP ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let accumulated = '';
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as { message?: { content?: string } };
        if (parsed.message?.content) {
          accumulated += parsed.message.content;
          onToken(accumulated);
        }
      } catch {
        // Ignore partial chunk
      }
    }
  }

  return accumulated;
}

/**
 * Computes embeddings via local Ollama (/api/embeddings) for semantic RAG.
 */
export async function fetchOllamaEmbedding(
  config: LocalStackConfig,
  text: string
): Promise<number[] | null> {
  try {
    const res = await fetchWithTimeout(
      `${cleanBaseUrl(config.ollamaUrl)}/api/embeddings`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: config.embeddingModel,
          prompt: text,
        }),
      },
      5000
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { embedding?: number[] };
    return Array.isArray(data.embedding) ? data.embedding : null;
  } catch {
    return null;
  }
}

/**
 * Queues a real txt2img prompt on local ComfyUI and polls /history/{prompt_id}
 * until the generated image URL (/view?filename=...) is ready.
 */
export async function generateComfyImage(params: {
  baseUrl: string;
  workflow: ComfyWorkflowConfig;
  prompt: string;
}): Promise<{ imageUrl: string; promptId: string }> {
  const base = cleanBaseUrl(params.baseUrl);
  const graph = buildComfyWorkflowJson(params.workflow, params.prompt);

  const queueRes = await fetchWithTimeout(
    `${base}/prompt`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: graph, client_id: 'hearthlocal-client' }),
    },
    6000
  );

  if (!queueRes.ok) {
    throw new Error(`ComfyUI rejected prompt (HTTP ${queueRes.status})`);
  }

  const queued = (await queueRes.json()) as { prompt_id?: string };
  const promptId = queued.prompt_id;
  if (!promptId) throw new Error('ComfyUI did not return a prompt_id');

  // Poll /history/{prompt_id} up to 60 seconds
  for (let attempt = 0; attempt < 40; attempt++) {
    await new Promise((r) => setTimeout(r, 1500));
    const histRes = await fetchWithTimeout(`${base}/history/${promptId}`, {}, 4000);
    if (!histRes.ok) continue;
    const histJson = (await histRes.json()) as Record<
      string,
      {
        outputs?: Record<
          string,
          { images?: Array<{ filename: string; subfolder: string; type: string }> }
        >;
      }
    >;
    const entry = histJson[promptId];
    if (!entry?.outputs) continue;

    for (const nodeOut of Object.values(entry.outputs)) {
      const img = nodeOut.images?.[0];
      if (img) {
        const qs = new URLSearchParams({
          filename: img.filename,
          subfolder: img.subfolder || '',
          type: img.type || 'output',
        });
        return { imageUrl: `${base}/view?${qs.toString()}`, promptId };
      }
    }
  }

  throw new Error('ComfyUI timed out waiting for rendered image.');
}

/**
 * Speaks a line locally via Kokoro-FastAPI (/v1/audio/speech) or falls back cleanly
 * to the built-in offline OS Web Speech API.
 */
export async function speakLocally(
  text: string,
  config: LocalStackConfig,
  voiceOverride?: string
): Promise<'kokoro' | 'browser' | 'unsupported'> {
  const cleanText = text.replace(/[*_`#]/g, '').slice(0, 900);
  if (!cleanText.trim()) return 'unsupported';

  if (config.ttsProvider === 'kokoro') {
    try {
      const res = await fetchWithTimeout(
        `${cleanBaseUrl(config.ttsUrl)}/v1/audio/speech`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'kokoro',
            input: cleanText,
            voice: voiceOverride || config.ttsVoice || 'af_bella',
            response_format: 'mp3',
          }),
        },
        6000
      );
      if (res.ok) {
        const blob = await res.blob();
        const audioUrl = URL.createObjectURL(blob);
        const audio = new Audio(audioUrl);
        audio.onended = () => URL.revokeObjectURL(audioUrl);
        await audio.play();
        return 'kokoro';
      }
    } catch {
      // Fall through cleanly to offline OS SpeechSynthesis
    }
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.rate = 0.98;
    window.speechSynthesis.speak(utterance);
    return 'browser';
  }

  return 'unsupported';
}

export interface SpeechPlaybackHandle {
  promise: Promise<'kokoro' | 'browser' | 'unsupported'>;
  cancel: () => void;
}

/**
 * Plays a single spoken sentence via local Kokoro-FastAPI or offline OS SpeechSynthesis,
 * returning a promise that resolves when playback finishes plus a cancel() handle for barge-in.
 */
export function speakSentenceCancellable(
  text: string,
  config: LocalStackConfig,
  options: { voiceOverride?: string; rate?: number } = {}
): SpeechPlaybackHandle {
  const cleanText = text.trim().slice(0, 600);
  let cancelled = false;
  let activeAudio: HTMLAudioElement | null = null;
  let activeAbort: AbortController | null = null;
  let activeObjectUrl: string | null = null;

  const cancel = () => {
    cancelled = true;
    activeAbort?.abort();
    if (activeAudio) {
      activeAudio.pause();
      activeAudio.currentTime = 0;
      activeAudio = null;
    }
    if (activeObjectUrl) {
      URL.revokeObjectURL(activeObjectUrl);
      activeObjectUrl = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  const promise = (async (): Promise<'kokoro' | 'browser' | 'unsupported'> => {
    if (!cleanText || cancelled) return 'unsupported';

    if (config.ttsProvider === 'kokoro') {
      try {
        activeAbort = new AbortController();
        const timer = setTimeout(() => activeAbort?.abort(), 5000);
        const res = await fetch(`${cleanBaseUrl(config.ttsUrl)}/v1/audio/speech`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: activeAbort.signal,
          body: JSON.stringify({
            model: 'kokoro',
            input: cleanText,
            voice: options.voiceOverride || config.ttsVoice || 'af_bella',
            speed: options.rate ?? 1.0,
            response_format: 'mp3',
          }),
        });
        clearTimeout(timer);

        if (res.ok && !cancelled) {
          const blob = await res.blob();
          if (cancelled) return 'kokoro';
          activeObjectUrl = URL.createObjectURL(blob);
          const audio = new Audio(activeObjectUrl);
          activeAudio = audio;
          await new Promise<void>((resolve) => {
            audio.onended = () => resolve();
            audio.onerror = () => resolve();
            audio.play().catch(() => resolve());
          });
          if (activeObjectUrl) {
            URL.revokeObjectURL(activeObjectUrl);
            activeObjectUrl = null;
          }
          return 'kokoro';
        }
      } catch {
        if (cancelled) return 'kokoro';
        // Fall back to offline OS SpeechSynthesis cleanly
      }
    }

    if (!cancelled && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      await new Promise<void>((resolve) => {
        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.rate = options.rate ?? 1.0;
        utterance.onend = () => resolve();
        utterance.onerror = () => resolve();
        window.speechSynthesis.speak(utterance);
      });
      return 'browser';
    }

    return 'unsupported';
  })();

  return { promise, cancel };
}

/**
 * Transcribes a recorded audio blob locally using Faster-Whisper (/v1/audio/transcriptions)
 * or whisper.cpp server (/inference) on localhost without internet access.
 */
export async function transcribeWithLocalWhisper(
  sttUrl: string,
  audioBlob: Blob
): Promise<string> {
  const base = cleanBaseUrl(sttUrl);
  const form = new FormData();
  form.append('file', audioBlob, 'voice-turn.webm');
  form.append('model', 'whisper-1');

  const res = await fetchWithTimeout(
    `${base}/v1/audio/transcriptions`,
    { method: 'POST', body: form },
    8000
  );
  if (res.ok) {
    const data = (await res.json()) as { text?: string };
    return (data.text ?? '').trim();
  }

  // Fallback to whisper.cpp /inference endpoint shape
  const altRes = await fetchWithTimeout(
    `${base}/inference`,
    { method: 'POST', body: form },
    8000
  );
  if (!altRes.ok) {
    throw new Error(`Local Whisper returned HTTP ${altRes.status}`);
  }
  const altData = (await altRes.json()) as { text?: string };
  return (altData.text ?? '').trim();
}

/**
 * Transparent local PerGens procedural reply generator used strictly when Ollama
 * is unreachable (e.g., before the user starts Ollama with CORS on their own PC),
 * so every Lorebook trigger, macro, swipe, and state tracker can be tested offline.
 */
export function buildOfflineSandboxReply(params: {
  character: CharacterCard;
  session: ChatSession;
  userText: string;
  triggeredLore: LorebookEntry[];
  generators: PerGensGenerator[];
}): string {
  const { character, session, userText, triggeredLore, generators } = params;
  const mood = session.tracker.mood || 'focused';
  const location = session.tracker.location || 'the archive';

  const keywordLore = triggeredLore.filter((l) => !l.constant);
  const loreHint =
    keywordLore.length > 0
      ? `The mention of ${keywordLore.map((l) => l.title).join(', ')} shifts the room's attention immediately.`
      : `The atmosphere inside ${location} stays hushed and watchful.`;

  const beatTemplate =
    `*{charName} {pauses over a weathered ledger|adjusts the warm lantern wick|glances toward the rain-streaked glass}, expression {measured|quietly intent|sharp with recognition} (${mood}).* ` +
    `"You brought up '${userText.slice(0, 72).replace(/"/g, "'")}' — {that changes our next move|I have been waiting for someone to notice that|let us verify the record before acting}."\n\n` +
    `${loreHint} ` +
    `{Before you decide, check the Context Inspector on the right to see the exact SillyTavern prompt payload, Lorebook triggers, and token budget ready for your local Ollama model.|Connect Ollama with OLLAMA_ORIGINS="*" in Local Stack to stream live responses from your local weights.}`;

  const mergedTables = generators.reduce<Record<string, string[]>>((acc, gen) => {
    return { ...acc, ...gen.tables };
  }, {});

  return evaluatePerGensTemplate(
    beatTemplate.replace(/\{charName\}/g, character.name),
    {
      charName: character.name,
      userName: session.personaName || 'Traveler',
      lastMessage: userText,
      tables: mergedTables,
    }
  );
}
