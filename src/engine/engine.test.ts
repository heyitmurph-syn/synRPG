import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSeededRng,
  evaluatePerGensTemplate,
  parseTableDefinition,
  pickWeightedOption,
  rollDice,
  serializeTableDefinition,
} from './pergens';
import { cosineSimilarity, retrieveMemories, scanLorebook } from './lorebook';
import { applyRegexRules, assemblePrompt, parseSlashCommand } from './promptBuilder';
import {
  embedCharaIntoPng,
  exportCharacterToCardV2,
  extractCharaFromPng,
  importCharacterFromCardV2,
} from './cardV2';
import { buildComfyWorkflowJson, generateOfflineBundle } from './packager';
import type {
  CharacterCard,
  ChatSession,
  ComfyWorkflowConfig,
  LocalStackConfig,
  LorebookEntry,
  MemoryChunk,
  PerGensPlugin,
  RegexRule,
} from '../types';

test('PerGens grammar expands nested choices, weighted options, macros, tables, and dice deterministically', () => {
  const rng = createSeededRng(42);
  const tables = parseTableDefinition(`
mood
  measured^3
  startled^1
artifact
  brass sextant
  wax-sealed ledger
`);

  assert.deepEqual(tables.artifact, ['brass sextant', 'wax-sealed ledger']);
  assert.ok(serializeTableDefinition(tables).includes('brass sextant'));

  const out = evaluatePerGensTemplate(
    '{{char}} hands {{user}} a [artifact] with a {calm|sharp} glance and rolls {{roll:2d6+3}}.',
    {
      charName: 'Aria Vance',
      userName: 'Rowan',
      tables,
      rng,
    }
  );

  assert.ok(out.startsWith('Aria Vance hands Rowan a '));
  assert.ok(out.includes('(2d6+3:'));
  assert.ok(!out.includes('{{'));
  assert.ok(!out.includes('[artifact]'));
  assert.ok(!out.includes('{calm|sharp}'));

  // Weighted picker sanity
  const fixedZero = () => 0.01;
  assert.equal(pickWeightedOption(['first^5', 'second^1'], fixedZero), 'first');

  const roll = rollDice('3d6+2', createSeededRng(7));
  assert.ok(roll !== null);
  assert.equal(roll.rolls.length, 3);
  assert.equal(roll.total, roll.rolls.reduce((a, b) => a + b, 0) + 2);
});

test('Lorebook scanner honors constant entries, secondary AND/NOT logic, priority, and token budget', () => {
  const entries: LorebookEntry[] = [
    {
      id: 'lore-1',
      title: 'Clockwork Citadel',
      keys: ['Clockwork Citadel', 'citadel'],
      secondaryKeys: [],
      secondaryLogic: 'AND',
      content: 'The Clockwork Citadel rises above the harbor fog with brass pendulum towers.',
      enabled: true,
      constant: false,
      caseSensitive: false,
      useRegex: false,
      priority: 100,
      insertionPosition: 'before_char',
      scanDepth: 3,
      bookName: 'Harbor Chronicles',
    },
    {
      id: 'lore-2',
      title: 'Tide Lock Key',
      keys: ['harbor'],
      secondaryKeys: ['key'],
      secondaryLogic: 'AND',
      content: 'Only the iron tide-lock key opens the submerged archive gate.',
      enabled: true,
      constant: false,
      caseSensitive: false,
      useRegex: false,
      priority: 90,
      insertionPosition: 'after_char',
      scanDepth: 2,
      bookName: 'Harbor Chronicles',
    },
    {
      id: 'lore-3',
      title: 'World Calendar',
      keys: [],
      secondaryKeys: [],
      secondaryLogic: 'AND',
      content: 'Constant setting rule: winter storms close the northern sea lanes.',
      enabled: true,
      constant: true,
      caseSensitive: false,
      useRegex: false,
      priority: 120,
      insertionPosition: 'before_char',
      scanDepth: 2,
      bookName: 'Harbor Chronicles',
    },
  ];

  const messages = [
    {
      id: 'm1',
      role: 'user' as const,
      senderName: 'Rowan',
      swipes: ['Have you checked the Clockwork Citadel harbor archives for the brass key?'],
      activeSwipe: 0,
      timestamp: '2026-12-09T10:00:00Z',
    },
  ];

  const fullScan = scanLorebook(entries, messages, 500);
  assert.equal(fullScan.triggered.length, 3);
  assert.equal(fullScan.beforeChar.length, 2);
  assert.equal(fullScan.afterChar.length, 1);

  // Tight token budget drops lowest-priority entry
  const tightScan = scanLorebook(entries, messages, 35);
  assert.ok(tightScan.triggered.length < 3);
  assert.ok(tightScan.skippedByBudget.length >= 1);
});

