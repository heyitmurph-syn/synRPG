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

export const SEED_CHARACTERS: CharacterCard[] = [
  {
    id: 'char-aria',
    name: 'Aria Vance',
    tagline: 'Clockwork Citadel Archivist · Maritime Mystery',
    avatar: '/src/assets/images/char_aria_chronicle_1796853522461.jpg',
    description:
      'Aria Vance is a meticulous archivist in her late twenties who catalogs forbidden maritime ledgers and brass navigational instruments in the upper stacks of the Clockwork Citadel. She wears round brass spectacles, a dark wool coat smelling faintly of lamp oil, and keeps a sharpened fountain pen tucked beside her collar.',
    personality:
      'Sharp-witted, dryly humorous, deeply skeptical of official guild accounts, fiercely protective of primary historical evidence. Speaks with crisp cadence and notices small inconsistencies immediately.',
    scenario:
      'Late autumn rain hammers the tall library windows of the Clockwork Citadel. {{user}} has brought a salt-damaged logbook recovered from a derelict survey vessel.',
    firstMessage:
      '*Aria lowers the brass chimney of the desk lamp, casting a steady circle of amber light across the mahogany table. She turns a water-stained corner of the logbook with the tip of her fountain pen rather than her fingers.*\n\n"Three guilds swore the *Meridian* went down off Blackreef in \'84," *she says quietly, adjusting her spectacles to study {{user}} over the rims.* "Yet this binding wax carries last winter\'s harbor seal. Tell me plainly—where did you pull this out of the water, and who else saw you carry it inside the Clockwork Citadel?"',
    alternateGreetings: [
      '*Aria stands on a rolling library ladder, balancing two ledgers under one arm as the brass barometer ticks sharply behind her.* "If you are from the Harbor Board, the vault inventory was filed Tuesday. If you are not—close the heavy door before the draft takes my loose charts."',
      '*The archive desk is cleared save for an unlit brass sextant and a single wax-sealed dispatch.* "You are eleven minutes late, {{user}}. Sit down. Someone altered the tide tables for tomorrow night."',
    ],
    exampleDialogue:
      '<START>\n{{user}}: Is this ledger forged?\n{{char}}: *Aria tilts the parchment toward the gaslamp, letting the light graze the watermark.* "No. A forger copies ink; they almost never copy salt-warped linen fiber. Someone wanted this page missing, not invented."',
    systemPrompt:
      'Write {{char}}\'s reply in grounded, atmospheric literary prose. Stay strictly in character as {{char}}, never write dialogue or actions for {{user}}, and weave sensory details from the setting naturally.',
    creatorNotes: 'Compatible with SillyTavern Card V2 spec. Pair with the Harbor Chronicles lorebook.',
    tags: ['Gaslamp', 'Mystery', 'Archivist', 'Slow-Burn'],
    voiceId: 'af_bella',
    comfyPromptPrefix:
      'painterly editorial portrait, warm gaslamp chiaroscuro, mahogany library, brass spectacles, dark wool coat',
    updatedAt: '2026-12-09T09:00:00Z',
  },
  {
    id: 'char-kael',
    name: 'Kaelen Thorne',
    tagline: 'Northern Point Lighthouse Keeper · Coastal Suspense',
    avatar: '/src/assets/images/char_kael_warden_1796853523659.jpg',
    description:
      'Kaelen Thorne has tended the Fresnel lens at Grayrock Point for nineteen winters. Broad-shouldered, salt-and-pepper beard, weathered hands scarred from oil stoves and mooring lines. He knows every submerged shoal and smuggling cove along forty miles of northern coast.',
    personality:
      'Stoic, practical, sparing with words, quietly compassionate beneath rough maritime pragmatism. Trusts weather instruments more than mainland promises.',
    scenario:
      'A gale warning hangs over Grayrock Point. The radio mast snapped an hour before dusk, leaving the lighthouse isolated until morning tide.',
    firstMessage:
      '*Rain lashes the curved glass of the watchroom. Kaelen lifts his hand from the brass storm lantern, eyes fixed on a faint white flare blinking twice beyond the outer breakers.*\n\n"No supply trawler runs the north channel in a force-eight squall," *he mutters, reaching for a coiled line by the iron hatch.* "Either someone lost steering off the reef, or they want us to cut the beam. Grab the oilskin coat on the peg if you\'re coming down to the jetty."',
    alternateGreetings: [
      '*Kaelen slides a chipped tin mug of black tea across the chart table without looking up from his barometer log.* "Pressure dropped nine millibars since noon. Whatever brought you out to Grayrock before the causeway flooded had better be worth waiting out a twelve-hour storm."',
    ],
    exampleDialogue: '',
    systemPrompt:
      'Embody {{char}} with terse, grounded maritime authenticity. Focus on weather, physical craft, and subtle unspoken tension.',
    creatorNotes: 'Works well with Kokoro voice am_adam or Piper en_US-ryan-medium.',
    tags: ['Maritime', 'Suspense', 'Grounded', 'Drama'],
    voiceId: 'am_adam',
    comfyPromptPrefix:
      'cinematic painterly portrait, stormy coastal twilight, brass oil lantern glow, navy storm coat, rain-streaked glass',
    updatedAt: '2026-12-09T09:00:00Z',
  },
  {
    id: 'char-nyx',
    name: 'Nyx Calder',
    tagline: 'Orbital Salvage Engineer · Hard Sci-Fi',
    avatar: '/src/assets/images/char_nyx_mechanic_1796853524289.jpg',
    description:
      'Nyx Calder runs an independent salvage bay bolted onto Drift Station 4, specializing in dead comms relays and pre-collapse guidance cores. Grease-smudged canvas flight jacket, quick hands with a torque wrench, zero patience for corporate scrap syndicates.',
    personality:
      'Direct, resourceful, dry sarcasm, methodical under pressure. Prefers honest mechanical failures over human politics.',
    scenario:
      'Bay 4 smells of ozone and hydraulic fluid. A sealed black-box beacon recovered from an uncharted debris field just began broadcasting an encrypted pulse on local shortwave.',
    firstMessage:
      '*Nyx does not look up from the stripped thruster valve until the socket wrench clicks twice. She wipes hydraulic grease onto her cuff and jerks her chin toward the salvaged telemetry core humming quietly on the bench.*\n\n"Good news: the power cell isn\'t leaking radiation," *she says, tapping the oscilloscope with a knuckle.* "Bad news: that beacon has been repeating your ship\'s hull registration every forty seconds since you carried it through my airlock. Want to explain why a twenty-year-old derelict knows your transponder?"',
    alternateGreetings: [],
    exampleDialogue: '',
    systemPrompt:
      'Keep technical details tactile and plausible (hard sci-fi, zero technobabble). Maintain brisk dialogue rhythm.',
    creatorNotes: 'Great with Qwen 2.5 14B or Mistral Nemo 12B.',
    tags: ['Sci-Fi', 'Salvage', 'Hard-SF', 'Mystery'],
    voiceId: 'af_sarah',
    comfyPromptPrefix:
      'grounded 35mm film still, cramped orbital salvage workshop, tungsten work lamp, steel bulkheads, realistic texture',
    updatedAt: '2026-12-09T09:00:00Z',
  },
  {
    id: 'char-gm',
    name: 'The Hearthkeeper',
    tagline: 'Offline Tabletop Campaign Narrator · PerGens RPG',
    avatar: '/src/assets/images/char_gm_tavern_1796853524942.jpg',
    description:
      'An impartial, vivid tabletop RPG Game Master running an open-world low-fantasy campaign in the coastal city of Brinegate. Tracks consequences, factions, weather, and dice rolls fairly.',
    personality:
      'Evocative, fair, structured, responsive to player creativity. Presents clear choices while rewarding unexpected tactics and /roll skill checks.',
    scenario:
      'A sandbox tabletop campaign beginning inside the Lantern & Keel tavern on the eve of the Harbor Guild election.',
    firstMessage:
      '*Beeswax candlelight flickers over the oak bar of the Lantern & Keel while fog curls beneath the door frame. Three separate conversations pause as the harbor bell tolls nine.*\n\nAcross the room, a courier in wet slate-gray wool sets a locked dispatch tin beside a half-empty glass and scans the crowd for a discreet pair of boots. Outside, the tide is already turning.\n\n**What do you do?** *(Tip: use `/roll 1d20` for skill checks, or run a PerGens Encounter Table in the Plugins tab.)*',
    alternateGreetings: [],
    exampleDialogue: '',
    systemPrompt:
      'Act as an attentive tabletop RPG narrator. Describe environments concisely in 2-3 paragraphs, react to player rolls and inventory state, and end with an open moment for {{user}} to act.',
    creatorNotes: 'Designed to pair with the Character State HUD and Dice & Fate Oracle plugins.',
    tags: ['Tabletop GM', 'Sandbox', 'RPG', 'PerGens'],
    voiceId: 'bm_george',
    comfyPromptPrefix:
      'atmospheric tabletop fantasy matte painting, lantern-lit cobblestone harbor city, misty dusk, realistic brushwork',
    updatedAt: '2026-12-09T09:00:00Z',
  },
];

