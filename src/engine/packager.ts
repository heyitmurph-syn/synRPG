import type { ComfyWorkflowConfig, LocalStackConfig, VramTier } from '../types';

export interface HardwareStackRecommendation {
  tier: VramTier;
  label: string;
  vramSummary: string;
  primaryLlm: { model: string; ollamaTag: string; quant: string; notes: string };
  visionModel: { model: string; ollamaTag: string; notes: string };
  embeddingModel: { model: string; ollamaTag: string; notes: string };
  comfyCheckpoint: { model: string; format: string; notes: string };
  ttsEngine: { model: string; engine: string; vram: string; notes: string };
  sttEngine: { model: string; engine: string; vram: string; notes: string };
  vectorDb: { engine: string; notes: string };
}

export const HARDWARE_RECOMMENDATIONS: Record<VramTier, HardwareStackRecommendation> = {
  '8gb': {
    tier: '8gb',
    label: '8 GB VRAM',
    vramSummary: 'RTX 3060 Ti / 4060 / 16 GB unified Apple Silicon',
    primaryLlm: {
      model: 'Llama 3.1 8B (Stheno v3.2) or Mistral Nemo 12B Q4_K_M',
      ollamaTag: 'hf.co/bartowski/L3-8B-Stheno-v3.2-GGUF:Q4_K_M',
      quant: 'Q4_K_M (~4.9 GB)',
      notes: 'Fast 8K-16K context roleplay leaving room for ComfyUI unload/swap.',
    },
    visionModel: {
      model: 'Qwen 2.5 VL 3B (Q4 ~2.5 GB)',
      ollamaTag: 'qwen2.5vl:3b',
      notes: 'Lightweight local image perception for describing uploaded scenes.',
    },
    embeddingModel: {
      model: 'nomic-embed-text',
      ollamaTag: 'nomic-embed-text',
      notes: '274 MB footprint; runs on CPU or GPU for local Lorebook & memory RAG.',
    },
    comfyCheckpoint: {
      model: 'SDXL Lightning / Juggernaut XL (fp8) or Pony/Illustrious XL',
      format: 'safetensors fp8 / 4-step Lightning',
      notes: 'Launch ComfyUI with --lowvram so Ollama and ComfyUI never OOM.',
    },
    ttsEngine: {
      model: 'Kokoro-82M (ONNX CPU)',
      engine: 'Kokoro-FastAPI (CPU mode)',
      vram: '0 GB VRAM (~450 MB RAM)',
      notes: 'Sub-second neural speech on CPU; zero GPU contention with Ollama.',
    },
    sttEngine: {
      model: 'Whisper base.en / small.en',
      engine: 'whisper.cpp server (CPU)',
      vram: '0 GB VRAM (~350 MB RAM)',
      notes: 'Fast offline push-to-talk dictation without touching GPU VRAM.',
    },
    vectorDb: {
      engine: 'Built-in IndexedDB Vector Store',
      notes: 'Zero extra RAM overhead; handles 10,000+ chat memories locally.',
    },
  },
  '12gb': {
    tier: '12gb',
    label: '12 GB VRAM',
    vramSummary: 'RTX 3060 12GB / RTX 4070 / RX 6700 XT',
    primaryLlm: {
      model: 'Mistral Nemo 12B (Rocinante / Wayfarer) or Gemma 3 12B',
      ollamaTag: 'mistral-nemo:12b',
      quant: 'Q4_K_M (~7.1 GB)',
      notes: 'Sweet spot for prose quality, character consistency, and 16K context.',
    },
    visionModel: {
      model: 'Qwen 2.5 VL 7B',
      ollamaTag: 'qwen2.5vl:7b',
      notes: 'Reads maps, character sheets, and ComfyUI outputs accurately.',
    },
    embeddingModel: {
      model: 'mxbai-embed-large',
      ollamaTag: 'mxbai-embed-large',
      notes: '670 MB; high semantic recall for long-running campaigns and lorebooks.',
    },
    comfyCheckpoint: {
      model: 'Flux.1 Schnell GGUF Q4_K_S or Juggernaut XL v11 + IP-Adapter',
      format: 'GGUF Q4 / SDXL fp16',
      notes: 'Use IP-Adapter FaceID in ComfyUI for consistent character portraits.',
    },
    ttsEngine: {
      model: 'Kokoro-82M + Piper fallback',
      engine: 'Kokoro-FastAPI (CPU/GPU)',
      vram: '0–0.4 GB VRAM',
      notes: '50+ natural voices; assign distinct voice IDs per character card.',
    },
    sttEngine: {
      model: 'Faster-Whisper distil-medium.en',
      engine: 'faster-whisper-server (CPU int8)',
      vram: '0 GB VRAM (~600 MB RAM)',
      notes: 'Accurate offline voice roleplay with VAD silence detection.',
    },
    vectorDb: {
      engine: 'Built-in IndexedDB or Local Qdrant',
      notes: 'Optional Qdrant container for cross-character semantic memory search.',
    },
  },
  '16gb': {
    tier: '16gb',
    label: '16 GB VRAM',
    vramSummary: 'RTX 4060 Ti 16GB / RTX 4080 / 32 GB Apple Silicon',
    primaryLlm: {
      model: 'Cydonia 22B Q4_K_M or Gemma 3 12B Q8_0 / Qwen 2.5 14B',
      ollamaTag: 'gemma3:12b',
      quant: 'Q6_K / Q8_0 (~10–13 GB)',
      notes: 'Rich nuance, strong instruction following for PerGens JSON state tags.',
    },
    visionModel: {
      model: 'Qwen 2.5 VL 7B',
      ollamaTag: 'qwen2.5vl:7b',
      notes: 'Handles multi-character portraits and detailed environment recognition.',
    },
    embeddingModel: {
      model: 'bge-m3',
      ollamaTag: 'bge-m3',
      notes: '1.2 GB multilingual dense+sparse retrieval for massive world lorebooks.',
    },
    comfyCheckpoint: {
      model: 'Flux.1 Dev GGUF Q6_K or Illustrious XL + ControlNet',
      format: 'GGUF Q6_K + T5-XXL fp8',
      notes: 'Set OLLAMA_KEEP_ALIVE=2m so VRAM cleanly hands off to ComfyUI.',
    },
    ttsEngine: {
      model: 'Kokoro-82M or AllTalk v2 (XTTS-v2)',
      engine: 'Kokoro-FastAPI or AllTalk TTS',
      vram: '0.5–1.8 GB VRAM',
      notes: 'Supports custom voice cloning per character using 6-second WAV samples.',
    },
    sttEngine: {
      model: 'Faster-Whisper distil-large-v3',
      engine: 'faster-whisper-server',
      vram: '0–1.5 GB (CPU int8 or GPU)',
      notes: 'Near-human offline transcription with whisper-large-v3 accuracy.',
    },
    vectorDb: {
      engine: 'Local Qdrant (Docker) + IndexedDB sync',
      notes: 'Instant hybrid search across 100k+ episodic memory chunks.',
    },
  },
  '24gb': {
    tier: '24gb',
    label: '24 GB+ VRAM',
    vramSummary: 'RTX 3090 / RTX 4090 / 64 GB+ Apple Silicon',
    primaryLlm: {
      model: 'Gemma 3 27B Q4_K_M or Mistral Small 24B Q6_K / Magnum v4 22B',
      ollamaTag: 'gemma3:27b',
      quant: 'Q4_K_M–Q6_K (~16–19 GB)',
      notes: 'Long 32K context, deep literary prose, multi-character group chats.',
    },
    visionModel: {
      model: 'Qwen 2.5 VL 7B or Gemma 3 27B native vision',
      ollamaTag: 'qwen2.5vl:7b',
      notes: 'Native multimodal comprehension alongside long-form storytelling.',
    },
    embeddingModel: {
      model: 'bge-m3',
      ollamaTag: 'bge-m3',
      notes: 'Always-resident embedding model with sub-20ms semantic recall.',
    },
    comfyCheckpoint: {
      model: 'Flux.1 Dev fp8 / Q8_0 + Character LoRAs + IP-Adapter',
      format: 'fp8 / GGUF Q8_0',
      notes: 'Studio-grade scene illustrations and live expression sprites.',
    },
    ttsEngine: {
      model: 'AllTalk v2 (XTTS-v2 / F5-TTS) + Kokoro-82M',
      engine: 'AllTalk TTS / Kokoro-FastAPI',
      vram: '1.5–2.5 GB VRAM',
      notes: 'Zero-shot voice cloning with emotional prosody for multi-cast roleplay.',
    },
    sttEngine: {
      model: 'Faster-Whisper large-v3-turbo',
      engine: 'faster-whisper-server (GPU fp16)',
      vram: '1.6 GB VRAM',
      notes: 'Real-time streaming offline dictation with minimal latency.',
    },
    vectorDb: {
      engine: 'Local Qdrant (Docker) + Ollama bge-m3',
      notes: 'Full SillyTavern Extras replacement running 100% air-gapped.',
    },
  },
};

