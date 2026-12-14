import { useMemo, useState } from 'react';
import { Check, Copy, Download, RefreshCw } from 'lucide-react';
import type { LocalStackConfig, ServiceProbeResult, VramTier } from '../types';
import {
  generateOfflineBundle,
  HARDWARE_RECOMMENDATIONS,
} from '../engine/packager';
import { downloadTextFile } from '../utils/storage';

interface LocalStackViewProps {
  stackConfig: LocalStackConfig;
  probes: Record<'ollama' | 'comfyui' | 'tts' | 'stt', ServiceProbeResult>;
  onUpdateConfig: (patch: Partial<LocalStackConfig>) => void;
  onProbeAll: () => void;
}

type BundleTab = 'dockerCompose' | 'startSh' | 'startBat' | 'pullModelsSh';

const BUNDLE_META: Record<BundleTab, { label: string; filename: string }> = {
  dockerCompose: { label: 'docker-compose.offline.yml', filename: 'docker-compose.offline.yml' },
  startSh: { label: 'start-hearthlocal.sh (macOS/Linux)', filename: 'start-hearthlocal.sh' },
  startBat: { label: 'start-hearthlocal.bat (Windows)', filename: 'start-hearthlocal.bat' },
  pullModelsSh: { label: 'pull-models.sh (Pre-Cache)', filename: 'pull-models.sh' },
};