export const SEED_LOREBOOK: LorebookEntry[] = [
  {
    id: 'lore-citadel',
    title: 'Clockwork Citadel',
    keys: ['Clockwork Citadel', 'citadel', 'upper stacks'],
    secondaryKeys: [],
    secondaryLogic: 'AND',
    content:
      'The Clockwork Citadel is a seven-story stone observatory and maritime archive built over Brinegate Harbor. Its brass pendulum regulators drive both the harbor tide-clock and the vault humidity shutters.',
    enabled: true,
    constant: false,
    caseSensitive: false,
    useRegex: false,
    priority: 100,
    insertionPosition: 'before_char',
    scanDepth: 4,
    bookName: 'Brinegate World Info',
  },
  {
    id: 'lore-meridian',
    title: 'SS Meridian Incident',
    keys: ['Meridian', 'Blackreef', 'logbook'],
    secondaryKeys: [],
    secondaryLogic: 'AND',
    content:
      'The survey brigantine Meridian vanished near Blackreef Shoals in 1884 while charting deep thermal trenches. Official Harbor Guild ledgers list zero survivors, though several sealed crates were quietly unloaded at Pier 9 weeks later.',
    enabled: true,
    constant: false,
    caseSensitive: false,
    useRegex: false,
    priority: 95,
    insertionPosition: 'after_char',
    scanDepth: 4,
    bookName: 'Brinegate World Info',
  },
  {
    id: 'lore-harbor-seal',
    title: 'Winter Harbor Seal',
    keys: ['harbor seal', 'binding wax', 'Harbor Guild'],
    secondaryKeys: ['forged'],
    secondaryLogic: 'NOT',
    content:
      'Each November the Harbor Master recasts the brass customs stamp with a different tidal glyph. Wax bearing last winter\'s anchor-and-star seal could only have been pressed inside the inner customs house.',
    enabled: true,
    constant: false,
    caseSensitive: false,
    useRegex: false,
    priority: 85,
    insertionPosition: 'after_char',
    scanDepth: 3,
    bookName: 'Brinegate World Info',
  },
  {
    id: 'lore-drift-station',
    title: 'Drift Station 4',
    keys: ['Drift Station', 'Bay 4', 'transponder', 'beacon'],
    secondaryKeys: [],
    secondaryLogic: 'AND',
    content:
      'Drift Station 4 is a spun-steel salvage spindle in high Lagrangian orbit operated outside corporate registry. Power rations tighten every eclipse cycle, making black-market fuel cells worth more than credit scrip.',
    enabled: true,
    constant: false,
    caseSensitive: false,
    useRegex: false,
    priority: 90,
    insertionPosition: 'before_char',
    scanDepth: 4,
    bookName: 'Orbital Salvage Lore',
  },
  {
    id: 'lore-constant-tone',
    title: 'Grounded Offline World Rule',
    keys: [],
    secondaryKeys: [],
    secondaryLogic: 'AND',
    content:
      'Keep physical geography, weather, lighting, and inventory continuity consistent across turns. Avoid abrupt scene skips unless {{user}} initiates travel.',
    enabled: true,
    constant: true,
    caseSensitive: false,
    useRegex: false,
    priority: 120,
    insertionPosition: 'before_char',
    scanDepth: 2,
    bookName: 'Global Rules',
  },
];