function extractPort(url: string, fallback: number): number {
  try {
    const parsed = new URL(url);
    return parsed.port ? parseInt(parsed.port, 10) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Generates an API-format ComfyUI txt2img workflow JSON ready for POST /prompt.
 */
export function buildComfyWorkflowJson(
  workflow: ComfyWorkflowConfig,
  positivePrompt: string,
  overrideSeed?: number
): Record<string, unknown> {
  const seed = overrideSeed ?? (workflow.seed > 0 ? workflow.seed : Math.floor(Math.random() * 1_000_000_000));
  const fullPositive = [workflow.positivePrefix.trim(), positivePrompt.trim()]
    .filter(Boolean)
    .join(', ');

  const useLora = Boolean(workflow.loraName.trim()) && workflow.loraStrength > 0;
  const modelSource: [string, number] = useLora ? ['10', 0] : ['4', 0];
  const clipSource: [string, number] = useLora ? ['10', 1] : ['4', 1];

  const graph: Record<string, unknown> = {
    '3': {
      class_type: 'KSampler',
      inputs: {
        seed,
        steps: workflow.steps,
        cfg: workflow.cfg,
        sampler_name: workflow.samplerName,
        scheduler: workflow.scheduler,
        denoise: 1,
        model: modelSource,
        positive: ['6', 0],
        negative: ['7', 0],
        latent_image: ['5', 0],
      },
    },
    '4': {
      class_type: 'CheckpointLoaderSimple',
      inputs: {
        ckpt_name: workflow.checkpoint,
      },
    },
    '5': {
      class_type: 'EmptyLatentImage',
      inputs: {
        width: workflow.width,
        height: workflow.height,
        batch_size: 1,
      },
    },
    '6': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: fullPositive,
        clip: clipSource,
      },
    },
    '7': {
      class_type: 'CLIPTextEncode',
      inputs: {
        text: workflow.negativePrompt,
        clip: clipSource,
      },
    },
    '8': {
      class_type: 'VAEDecode',
      inputs: {
        samples: ['3', 0],
        vae: ['4', 2],
      },
    },
    '9': {
      class_type: 'SaveImage',
      inputs: {
        filename_prefix: 'HearthLocal',
        images: ['8', 0],
      },
    },
  };

  if (useLora) {
    graph['10'] = {
      class_type: 'LoraLoader',
      inputs: {
        lora_name: workflow.loraName,
        strength_model: workflow.loraStrength,
        strength_clip: workflow.loraStrength,
        model: ['4', 0],
        clip: ['4', 1],
      },
    };
  }

  return graph;
}