test('Local RAG supports vector cosine similarity and offline lexical fallback', () => {
  assert.equal(Math.round(cosineSimilarity([1, 0], [1, 0]) * 100), 100);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);

  const chunks: MemoryChunk[] = [
    {
      id: 'mem-1',
      characterId: 'char-1',
      text: 'Aria hid the brass astrolabe inside the third mahogany desk drawer.',
      source: 'pinned',
      createdAt: '2026-12-09T10:00:00Z',
      embedding: [0.9, 0.1, 0.0],
    },
    {
      id: 'mem-2',
      characterId: 'char-1',
      text: 'The lighthouse foghorn broke during the November gale.',
      source: 'summary',
      createdAt: '2026-12-09T10:00:00Z',
      embedding: [0.0, 0.1, 0.9],
    },
  ];

  const vectorHits = retrieveMemories('astrolabe', chunks, 2, [0.95, 0.05, 0.0]);
  assert.equal(vectorHits[0].chunk.id, 'mem-1');
  assert.equal(vectorHits[0].method, 'vector');

  const lexicalHits = retrieveMemories('Where did Aria hide the brass astrolabe?', chunks, 2);
  assert.equal(lexicalHits[0].chunk.id, 'mem-1');
  assert.equal(lexicalHits[0].method, 'lexical');
});

test('Prompt assembler injects Author Note at configured depth and Regex cleaner strips think tags', () => {
  const rules: RegexRule[] = [
    {
      id: 'r1',
      name: 'Strip Think Blocks',
      pattern: '<think>[\\s\\S]*?<\\/think>\\s*',
      replacement: '',
      flags: 'gi',
      enabled: true,
      scope: 'ai_output',
    },
    {
      id: 'r2',
      name: 'Invalid Regex Ignored Safely',
      pattern: '[unclosed',
      replacement: '',
      flags: 'g',
      enabled: true,
      scope: 'ai_output',
    },
  ];

  const cleaned = applyRegexRules('<think>internal reasoning</think>Aria sets down the lamp.', rules, 'ai_output');
  assert.equal(cleaned, 'Aria sets down the lamp.');

  const char: CharacterCard = {
    id: 'c1',
    name: 'Aria',
    tagline: 'Archivist',
    avatar: '',
    description: 'Sharp-eyed archivist.',
    personality: 'Observant',
    scenario: 'Harbor Library',
    firstMessage: 'Welcome.',
    alternateGreetings: [],
    exampleDialogue: '',
    systemPrompt: 'Stay grounded as {{char}}.',
    creatorNotes: '',
    tags: [],
    voiceId: 'af_bella',
    comfyPromptPrefix: 'oil painting',
    updatedAt: '2026-12-09T00:00:00Z',
  };

  const session: ChatSession = {
    id: 's1',
    characterId: 'c1',
    title: 'Archive',
    personaName: 'Rowan',
    personaDescription: 'Cartographer',
    authorsNote: 'Keep tension subtle.',
    authorsNoteDepth: 1,
    messages: [
      { id: 'm1', role: 'assistant', senderName: 'Aria', swipes: ['First beat.'], activeSwipe: 0, timestamp: '' },
      { id: 'm2', role: 'user', senderName: 'Rowan', swipes: ['Second beat.'], activeSwipe: 0, timestamp: '' },
    ],
    tracker: {
      location: 'Library',
      mood: 'Focused',
      timeOfDay: 'Dusk',
      health: 100,
      maxHealth: 100,
      inventory: ['Lantern'],
      relationships: {},
      activeObjective: 'Decode chart',
    },
    summary: '',
    updatedAt: '2026-12-09T00:00:00Z',
  };

  const plugins: PerGensPlugin[] = [
    {
      id: 'state_hud',
      name: 'State HUD',
      category: 'Mechanics',
      description: '',
      enabled: true,
      settings: {},
    },
  ];

  const config: LocalStackConfig = {
    ollamaUrl: 'http://127.0.0.1:11434',
    ollamaModel: 'mistral-nemo:12b',
    embeddingModel: 'nomic-embed-text',
    visionModel: 'qwen2.5vl:7b',
    comfyUrl: 'http://127.0.0.1:8188',
    ttsProvider: 'kokoro',
    ttsUrl: 'http://127.0.0.1:8880',
    ttsVoice: 'af_bella',
    sttUrl: 'http://127.0.0.1:8080',
    contextWindow: 8192,
    maxResponseTokens: 512,
    lorebookTokenBudget: 1024,
    temperature: 0.8,
    topP: 0.92,
    repeatPenalty: 1.1,
    vramTier: '12gb',
    enableQdrant: false,
    qdrantUrl: 'http://127.0.0.1:6333',
    proseFont: 'serif',
  };

  const assembled = assemblePrompt({
    character: char,
    session,
    lorebook: [],
    memories: [],
    plugins,
    config,
  });

  // Order: [System, m1, Author's Note (depth 1 from end), m2]
  assert.equal(assembled.messages.length, 4);
  assert.equal(assembled.messages[2].label, "Author's Note");
  assert.ok(assembled.messages[0].content.includes('[Character State]'));

  const cmd = parseSlashCommand('/roll 2d6+1', createSeededRng(10));
  assert.equal(cmd.type, 'roll');
});