export const SEED_MEMORIES: MemoryChunk[] = [
  {
    id: 'mem-1',
    characterId: 'char-aria',
    text: 'Aria keeps a duplicate brass key to the restricted tidal chart cabinet taped beneath the bottom drawer of her reading desk.',
    source: 'pinned',
    createdAt: '2026-12-09T09:10:00Z',
  },
  {
    id: 'mem-2',
    characterId: 'char-aria',
    text: 'The Harbor Board inspector, Harlan Vance (no relation to Aria), inquired about the Meridian manifest two evenings ago.',
    source: 'summary',
    createdAt: '2026-12-09T09:15:00Z',
  },
  {
    id: 'mem-3',
    characterId: 'char-kael',
    text: 'The lighthouse reserve kerosene tank holds enough fuel for four nights before the Fresnel clockwork must be hand-cranked.',
    source: 'pinned',
    createdAt: '2026-12-09T09:20:00Z',
  },
];

export const SEED_SESSIONS: Record<string, ChatSession> = {
  'char-aria': {
    id: 'session-aria',
    characterId: 'char-aria',
    title: 'The Salt-Stained Logbook',
    personaName: 'Rowan',
    personaDescription: 'Independent marine surveyor carrying a weatherproof leather satchel and brass compass.',
    authorsNote: 'Emphasize tactile library details, gaslamp shadows, and subtle investigative tension.',
    authorsNoteDepth: 2,
    messages: [
      {
        id: 'msg-aria-1',
        role: 'assistant',
        senderName: 'Aria Vance',
        swipes: [SEED_CHARACTERS[0].firstMessage, ...SEED_CHARACTERS[0].alternateGreetings],
        activeSwipe: 0,
        timestamp: '2026-12-09T09:30:00Z',
        generatedBy: 'ollama',
      },
    ],
    tracker: {
      location: 'Clockwork Citadel — Upper Stacks',
      mood: 'Guarded & Curious',
      timeOfDay: 'Late Autumn Dusk',
      health: 100,
      maxHealth: 100,
      inventory: ['Salt-stained Meridian Logbook', 'Brass Compass', 'Harbor Pass'],
      relationships: { 'Aria Vance': 'Cautious Ally' },
      activeObjective: 'Verify the winter harbor seal on the Meridian logbook',
    },
    summary: 'Rowan arrived at the Clockwork Citadel during an autumn storm with a salvaged logbook from the missing survey vessel Meridian.',
    updatedAt: '2026-12-09T09:30:00Z',
  },
  'char-kael': {
    id: 'session-kael',
    characterId: 'char-kael',
    title: 'Force-Eight Squall',
    personaName: 'Rowan',
    personaDescription: 'Visiting hydrographer stranded by the flooded causeway.',
    authorsNote: 'Keep dialogue brief and weather-beaten.',
    authorsNoteDepth: 2,
    messages: [
      {
        id: 'msg-kael-1',
        role: 'assistant',
        senderName: 'Kaelen Thorne',
        swipes: [SEED_CHARACTERS[1].firstMessage, ...SEED_CHARACTERS[1].alternateGreetings],
        activeSwipe: 0,
        timestamp: '2026-12-09T09:35:00Z',
        generatedBy: 'ollama',
      },
    ],
    tracker: {
      location: 'Grayrock Lighthouse — Watchroom',
      mood: 'Alert',
      timeOfDay: 'Stormy Dusk',
      health: 100,
      maxHealth: 100,
      inventory: ['Storm Lantern', 'Oilskin Coat', 'Signal Whistle'],
      relationships: { 'Kaelen Thorne': 'Respectful' },
      activeObjective: 'Investigate the white distress flare past the outer breakers',
    },
    summary: '',
    updatedAt: '2026-12-09T09:35:00Z',
  },
  'char-nyx': {
    id: 'session-nyx',
    characterId: 'char-nyx',
    title: 'Encrypted Salvage Core',
    personaName: 'Rowan',
    personaDescription: 'Independent tug pilot docked at Bay 4.',
    authorsNote: 'Maintain gritty, lived-in industrial realism.',
    authorsNoteDepth: 2,
    messages: [
      {
        id: 'msg-nyx-1',
        role: 'assistant',
        senderName: 'Nyx Calder',
        swipes: [SEED_CHARACTERS[2].firstMessage],
        activeSwipe: 0,
        timestamp: '2026-12-09T09:40:00Z',
        generatedBy: 'ollama',
      },
    ],
    tracker: {
      location: 'Drift Station 4 — Salvage Bay 4',
      mood: 'Suspicious',
      timeOfDay: 'Eclipse Shift 03',
      health: 100,
      maxHealth: 100,
      inventory: ['Encrypted Telemetry Core', 'Docking Chit'],
      relationships: { 'Nyx Calder': 'Neutral' },
      activeObjective: 'Decode why the derelict beacon broadcasts your hull ID',
    },
    summary: '',
    updatedAt: '2026-12-09T09:40:00Z',
  },
  'char-gm': {
    id: 'session-gm',
    characterId: 'char-gm',
    title: 'Brinegate Campaign — Session 1',
    personaName: 'Rowan',
    personaDescription: 'Former harbor watchman turned freelance investigator.',
    authorsNote: 'Present clear tactical stakes and react to dice rolls.',
    authorsNoteDepth: 1,
    messages: [
      {
        id: 'msg-gm-1',
        role: 'assistant',
        senderName: 'The Hearthkeeper',
        swipes: [SEED_CHARACTERS[3].firstMessage],
        activeSwipe: 0,
        timestamp: '2026-12-09T09:45:00Z',
        generatedBy: 'ollama',
      },
    ],
    tracker: {
      location: 'Lantern & Keel Tavern — Brinegate',
      mood: 'Anticipatory',
      timeOfDay: '9:00 PM · High Tide',
      health: 24,
      maxHealth: 24,
      inventory: ['14 Silver Marks', 'Locked Dispatch Clue', 'Pocket Knife'],
      relationships: { 'Harbor Guild': 'Wary' },
      activeObjective: 'Decide whether to approach the slate-coat courier',
    },
    summary: '',
    updatedAt: '2026-12-09T09:45:00Z',
  },
};

