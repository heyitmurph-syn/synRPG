export type VoiceCallStatus =
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'thinking'
  | 'speaking';

export interface VoiceCallSettings {
  mode: 'hands_free' | 'push_to_talk';
  sttEngine: 'browser' | 'whisper';
  speakDialogueOnly: boolean;
  sentenceStreaming: boolean;
  autoListenAfterReply: boolean;
  silenceTimeoutMs: number;
  speechRate: number;
  responseStyle: 'concise' | 'natural' | 'expressive';
}

export const DEFAULT_VOICE_CALL_SETTINGS: VoiceCallSettings = {
  mode: 'hands_free',
  sttEngine: 'browser',
  speakDialogueOnly: true,
  sentenceStreaming: true,
  autoListenAfterReply: true,
  silenceTimeoutMs: 1400,
  speechRate: 1.0,
  responseStyle: 'natural',
};

/**
 * Removes <think> blocks, markdown symbols, and optionally *stage directions*
 * so spoken TTS output sounds like natural human speech.
 */
export function cleanTextForSpeech(raw: string, speakDialogueOnly: boolean): string {
  let out = raw
    .replace(/<think>[\s\S]*?<\/think>/gi, ' ')
    .replace(/\*\*([^*]+)\*\*/g, '$1');

  if (speakDialogueOnly) {
    // Strip *action narration* blocks while keeping quoted/spoken dialogue
    const withoutActions = out.replace(/\*[^*]+\*/g, ' ');
    if (withoutActions.replace(/["'“”\s]/g, '').length > 0) {
      out = withoutActions;
    }
  }

  return out
    .replace(/[*_`#~>]/g, '')
    .replace(/[“”"]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const ABBREVIATIONS = /\b(?:Mr|Mrs|Ms|Dr|Prof|St|Capt|Lt|Sr|Jr|vs|etc|e\.g|i\.e)\.$/i;

/**
 * Incremental sentence chunker that feeds streamed Ollama tokens directly into
 * sequential TTS playback so the character begins speaking on the first sentence
 * instead of waiting for the entire LLM reply to finish.
 */
export class SentenceStreamChunker {
  private consumedLength = 0;
  private pendingBuffer = '';
  private readonly speakDialogueOnly: boolean;

  constructor(speakDialogueOnly: boolean) {
    this.speakDialogueOnly = speakDialogueOnly;
  }

  /**
   * Accepts the latest accumulated Ollama response string and returns any newly
   * completed sentences ready for immediate speech synthesis.
   */
  pushAccumulated(accumulated: string): string[] {
    // Wait while inside an unclosed <think> reasoning block
    const lower = accumulated.toLowerCase();
    const lastOpenThink = lower.lastIndexOf('<think>');
    const lastCloseThink = lower.lastIndexOf('</think>');
    if (lastOpenThink !== -1 && lastCloseThink < lastOpenThink) {
      return [];
    }

    const sanitizedFull = accumulated.replace(/<think>[\s\S]*?<\/think>/gi, '');
    if (sanitizedFull.length <= this.consumedLength) return [];

    const delta = sanitizedFull.slice(this.consumedLength);
    this.consumedLength = sanitizedFull.length;
    this.pendingBuffer += delta;

    return this.extractCompleteSentences();
  }

  private extractCompleteSentences(): string[] {
    const emitted: string[] = [];

    // Do not split inside an unclosed *stage direction* if stripping actions
    if (this.speakDialogueOnly) {
      const starCount = (this.pendingBuffer.match(/\*/g) ?? []).length;
      if (starCount % 2 === 1) {
        return emitted;
      }
    }

    const boundaryRegex = /([.!?]+["”']?(?:\s+|$)|\n{2,})/g;
    let lastCut = 0;
    let match: RegExpExecArray | null;

    while ((match = boundaryRegex.exec(this.pendingBuffer)) !== null) {
      const candidateEnd = match.index + match[0].length;
      const candidate = this.pendingBuffer.slice(lastCut, candidateEnd).trim();

      if (ABBREVIATIONS.test(candidate)) {
        continue;
      }

      const cleaned = cleanTextForSpeech(candidate, this.speakDialogueOnly);
      if (cleaned.length >= 2) {
        emitted.push(cleaned);
      }
      lastCut = candidateEnd;
    }

    if (lastCut > 0) {
      this.pendingBuffer = this.pendingBuffer.slice(lastCut);
    }

    return emitted;
  }

  /**
   * Flushes any trailing fragment after the Ollama stream finishes.
   */
  flush(): string[] {
    const cleaned = cleanTextForSpeech(this.pendingBuffer, this.speakDialogueOnly);
    this.pendingBuffer = '';
    return cleaned.length >= 2 ? [cleaned] : [];
  }
}

/**
 * Builds the Ollama system directive appended during an active Voice Call so the
 * local model outputs crisp, low-latency spoken dialogue instead of long essays.
 */
export function buildVoiceCallSystemDirective(
  charName: string,
  userName: string,
  settings: VoiceCallSettings
): string {
  const lengthHint =
    settings.responseStyle === 'concise'
      ? 'Keep replies to 1-2 crisp spoken sentences (under 35 words).'
      : settings.responseStyle === 'expressive'
        ? 'Reply in 2-4 vivid, expressive spoken sentences with natural rhythm and emotion.'
        : 'Reply in 1-3 natural conversational sentences (under 65 words) suitable for a live voice call.';

  const formatHint = settings.speakDialogueOnly
    ? 'Output spoken words directly without markdown lists, code blocks, or lengthy stage narration.'
    : 'You may include brief *actions*, but prioritize clear spoken dialogue.';

  return `[LIVE VOICE CALL WITH ${userName}] You are speaking live over audio as ${charName}. ${lengthHint} ${formatHint} Never output URLs, bullet lists, or meta commentary.`;
}

/**
 * Computes normalized 0..1 audio energy (RMS) from a Web Audio time-domain buffer
 * for real-time Voice Activity Detection (VAD) and live waveform metering.
 */
export function computeAudioRms(samples: Uint8Array): number {
  if (samples.length === 0) return 0;
  let sumSquares = 0;
  for (let i = 0; i < samples.length; i++) {
    const centered = (samples[i] - 128) / 128;
    sumSquares += centered * centered;
  }
  return Math.min(1, Math.sqrt(sumSquares / samples.length) * 2.4);
}

/**
 * Formats call elapsed seconds into tabular MM:SS clock format.
 */
export function formatCallDuration(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