export function LocalStackView({
  stackConfig,
  probes,
  onUpdateConfig,
  onProbeAll,
}: LocalStackViewProps) {
  const [bundleTab, setBundleTab] = useState<BundleTab>('dockerCompose');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const rec = HARDWARE_RECOMMENDATIONS[stackConfig.vramTier];
  const bundle = useMemo(() => generateOfflineBundle(stackConfig), [stackConfig]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard denial
    }
  };

  const applyTierDefaults = (tier: VramTier) => {
    const r = HARDWARE_RECOMMENDATIONS[tier];
    onUpdateConfig({
      vramTier: tier,
      ollamaModel: r.primaryLlm.ollamaTag,
      embeddingModel: r.embeddingModel.ollamaTag,
      visionModel: r.visionModel.ollamaTag,
      enableQdrant: tier === '16gb' || tier === '24gb',
    });
  };

  const statusTone = (status: ServiceProbeResult['status']) => {
    if (status === 'connected') return 'text-emerald-600 dark:text-emerald-400';
    if (status === 'checking') return 'text-amber-600 dark:text-amber-400';
    return 'text-stone-500 dark:text-stone-400';
  };

  const statusLabel = (status: ServiceProbeResult['status']) => {
    if (status === 'connected') return 'Connected';
    if (status === 'checking') return 'Checking...';
    if (status === 'unreachable') return 'Not Reachable';
    return 'Not Checked';
  };

  return (
    <div className="h-full overflow-y-auto p-6 bg-white dark:bg-[#0c0e12]">
      <div className="max-w-6xl mx-auto space-y-10">
        {/* Section 1: Live Local Service Endpoints */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-stone-200 dark:border-[#232834]">
            <div>
              <h1 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
                Local Offline Stack & All-in-One Packager
              </h1>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                Connect your existing Ollama and ComfyUI directly on 127.0.0.1, add missing voice/embedding components, and export ready-to-run offline launch scripts.
              </p>
            </div>
            <button
              type="button"
              onClick={onProbeAll}
              className="px-4 py-2 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Probe Local Services</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Ollama */}
            <div className="rounded-xl border border-stone-200 dark:border-[#232834] bg-stone-50/50 dark:bg-[#13161c] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  1. Ollama (Local LLM + Embeddings + Vision)
                </span>
                <span className={`text-xs font-medium ${statusTone(probes.ollama.status)}`}>
                  {statusLabel(probes.ollama.status)}
                  {probes.ollama.latencyMs !== undefined ? ` · ${probes.ollama.latencyMs}ms` : ''}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 text-xs">
                  <span className="text-stone-500 dark:text-stone-400">Base URL</span>
                  <input
                    type="text"
                    value={stackConfig.ollamaUrl}
                    onChange={(e) => onUpdateConfig({ ollamaUrl: e.target.value })}
                    className="w-full rounded border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-stone-500 dark:text-stone-400">Active Roleplay Model</span>
                  <input
                    type="text"
                    value={stackConfig.ollamaModel}
                    onChange={(e) => onUpdateConfig({ ollamaModel: e.target.value })}
                    className="w-full rounded border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 font-mono"
                  />
                </label>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">{probes.ollama.detail}</p>
            </div>

            {/* ComfyUI */}
            <div className="rounded-xl border border-stone-200 dark:border-[#232834] bg-stone-50/50 dark:bg-[#13161c] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  2. ComfyUI (Portraits & Scene Illustrations)
                </span>
                <span className={`text-xs font-medium ${statusTone(probes.comfyui.status)}`}>
                  {statusLabel(probes.comfyui.status)}
                  {probes.comfyui.latencyMs !== undefined ? ` · ${probes.comfyui.latencyMs}ms` : ''}
                </span>
              </div>
              <label className="block space-y-1 text-xs">
                <span className="text-stone-500 dark:text-stone-400">Base URL</span>
                <input
                  type="text"
                  value={stackConfig.comfyUrl}
                  onChange={(e) => onUpdateConfig({ comfyUrl: e.target.value })}
                  className="w-full rounded border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 font-mono"
                />
              </label>
              <p className="text-xs text-stone-500 dark:text-stone-400">{probes.comfyui.detail}</p>
            </div>

            {/* Local TTS */}
            <div className="rounded-xl border border-stone-200 dark:border-[#232834] bg-stone-50/50 dark:bg-[#13161c] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  3. Local TTS (Kokoro-82M / Piper / AllTalk)
                </span>
                <span className={`text-xs font-medium ${statusTone(probes.tts.status)}`}>
                  {statusLabel(probes.tts.status)}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 text-xs">
                  <span className="text-stone-500 dark:text-stone-400">Provider</span>
                  <select
                    value={stackConfig.ttsProvider}
                    onChange={(e) =>
                      onUpdateConfig({
                        ttsProvider: e.target.value as LocalStackConfig['ttsProvider'],
                      })
                    }
                    className="w-full rounded border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5"
                  >
                    <option value="kokoro">Kokoro-FastAPI (CPU/GPU)</option>
                    <option value="piper">Piper TTS HTTP</option>
                    <option value="alltalk">AllTalk v2 (XTTS-v2)</option>
                    <option value="browser">Built-in Offline OS Voice</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-stone-500 dark:text-stone-400">Endpoint URL</span>
                  <input
                    type="text"
                    value={stackConfig.ttsUrl}
                    onChange={(e) => onUpdateConfig({ ttsUrl: e.target.value })}
                    className="w-full rounded border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 font-mono"
                  />
                </label>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">{probes.tts.detail}</p>
            </div>

            {/* Local STT */}
            <div className="rounded-xl border border-stone-200 dark:border-[#232834] bg-stone-50/50 dark:bg-[#13161c] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-stone-900 dark:text-stone-100">
                  4. Local STT (Faster-Whisper / Whisper.cpp)
                </span>
                <span className={`text-xs font-medium ${statusTone(probes.stt.status)}`}>
                  {statusLabel(probes.stt.status)}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="space-y-1 text-xs">
                  <span className="text-stone-500 dark:text-stone-400">Whisper Endpoint</span>
                  <input
                    type="text"
                    value={stackConfig.sttUrl}
                    onChange={(e) => onUpdateConfig({ sttUrl: e.target.value })}
                    className="w-full rounded border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 font-mono"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="text-stone-500 dark:text-stone-400">Embedding Model (Ollama)</span>
                  <input
                    type="text"
                    value={stackConfig.embeddingModel}
                    onChange={(e) => onUpdateConfig({ embeddingModel: e.target.value })}
                    className="w-full rounded border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 font-mono"
                  />
                </label>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">{probes.stt.detail}</p>
            </div>
          </div>
        </section>

        {/* Section 2: Missing Components & Recommended Local Models by VRAM Tier */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                What Else You Need Beyond Ollama & ComfyUI
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                Select your GPU VRAM tier to see the exact local models and companion engines that complete an all-in-one offline SillyTavern + PerGens setup.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Select GPU VRAM Tier"
              className="flex items-center gap-1 p-1 rounded-lg bg-stone-200/70 dark:bg-[#171b24]"
            >
              {(['8gb', '12gb', '16gb', '24gb'] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  role="tab"
                  aria-selected={stackConfig.vramTier === tier}
                  onClick={() => applyTierDefaults(tier)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    stackConfig.vramTier === tier
                      ? 'bg-white dark:bg-[#232938] text-stone-900 dark:text-stone-100 shadow-xs'
                      : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                  }`}
                >
                  {HARDWARE_RECOMMENDATIONS[tier].label}
                </button>
              ))}
            </div>
          </div>

          <div className="text-xs text-stone-500 dark:text-stone-400">
            Target hardware profile: <strong className="text-stone-800 dark:text-stone-200">{rec.vramSummary}</strong>
          </div>

          <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-[#232834]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-stone-200 dark:border-[#232834] bg-stone-50 dark:bg-[#12161e] text-stone-500 dark:text-stone-400">
                  <th className="py-2.5 px-4 font-semibold">Component</th>
                  <th className="py-2.5 px-4 font-semibold">Recommended Local Model / Engine</th>
                  <th className="py-2.5 px-4 font-semibold">Install / Pull Command</th>
                  <th className="py-2.5 px-4 font-semibold">Why You Need It</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 dark:divide-[#1f2430] bg-white dark:bg-[#0f1218]">
                <tr>
                  <td className="py-3 px-4 font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                    Roleplay LLM (Ollama)
                  </td>
                  <td className="py-3 px-4 text-stone-700 dark:text-stone-200">
                    <div>{rec.primaryLlm.model}</div>
                    <div className="text-stone-500 font-mono tabular-nums">{rec.primaryLlm.quant}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-amber-700 dark:text-amber-300">
                    ollama pull {rec.primaryLlm.ollamaTag}
                  </td>
                  <td className="py-3 px-4 text-stone-600 dark:text-stone-400">{rec.primaryLlm.notes}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                    Embeddings / RAG (Ollama)
                  </td>
                  <td className="py-3 px-4 text-stone-700 dark:text-stone-200">{rec.embeddingModel.model}</td>
                  <td className="py-3 px-4 font-mono text-amber-700 dark:text-amber-300">
                    ollama pull {rec.embeddingModel.ollamaTag}
                  </td>
                  <td className="py-3 px-4 text-stone-600 dark:text-stone-400">{rec.embeddingModel.notes}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                    Local Vision (Ollama)
                  </td>
                  <td className="py-3 px-4 text-stone-700 dark:text-stone-200">{rec.visionModel.model}</td>
                  <td className="py-3 px-4 font-mono text-amber-700 dark:text-amber-300">
                    ollama pull {rec.visionModel.ollamaTag}
                  </td>
                  <td className="py-3 px-4 text-stone-600 dark:text-stone-400">{rec.visionModel.notes}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                    Local TTS (Voice)
                  </td>
                  <td className="py-3 px-4 text-stone-700 dark:text-stone-200">
                    <div>{rec.ttsEngine.model}</div>
                    <div className="text-stone-500 font-mono tabular-nums">{rec.ttsEngine.vram}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-stone-700 dark:text-stone-300">{rec.ttsEngine.engine}</td>
                  <td className="py-3 px-4 text-stone-600 dark:text-stone-400">{rec.ttsEngine.notes}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                    Local STT (Dictation)
                  </td>
                  <td className="py-3 px-4 text-stone-700 dark:text-stone-200">
                    <div>{rec.sttEngine.model}</div>
                    <div className="text-stone-500 font-mono tabular-nums">{rec.sttEngine.vram}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-stone-700 dark:text-stone-300">{rec.sttEngine.engine}</td>
                  <td className="py-3 px-4 text-stone-600 dark:text-stone-400">{rec.sttEngine.notes}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                    ComfyUI Weights & Nodes
                  </td>
                  <td className="py-3 px-4 text-stone-700 dark:text-stone-200">{rec.comfyCheckpoint.model}</td>
                  <td className="py-3 px-4 font-mono text-stone-700 dark:text-stone-300">{rec.comfyCheckpoint.format}</td>
                  <td className="py-3 px-4 text-stone-600 dark:text-stone-400">{rec.comfyCheckpoint.notes}</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-semibold text-stone-900 dark:text-stone-100 whitespace-nowrap">
                    Long-Term Vector Store
                  </td>
                  <td className="py-3 px-4 text-stone-700 dark:text-stone-200">{rec.vectorDb.engine}</td>
                  <td className="py-3 px-4 font-mono text-stone-700 dark:text-stone-300">
                    {stackConfig.enableQdrant ? 'Included in docker-compose' : 'Built into HearthLocal'}
                  </td>
                  <td className="py-3 px-4 text-stone-600 dark:text-stone-400">{rec.vectorDb.notes}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 3: How to Connect Everything Properly */}
        <section className="space-y-4">
          <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
            How to Connect Everything Properly Without Conflicts
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="rounded-xl border border-stone-200 dark:border-[#232834] bg-stone-50/50 dark:bg-[#13161c] p-4 space-y-1.5">
              <div className="font-semibold text-stone-900 dark:text-stone-100">01. Enable Local CORS</div>
              <p className="text-stone-600 dark:text-stone-400 leading-relaxed">
                Start Ollama with <code className="font-mono text-amber-600 dark:text-amber-400">OLLAMA_ORIGINS=&quot;*&quot;</code> and ComfyUI with <code className="font-mono text-amber-600 dark:text-amber-400">--enable-cors-header &quot;*&quot;</code> so your local browser talks directly to 127.0.0.1 with zero proxy needed.
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 dark:border-[#232834] bg-stone-50/50 dark:bg-[#13161c] p-4 space-y-1.5">
              <div className="font-semibold text-stone-900 dark:text-stone-100">02. Prevent VRAM Collisions</div>
              <p className="text-stone-600 dark:text-stone-400 leading-relaxed">
                Set <code className="font-mono text-amber-600 dark:text-amber-400">OLLAMA_KEEP_ALIVE=3m</code> and <code className="font-mono text-amber-600 dark:text-amber-400">OLLAMA_KV_CACHE_TYPE=q8_0</code> so Ollama releases VRAM automatically before heavy ComfyUI Flux/SDXL renders.
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 dark:border-[#232834] bg-stone-50/50 dark:bg-[#13161c] p-4 space-y-1.5">
              <div className="font-semibold text-stone-900 dark:text-stone-100">03. Keep Voice on CPU</div>
              <p className="text-stone-600 dark:text-stone-400 leading-relaxed">
                Run <strong>Kokoro-82M</strong> (ONNX CPU) and <strong>Faster-Whisper int8</strong> on system RAM/CPU. Both deliver sub-second latency while preserving 100% of your GPU VRAM for LLM context and ComfyUI.
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 dark:border-[#232834] bg-stone-50/50 dark:bg-[#13161c] p-4 space-y-1.5">
              <div className="font-semibold text-stone-900 dark:text-stone-100">04. Air-Gap Offline Lock</div>
              <p className="text-stone-600 dark:text-stone-400 leading-relaxed">
                Run <code className="font-mono text-amber-600 dark:text-amber-400">pull-models.sh</code> once while online, download your ComfyUI `.safetensors` checkpoints into <code className="font-mono">ComfyUI/models/</code>, then disconnect internet permanently.
              </p>
            </div>
          </div>
        </section>

        {/* Section 4: All-in-One Package Exporter */}
        <section className="space-y-4 pb-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                All-in-One Offline Launch Scripts & Docker Package
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                Auto-configured with your chosen ports ({stackConfig.ollamaUrl}, {stackConfig.comfyUrl}) and {rec.label} model stack.
              </p>
            </div>

            <label className="flex items-center gap-2 text-xs text-stone-600 dark:text-stone-300">
              <input
                type="checkbox"
                checked={stackConfig.enableQdrant}
                onChange={(e) => onUpdateConfig({ enableQdrant: e.target.checked })}
                className="accent-amber-600"
              />
              <span>Include Local Qdrant Vector DB container</span>
            </label>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-[#232834] bg-stone-50 dark:bg-[#101319] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-stone-200 dark:border-[#232834] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 overflow-x-auto">
                {(Object.keys(BUNDLE_META) as BundleTab[]).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setBundleTab(tab)}
                    className={`px-3 py-1.5 text-xs font-mono rounded-md transition-colors whitespace-nowrap ${
                      bundleTab === tab
                        ? 'bg-white dark:bg-[#232938] text-stone-900 dark:text-stone-100 shadow-xs'
                        : 'text-stone-500 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
                    }`}
                  >
                    {BUNDLE_META[tab].filename}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => copyText(bundleTab, bundle[bundleTab])}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-300 dark:border-[#2a3140] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#191e28] flex items-center gap-1.5 whitespace-nowrap"
                >
                  {copiedKey === bundleTab ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedKey === bundleTab ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadTextFile(BUNDLE_META[bundleTab].filename, bundle[bundleTab])}
                  className="px-3 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download File</span>
                </button>
              </div>
            </div>

            <pre
              data-testid="packager-script-preview"
              className="p-4 text-xs font-mono text-stone-700 dark:text-stone-300 overflow-x-auto max-h-96 leading-relaxed"
            >
              {bundle[bundleTab]}
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
}