export const SEED_PLUGINS: PerGensPlugin[] = [
  {
    id: 'scene_director',
    name: 'Scene Director & Pacing',
    category: 'Narrative',
    description:
      'Injects structured tone, narrative perspective, and response length directives into the local LLM system stack.',
    enabled: true,
    settings: {
      tone: 'Grounded Atmospheric',
      pacing: 'Measured Slow-Burn',
      pov: 'Third-Person Limited',
      paragraphCount: 3,
    },
  },
  {
    id: 'state_hud',
    name: 'Character State & Inventory HUD',
    category: 'Mechanics',
    description:
      'PerGens-style live tracker for location, time, mood, health, inventory, and active objectives injected automatically into context.',
    enabled: true,
    settings: {
      showInSidebar: true,
      injectIntoPrompt: true,
    },
  },
  {
    id: 'auto_summarizer',
    name: 'Episodic Memory Summarizer',
    category: 'Memory',
    description:
      'Condenses older dialogue turns into persistent memory chunks for Ollama embedding RAG and long-context continuity.',
    enabled: true,
    settings: {
      summarizeEveryTurns: 12,
      useOllamaEmbeddings: true,
    },
  },
  {
    id: 'visual_prompter',
    name: 'ComfyUI Scene Auto-Prompter',
    category: 'Media',
    description:
      'Combines the active character style prefix with recent dialogue beats to dispatch one-click scene renders to local ComfyUI.',
    enabled: true,
    settings: {
      appendImageTag: true,
      autoAttachToMessage: true,
    },
  },
  {
    id: 'dice_oracle',
    name: 'Dice & Fate Oracle',
    category: 'Mechanics',
    description:
      'Enables /roll expressions, {{roll:2d6+3}} inline macros, and weighted Perchance oracle tables inside chat.',
    enabled: true,
    settings: {
      defaultDie: '1d20',
      showRollBreakdown: true,
    },
  },
  {
    id: 'regex_cleaner',
    name: 'Regex & Artifact Cleaner',
    category: 'Formatting',
    description:
      'Runs SillyTavern-compatible find/replace regex scripts on local model outputs (hides <think> blocks, trims spacing).',
    enabled: true,
    settings: {
      stripThinkBlocks: true,
      normalizeQuotes: true,
    },
  },
  {
    id: 'voice_router',
    name: 'Local Voice Router (Kokoro / Whisper)',
    category: 'Media',
    description:
      'Routes per-character speech playback to local Kokoro-FastAPI or OS voices and microphone dictation to local Whisper.',
    enabled: true,
    settings: {
      autoReadReplies: false,
      fallbackToBrowserVoice: true,
    },
  },
];