test('Tavern Card V2 JSON + PNG tEXt chunk round-trip preserves metadata', () => {
  const card: CharacterCard = {
    id: 'c1',
    name: 'Kaelen Thorne',
    tagline: 'Keeper',
    avatar: '',
    description: 'Lighthouse keeper',
    personality: 'Stoic',
    scenario: 'Stormy coast',
    firstMessage: 'Mind the steps.',
    alternateGreetings: ['Fog is rolling in.'],
    exampleDialogue: '',
    systemPrompt: '',
    creatorNotes: 'V2 test',
    tags: ['maritime'],
    voiceId: 'am_adam',
    comfyPromptPrefix: 'coastal painterly',
    updatedAt: '2026-12-09T00:00:00Z',
  };

  const exported = exportCharacterToCardV2(card);
  assert.equal(exported.spec, 'chara_card_v2');
  const reimported = importCharacterFromCardV2(exported);
  assert.ok(reimported !== null);
  assert.equal(reimported.name, 'Kaelen Thorne');
  assert.deepEqual(reimported.alternateGreetings, ['Fog is rolling in.']);

  // Minimal valid 1x1 PNG (signature + IHDR + IEND)
  const minimalPng = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10,
    0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0, 144, 119, 83, 222,
    0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
  ]);
  const embedded = embedCharaIntoPng(minimalPng, card);
  assert.ok(embedded !== null);
  const extracted = extractCharaFromPng(embedded);
  assert.ok(extracted !== null);
  assert.equal(extracted.data.name, 'Kaelen Thorne');
});

test('ComfyUI workflow builder and offline packager reflect configured ports and LoRA', () => {
  const wf: ComfyWorkflowConfig = {
    checkpoint: 'juggernautXL_v11.safetensors',
    loraName: 'gaslamp_painterly_v2.safetensors',
    loraStrength: 0.75,
    positivePrefix: 'painterly editorial',
    negativePrompt: 'blurry, text',
    width: 1024,
    height: 768,
    steps: 24,
    cfg: 6.5,
    samplerName: 'dpmpp_2m',
    scheduler: 'karras',
    seed: 12345,
  };
  const graph = buildComfyWorkflowJson(wf, 'harbor pier at dusk');
  assert.ok('10' in graph); // LoRA loader node added

  const bundle = generateOfflineBundle({
    ollamaUrl: 'http://127.0.0.1:11435',
    ollamaModel: 'gemma3:12b',
    embeddingModel: 'bge-m3',
    visionModel: 'qwen2.5vl:7b',
    comfyUrl: 'http://127.0.0.1:8189',
    ttsProvider: 'kokoro',
    ttsUrl: 'http://127.0.0.1:8880',
    ttsVoice: 'af_bella',
    sttUrl: 'http://127.0.0.1:8080',
    contextWindow: 16384,
    maxResponseTokens: 600,
    lorebookTokenBudget: 1500,
    temperature: 0.8,
    topP: 0.92,
    repeatPenalty: 1.1,
    vramTier: '16gb',
    enableQdrant: true,
    qdrantUrl: 'http://127.0.0.1:6333',
    proseFont: 'serif',
  });

  assert.ok(bundle.dockerCompose.includes('11435:11434'));
  assert.ok(bundle.dockerCompose.includes('qdrant-rag'));
  assert.ok(bundle.startSh.includes('--port 8189'));
  assert.ok(bundle.pullModelsSh.includes('ollama pull gemma3:12b'));
});