export interface OfflineBundleFiles {
  dockerCompose: string;
  startSh: string;
  startBat: string;
  pullModelsSh: string;
}

/**
 * Generates customized, copy-ready / downloadable all-in-one local startup scripts
 * that wire Ollama, ComfyUI, Kokoro-FastAPI TTS, Faster-Whisper STT, and Qdrant offline.
 */
export function generateOfflineBundle(config: LocalStackConfig): OfflineBundleFiles {
  const rec = HARDWARE_RECOMMENDATIONS[config.vramTier];
  const ollamaPort = extractPort(config.ollamaUrl, 11434);
  const comfyPort = extractPort(config.comfyUrl, 8188);
  const ttsPort = extractPort(config.ttsUrl, 8880);
  const sttPort = extractPort(config.sttUrl, 8080);
  const qdrantPort = extractPort(config.qdrantUrl, 6333);

  const dockerCompose = `# HearthLocal All-in-One Offline Stack (${rec.label})
# Run once online to pull images, then disconnect internet permanently.
# Start with: docker compose -f docker-compose.offline.yml up -d

services:
  ollama:
    image: ollama/ollama:latest
    container_name: hearth-ollama
    ports:
      - "127.0.0.1:${ollamaPort}:11434"
    environment:
      - OLLAMA_ORIGINS=*
      - OLLAMA_KEEP_ALIVE=3m
      - OLLAMA_FLASH_ATTENTION=1
      - OLLAMA_KV_CACHE_TYPE=q8_0
    volumes:
      - ollama_data:/root/.ollama
    restart: unless-stopped

  kokoro-tts:
    image: ghcr.io/remsky/kokoro-fastapi-cpu:latest
    container_name: hearth-kokoro-tts
    ports:
      - "127.0.0.1:${ttsPort}:8880"
    environment:
      - CORS_ORIGINS=*
    restart: unless-stopped

  whisper-stt:
    image: fedirz/faster-whisper-server:latest-cpu
    container_name: hearth-whisper-stt
    ports:
      - "127.0.0.1:${sttPort}:8000"
    environment:
      - WHISPER__MODEL=Systran/faster-distil-whisper-small.en
      - ALLOW_ORIGINS=["*"]
    volumes:
      - whisper_cache:/root/.cache/huggingface
    restart: unless-stopped
${
  config.enableQdrant
    ? `
  qdrant-rag:
    image: qdrant/qdrant:latest
    container_name: hearth-qdrant
    ports:
      - "127.0.0.1:${qdrantPort}:6333"
    volumes:
      - qdrant_data:/qdrant/storage
    restart: unless-stopped
`
    : ''
}
volumes:
  ollama_data:
  whisper_cache:${config.enableQdrant ? '\n  qdrant_data:' : ''}
`;

  const startSh = `#!/usr/bin/env bash
# HearthLocal Offline Launcher (macOS / Linux)
# Starts your existing local Ollama + ComfyUI + Voice services with CORS enabled for 127.0.0.1

set -e

export OLLAMA_HOST="127.0.0.1:${ollamaPort}"
export OLLAMA_ORIGINS="*"
export OLLAMA_KEEP_ALIVE="3m"
export OLLAMA_FLASH_ATTENTION="1"

echo "1/4 Starting Ollama on http://127.0.0.1:${ollamaPort} (CORS enabled)..."
if ! curl -sf "http://127.0.0.1:${ollamaPort}/api/tags" >/dev/null 2>&1; then
  ollama serve >/tmp/hearth-ollama.log 2>&1 &
  sleep 2
fi

echo "2/4 Starting ComfyUI on http://127.0.0.1:${comfyPort} (CORS enabled)..."
# Update COMFY_DIR to your local ComfyUI installation folder:
COMFY_DIR="\${COMFY_DIR:-\$HOME/ComfyUI}"
if [ -d "\$COMFY_DIR" ]; then
  (cd "\$COMFY_DIR" && python3 main.py --listen 127.0.0.1 --port ${comfyPort} --enable-cors-header "*" ${
    config.vramTier === '8gb' ? '--lowvram' : '--normalvram'
  } >/tmp/hearth-comfyui.log 2>&1 &)
else
  echo "  -> Set COMFY_DIR=/path/to/ComfyUI to auto-start ComfyUI."
fi

echo "3/4 Checking Local TTS (Kokoro-FastAPI) on port ${ttsPort} & Whisper STT on port ${sttPort}..."
echo "  -> If using Docker for voice services: docker compose -f docker-compose.offline.yml up -d kokoro-tts whisper-stt"

echo "4/4 Serving HearthLocal Studio offline on http://127.0.0.1:3000"
npx vite preview --host 127.0.0.1 --port 3000
`;

  const startBat = `@echo off
REM HearthLocal Offline Launcher (Windows)
REM Enables CORS on Ollama + ComfyUI so your browser connects directly with zero internet.

set OLLAMA_HOST=127.0.0.1:${ollamaPort}
set OLLAMA_ORIGINS=*
set OLLAMA_KEEP_ALIVE=3m
set OLLAMA_FLASH_ATTENTION=1

echo [1/3] Starting Ollama on http://127.0.0.1:${ollamaPort} ...
start "HearthLocal Ollama" cmd /k "ollama serve"

echo [2/3] Starting ComfyUI on http://127.0.0.1:${comfyPort} ...
REM Edit COMFY_DIR below to match your local ComfyUI folder
set COMFY_DIR=%USERPROFILE%\\ComfyUI
if exist "%COMFY_DIR%\\main.py" (
  start "HearthLocal ComfyUI" cmd /k "cd /d %COMFY_DIR% && python main.py --listen 127.0.0.1 --port ${comfyPort} --enable-cors-header * ${
    config.vramTier === '8gb' ? '--lowvram' : '--normalvram'
  }"
) else (
  echo Set COMFY_DIR in this script to auto-launch ComfyUI.
)

echo [3/3] Opening HearthLocal Studio on http://127.0.0.1:3000 ...
start "HearthLocal Studio" cmd /k "npx vite preview --host 127.0.0.1 --port 3000"
`;

  const pullModelsSh = `#!/usr/bin/env bash
# Run ONCE while online to cache all local models for ${rec.label} offline use.
# After this completes, unplug Ethernet / turn off Wi-Fi — everything stays 100% local.

set -e

echo "Pulling primary roleplay LLM (${rec.primaryLlm.model})..."
ollama pull ${config.ollamaModel || rec.primaryLlm.ollamaTag}

echo "Pulling local embedding model for Lorebook & Memory RAG..."
ollama pull ${config.embeddingModel || rec.embeddingModel.ollamaTag}

echo "Pulling local vision model for image-to-chat perception..."
ollama pull ${config.visionModel || rec.visionModel.ollamaTag}

echo "Done! Verify installed models with: ollama list"
`;

  return {
    dockerCompose,
    startSh,
    startBat,
    pullModelsSh,
  };
}