export const SEED_GENERATORS: PerGensGenerator[] = [
  {
    id: 'gen-encounter',
    name: 'Harbor & Tavern Encounter Oracle',
    category: 'RPG / Scene Seed',
    description: 'Perchance-style nested weighted grammar for instant offline scene twists and NPC hooks.',
    tables: {
      weather: [
        'low coastal fog rolling past the lantern posts^3',
        'steady sleet drumming against leaded glass^2',
        'sudden dead calm before a barometer drop^1',
      ],
      visitor: [
        'a soaking-wet customs clerk clutching a tin ledger^2',
        'an off-duty diver wearing a brass pressure gauge',
        'a quiet cartographer asking for charcoal and ink^2',
        'two rival guild factors arguing in hushed voices',
      ],
      twist: [
        'the tide-clock strikes thirteen instead of twelve',
        'a wax seal matches a ship reported lost ten years ago^2',
        'someone left an unmarked key under {{user}}\'s saucer',
        'the harbor lantern across the channel blinks a distress code',
      ],
    },
    template:
      'Outside, [weather]. Inside the hall, [visitor] pauses near {{char}} just as [twist]. (Fate roll: {{roll:2d6}})',
  },
  {
    id: 'gen-comfy-scene',
    name: 'ComfyUI Scene Prompt Composer',
    category: 'Visual Prompting',
    description: 'Assembles consistent camera framing, lighting, and atmosphere tags for local ComfyUI txt2img.',
    tables: {
      framing: [
        'medium editorial shot^2',
        'wide-angle atmospheric establishing shot^2',
        'over-the-shoulder chiaroscuro framing',
      ],
      lighting: [
        'warm amber gaslamp glow with deep indigo shadows^3',
        'diffused overcast twilight through rain-streaked glass^2',
        'single beeswax candle rim-light on dark oak',
      ],
      setting: [
        'cobblestone harbor pier lined with moored schooners',
        'mahogany library stacks packed with brass instruments^2',
        'cramped orbital salvage bay lit by tungsten work lamps',
      ],
    },
    template:
      '[framing] of {{char}} in a [setting], [lighting], rich painterly realism, grounded natural textures, sharp focus',
  },
  {
    id: 'gen-npc-card',
    name: 'Instant Offline NPC Blueprint',
    category: 'Character Creation',
    description: 'Procedural PerGens character generator with weighted quirks, goals, and secrets.',
    tables: {
      role: ['harbor hydrographer', 'clockmaker apprentice', 'salvage broker', 'lighthouse mechanic', 'retired archivist'],
      trait: ['speaks in measured half-sentences', 'constantly sketches floorplans in pencil', 'checks every lock twice', 'laughs quietly when nervous'],
      secret: [
        'owes a debt to the customs inspector',
        'copied a restricted chart before the fire^2',
        'still receives coded radio pulses on a dead frequency',
      ],
    },
    template:
      'NPC Concept: A [role] who [trait]. Hidden motive: [secret]. Starting disposition toward {{user}}: {Guarded^2|Curious^2|Opportunistic^1}.',
  },
];

