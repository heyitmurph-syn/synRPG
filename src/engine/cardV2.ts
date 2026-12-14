import type { CharacterCard } from '../types';

export interface CharaCardV2Json {
  spec: 'chara_card_v2';
  spec_version: '2.0';
  data: {
    name: string;
    description: string;
    personality: string;
    scenario: string;
    first_mes: string;
    mes_example: string;
    creator_notes: string;
    system_prompt: string;
    alternate_greetings: string[];
    tags: string[];
    extensions?: {
      hearthlocal?: {
        tagline?: string;
        voiceId?: string;
        comfyPromptPrefix?: string;
      };
    };
  };
}

export function exportCharacterToCardV2(card: CharacterCard): CharaCardV2Json {
  return {
    spec: 'chara_card_v2',
    spec_version: '2.0',
    data: {
      name: card.name,
      description: card.description,
      personality: card.personality,
      scenario: card.scenario,
      first_mes: card.firstMessage,
      mes_example: card.exampleDialogue,
      creator_notes: card.creatorNotes,
      system_prompt: card.systemPrompt,
      alternate_greetings: card.alternateGreetings,
      tags: card.tags,
      extensions: {
        hearthlocal: {
          tagline: card.tagline,
          voiceId: card.voiceId,
          comfyPromptPrefix: card.comfyPromptPrefix,
        },
      },
    },
  };
}

export function importCharacterFromCardV2(
  raw: unknown,
  fallbackAvatar = ''
): CharacterCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const data = (obj.spec === 'chara_card_v2' && obj.data && typeof obj.data === 'object'
    ? obj.data
    : obj) as Record<string, unknown>;

  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!name) return null;

  const ext = (data.extensions as Record<string, unknown> | undefined)?.hearthlocal as
    | Record<string, unknown>
    | undefined;

  return {
    id: `char-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    tagline:
      typeof ext?.tagline === 'string' && ext.tagline.trim()
        ? ext.tagline
        : 'Imported Tavern Character Card',
    avatar: fallbackAvatar,
    description: typeof data.description === 'string' ? data.description : '',
    personality: typeof data.personality === 'string' ? data.personality : '',
    scenario: typeof data.scenario === 'string' ? data.scenario : '',
    firstMessage:
      typeof data.first_mes === 'string'
        ? data.first_mes
        : typeof data.firstMessage === 'string'
          ? data.firstMessage
          : `*${name} looks up as you enter.*`,
    alternateGreetings: Array.isArray(data.alternate_greetings)
      ? data.alternate_greetings.filter((g): g is string => typeof g === 'string')
      : [],
    exampleDialogue: typeof data.mes_example === 'string' ? data.mes_example : '',
    systemPrompt: typeof data.system_prompt === 'string' ? data.system_prompt : '',
    creatorNotes: typeof data.creator_notes === 'string' ? data.creator_notes : '',
    tags: Array.isArray(data.tags)
      ? data.tags.filter((t): t is string => typeof t === 'string')
      : [],
    voiceId: typeof ext?.voiceId === 'string' ? ext.voiceId : 'af_bella',
    comfyPromptPrefix:
      typeof ext?.comfyPromptPrefix === 'string'
        ? ext.comfyPromptPrefix
        : 'cinematic painterly portrait, warm chiaroscuro lighting',
    updatedAt: new Date().toISOString(),
  };
}

const PNG_SIG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function writeUint32BE(val: number): Uint8Array {
  return new Uint8Array([
    (val >>> 24) & 0xff,
    (val >>> 16) & 0xff,
    (val >>> 8) & 0xff,
    val & 0xff,
  ]);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function base64ToUtf8(b64: string): string {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Extracts a SillyTavern "chara" tEXt chunk from a PNG binary buffer.
 */
export function extractCharaFromPng(pngBytes: Uint8Array): CharaCardV2Json | null {
  if (pngBytes.length < 8) return null;
  for (let i = 0; i < 8; i++) {
    if (pngBytes[i] !== PNG_SIG[i]) return null;
  }

  let offset = 8;
  const decoder = new TextDecoder('latin1');

  while (offset + 12 <= pngBytes.length) {
    const length = readUint32BE(pngBytes, offset);
    const type = decoder.decode(pngBytes.subarray(offset + 4, offset + 8));
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > pngBytes.length) break;

    if (type === 'tEXt') {
      const chunkData = pngBytes.subarray(dataStart, dataEnd);
      const nullIdx = chunkData.indexOf(0);
      if (nullIdx > 0) {
        const keyword = decoder.decode(chunkData.subarray(0, nullIdx));
        if (keyword === 'chara' || keyword === 'ccv3') {
          const b64 = decoder.decode(chunkData.subarray(nullIdx + 1));
          try {
            const jsonText = base64ToUtf8(b64);
            return JSON.parse(jsonText) as CharaCardV2Json;
          } catch {
            return null;
          }
        }
      }
    }

    offset = dataEnd + 4;
  }

  return null;
}

/**
 * Embeds a SillyTavern "chara" tEXt chunk before the PNG IEND chunk.
 */
export function embedCharaIntoPng(pngBytes: Uint8Array, card: CharacterCard): Uint8Array | null {
  if (pngBytes.length < 8) return null;
  for (let i = 0; i < 8; i++) {
    if (pngBytes[i] !== PNG_SIG[i]) return null;
  }

  const encoder = new TextEncoder();
  const payload = utf8ToBase64(JSON.stringify(exportCharacterToCardV2(card)));
  const keywordBytes = encoder.encode('chara');
  const valueBytes = encoder.encode(payload);

  const chunkData = new Uint8Array(keywordBytes.length + 1 + valueBytes.length);
  chunkData.set(keywordBytes, 0);
  chunkData[keywordBytes.length] = 0;
  chunkData.set(valueBytes, keywordBytes.length + 1);

  const typeBytes = encoder.encode('tEXt');
  const crcInput = new Uint8Array(typeBytes.length + chunkData.length);
  crcInput.set(typeBytes, 0);
  crcInput.set(chunkData, typeBytes.length);
  const crcBytes = writeUint32BE(crc32(crcInput));

  const newChunk = new Uint8Array(4 + 4 + chunkData.length + 4);
  newChunk.set(writeUint32BE(chunkData.length), 0);
  newChunk.set(typeBytes, 4);
  newChunk.set(chunkData, 8);
  newChunk.set(crcBytes, 8 + chunkData.length);

  // Locate IEND chunk and copy all non-chara chunks before it
  let offset = 8;
  const decoder = new TextDecoder('latin1');
  const keptParts: Uint8Array[] = [pngBytes.subarray(0, 8)];

  while (offset + 12 <= pngBytes.length) {
    const length = readUint32BE(pngBytes, offset);
    const type = decoder.decode(pngBytes.subarray(offset + 4, offset + 8));
    const totalLen = 12 + length;
    if (offset + totalLen > pngBytes.length) break;

    if (type === 'IEND') {
      keptParts.push(newChunk);
      keptParts.push(pngBytes.subarray(offset, offset + totalLen));
      break;
    }

    let skip = false;
    if (type === 'tEXt') {
      const raw = pngBytes.subarray(offset + 8, offset + 8 + length);
      const nullIdx = raw.indexOf(0);
      if (nullIdx > 0 && decoder.decode(raw.subarray(0, nullIdx)) === 'chara') {
        skip = true;
      }
    }
    if (!skip) {
      keptParts.push(pngBytes.subarray(offset, offset + totalLen));
    }
    offset += totalLen;
  }

  const totalSize = keptParts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of keptParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  return output;
}