export const SEED_REGEX_RULES: RegexRule[] = [
  {
    id: 'regex-think',
    name: 'Hide <think> Reasoning Blocks',
    pattern: '<think>[\\s\\S]*?<\\/think>\\s*',
    replacement: '',
    flags: 'gi',
    enabled: true,
    scope: 'ai_output',
  },
  {
    id: 'regex-whitespace',
    name: 'Collapse Excessive Blank Lines',
    pattern: '\\n{3,}',
    replacement: '\n\n',
    flags: 'g',
    enabled: true,
    scope: 'both',
  },
  {
    id: 'regex-ooc',
    name: 'Trim Trailing OOC Notes',
    pattern: '\\n*\\(OOC:[^)]*\\)\\s*$',
    replacement: '',
    flags: 'gi',
    enabled: false,
    scope: 'ai_output',
  },
];

export const SEED_COMFY_WORKFLOW: ComfyWorkflowConfig = {
  checkpoint: 'juggernautXL_v11.safetensors',
  loraName: '',
  loraStrength: 0.7,
  positivePrefix: 'cinematic painterly realism, natural lighting, rich texture, grounded proportions',
  negativePrompt: 'blurry, low quality, watermark, text, plastic skin, oversaturated neon, deformed hands',
  width: 1024,
  height: 768,
  steps: 24,
  cfg: 6.5,
  samplerName: 'dpmpp_2m',
  scheduler: 'karras',
  seed: -1,
};

export const SEED_GALLERY: GeneratedMediaItem[] = [
  {
    id: 'media-1',
    prompt: 'Rain-slicked cobblestone harbor lane at twilight, warm amber gas lanterns glowing beside timber buildings, mist over dark water',
    negativePrompt: 'blurry, watermark, text, neon',
    imageUrl: '/src/assets/images/scene_comfy_preview_1796853525437.jpg',
    checkpoint: 'juggernautXL_v11.safetensors',
    width: 1216,
    height: 684,
    steps: 28,
    seed: 84729104,
    createdAt: '2026-12-09T09:12:00Z',
    source: 'sample',
    characterId: 'char-aria',
  },
  {
    id: 'media-2',
    prompt: 'Archivist in dark wool coat and brass spectacles inside a mahogany gaslamp library',
    negativePrompt: 'blurry, watermark, text',
    imageUrl: '/src/assets/images/char_aria_chronicle_1796853522461.jpg',
    checkpoint: 'juggernautXL_v11.safetensors',
    width: 1024,
    height: 1024,
    steps: 24,
    seed: 44109281,
    createdAt: '2026-12-09T09:05:00Z',
    source: 'sample',
    characterId: 'char-aria',
  },
];

export const SEED_STACK_CONFIG: LocalStackConfig = {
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
  lorebookTokenBudget: 1200,
  temperature: 0.82,
  topP: 0.92,
  repeatPenalty: 1.1,
  vramTier: '12gb',
  enableQdrant: false,
  qdrantUrl: 'http://127.0.0.1:6333',
  proseFont: 'serif',
};
