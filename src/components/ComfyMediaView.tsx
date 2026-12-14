import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, Image as ImageIcon, Play, RefreshCw } from 'lucide-react';
import type {
  CharacterCard,
  ComfyWorkflowConfig,
  GeneratedMediaItem,
  LocalStackConfig,
  ServiceProbeResult,
} from '../types';
import { buildComfyWorkflowJson } from '../engine/packager';
import { generateComfyImage } from '../engine/localClients';
import { downloadTextFile } from '../utils/storage';
import { SafeImage } from './SafeImage';

interface ComfyMediaViewProps {
  workflow: ComfyWorkflowConfig;
  gallery: GeneratedMediaItem[];
  stackConfig: LocalStackConfig;
  activeCharacter: CharacterCard;
  comfyProbe: ServiceProbeResult;
  pendingComfyPrompt: string;
  onConsumePendingComfyPrompt: () => void;
  onUpdateWorkflow: (patch: Partial<ComfyWorkflowConfig>) => void;
  onAddGalleryItem: (item: GeneratedMediaItem) => void;
  onSetCharacterAvatar: (characterId: string, imageUrl: string) => void;
  onProbeComfy: () => void;
}

export function ComfyMediaView({
  workflow,
  gallery,
  stackConfig,
  activeCharacter,
  comfyProbe,
  pendingComfyPrompt,
  onConsumePendingComfyPrompt,
  onUpdateWorkflow,
  onAddGalleryItem,
  onSetCharacterAvatar,
  onProbeComfy,
}: ComfyMediaViewProps) {
  const [scenePrompt, setScenePrompt] = useState(
    `${activeCharacter.name} standing beside a lantern-lit harbor pier at dusk, rain mist over dark slate water`
  );
  const [isDispatching, setIsDispatching] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  useEffect(() => {
    if (pendingComfyPrompt) {
      setScenePrompt(pendingComfyPrompt);
      onConsumePendingComfyPrompt();
    }
  }, [pendingComfyPrompt, onConsumePendingComfyPrompt]);

  const apiGraphJson = useMemo(() => {
    const graph = buildComfyWorkflowJson(workflow, scenePrompt, workflow.seed > 0 ? workflow.seed : 428190);
    return JSON.stringify(graph, null, 2);
  }, [workflow, scenePrompt]);

  const handleDispatch = async () => {
    if (!scenePrompt.trim() || isDispatching) return;
    setIsDispatching(true);
    setNotice(`Queuing workflow on ${stackConfig.comfyUrl}/prompt ...`);

    try {
      const { imageUrl } = await generateComfyImage({
        baseUrl: stackConfig.comfyUrl,
        workflow,
        prompt: scenePrompt.trim(),
      });
      onAddGalleryItem({
        id: `media-${Date.now()}`,
        prompt: scenePrompt.trim(),
        negativePrompt: workflow.negativePrompt,
        imageUrl,
        checkpoint: workflow.checkpoint,
        width: workflow.width,
        height: workflow.height,
        steps: workflow.steps,
        seed: workflow.seed > 0 ? workflow.seed : Math.floor(Math.random() * 1_000_000),
        createdAt: new Date().toISOString(),
        source: 'comfyui',
        characterId: activeCharacter.id,
      });
      setNotice('Rendered successfully from local ComfyUI and added to gallery.');
    } catch {
      setNotice(
        `Could not connect to ComfyUI at ${stackConfig.comfyUrl}. Launch ComfyUI with: python main.py --enable-cors-header "*"`
      );
    } finally {
      setIsDispatching(false);
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(apiGraphJson);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // Clipboard fallback not needed
    }
  };

  return (
    <div className="h-full overflow-y-auto p-6 bg-white dark:bg-[#0c0e12]">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-stone-200 dark:border-[#232834]">
          <div>
            <h1 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
              ComfyUI Local Media Lab
            </h1>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
              Endpoint: <span className="font-mono">{stackConfig.comfyUrl}</span> · Status:{' '}
              <span
                className={
                  comfyProbe.status === 'connected'
                    ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                    : 'text-amber-600 dark:text-amber-400 font-medium'
                }
              >
                {comfyProbe.status === 'connected' ? comfyProbe.detail : 'Waiting for local ComfyUI'}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onProbeComfy}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-stone-300 dark:border-[#2a3140] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#191e28] flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Test ComfyUI</span>
            </button>
            <button
              type="button"
              onClick={handleDispatch}
              disabled={isDispatching || !scenePrompt.trim()}
              className="px-4 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white flex items-center gap-1.5 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{isDispatching ? 'Rendering...' : 'Render in ComfyUI'}</span>
            </button>
          </div>
        </div>

        {notice && (
          <div className="px-4 py-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200">
            {notice}
          </div>
        )}

        {/* Workflow Configuration & Live API Graph Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <div>
              <label htmlFor="comfy-scene-prompt" className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                Scene Prompt (Positive)
              </label>
              <textarea
                id="comfy-scene-prompt"
                rows={3}
                value={scenePrompt}
                onChange={(e) => setScenePrompt(e.target.value)}
                className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="comfy-ckpt" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Checkpoint Filename (.safetensors)
                </label>
                <input
                  id="comfy-ckpt"
                  type="text"
                  value={workflow.checkpoint}
                  onChange={(e) => onUpdateWorkflow({ checkpoint: e.target.value })}
                  className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-1.5 text-xs font-mono"
                />
              </div>
              <div>
                <label htmlFor="comfy-lora" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                  Optional Character / Style LoRA
                </label>
                <input
                  id="comfy-lora"
                  type="text"
                  value={workflow.loraName}
                  placeholder="e.g. gaslamp_oil_v2.safetensors"
                  onChange={(e) => onUpdateWorkflow({ loraName: e.target.value })}
                  className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-1.5 text-xs font-mono"
                />
              </div>
            </div>

            <div>
              <label htmlFor="comfy-neg" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                Negative Prompt
              </label>
              <input
                id="comfy-neg"
                type="text"
                value={workflow.negativePrompt}
                onChange={(e) => onUpdateWorkflow({ negativePrompt: e.target.value })}
                className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-1.5 text-xs font-mono"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label htmlFor="comfy-res" className="block text-xs text-stone-600 dark:text-stone-400 mb-1">
                  Resolution
                </label>
                <select
                  id="comfy-res"
                  value={`${workflow.width}x${workflow.height}`}
                  onChange={(e) => {
                    const [w, h] = e.target.value.split('x').map(Number);
                    onUpdateWorkflow({ width: w, height: h });
                  }}
                  className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-2 py-1.5 text-xs font-mono"
                >
                  <option value="1024x1024">1024 × 1024</option>
                  <option value="1024x768">1024 × 768</option>
                  <option value="1216x832">1216 × 832</option>
                  <option value="832x1216">832 × 1216</option>
                </select>
              </div>
              <div>
                <label htmlFor="comfy-steps" className="block text-xs text-stone-600 dark:text-stone-400 mb-1">
                  Steps
                </label>
                <input
                  id="comfy-steps"
                  type="number"
                  min={4}
                  max={60}
                  value={workflow.steps}
                  onChange={(e) => onUpdateWorkflow({ steps: Number(e.target.value) || 24 })}
                  className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-2.5 py-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="comfy-cfg" className="block text-xs text-stone-600 dark:text-stone-400 mb-1">
                  CFG Scale
                </label>
                <input
                  id="comfy-cfg"
                  type="number"
                  step={0.5}
                  min={1}
                  max={15}
                  value={workflow.cfg}
                  onChange={(e) => onUpdateWorkflow({ cfg: Number(e.target.value) || 6.5 })}
                  className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-2.5 py-1.5 text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="comfy-sampler" className="block text-xs text-stone-600 dark:text-stone-400 mb-1">
                  Sampler
                </label>
                <select
                  id="comfy-sampler"
                  value={workflow.samplerName}
                  onChange={(e) => onUpdateWorkflow({ samplerName: e.target.value })}
                  className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-2 py-1.5 text-xs font-mono"
                >
                  <option value="dpmpp_2m">dpmpp_2m</option>
                  <option value="euler">euler</option>
                  <option value="euler_ancestral">euler_ancestral</option>
                  <option value="uni_pc">uni_pc</option>
                </select>
              </div>
            </div>
          </div>

          {/* API Workflow JSON Preview */}
          <div className="lg:col-span-5 flex flex-col rounded-xl border border-stone-200 dark:border-[#232834] bg-stone-50 dark:bg-[#101319] overflow-hidden">
            <div className="px-4 py-2.5 border-b border-stone-200 dark:border-[#232834] flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                ComfyUI API Graph (/prompt)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="px-2 py-1 text-xs text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 flex items-center gap-1"
                >
                  {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedJson ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile('hearthlocal-comfy-workflow.json', apiGraphJson, 'application/json')
                  }
                  className="px-2 py-1 text-xs text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>JSON</span>
                </button>
              </div>
            </div>
            <pre className="p-3.5 text-[11px] font-mono text-stone-600 dark:text-stone-300 overflow-auto max-h-72 leading-relaxed">
              {apiGraphJson}
            </pre>
          </div>
        </div>

        {/* Local Media Gallery */}
        <div className="space-y-4 pt-4 border-t border-stone-200 dark:border-[#232834]">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-amber-500" />
              <span>Local Scene & Portrait Gallery ({gallery.length})</span>
            </h2>
            <span className="text-xs text-stone-500 dark:text-stone-400">
              Active character: {activeCharacter.name}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {gallery.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-stone-200 dark:border-[#232834] bg-stone-50/50 dark:bg-[#13161c] overflow-hidden flex flex-col"
              >
                <SafeImage
                  src={item.imageUrl}
                  alt={item.prompt}
                  fallbackLabel="Scene"
                  className="w-full h-56 object-cover"
                />
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400">
                      {item.checkpoint} · {item.width}×{item.height} · {item.steps} steps · seed {item.seed}
                    </div>
                    <p className="text-xs text-stone-700 dark:text-stone-300 mt-1.5 line-clamp-2 leading-relaxed">
                      {item.prompt}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-stone-200 dark:border-[#232834]">
                    <span className="text-xs text-stone-500 dark:text-stone-400">
                      {item.source === 'comfyui' ? 'Local ComfyUI Render' : 'Studio Sample'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onSetCharacterAvatar(activeCharacter.id, item.imageUrl);
                        setNotice(`Updated ${activeCharacter.name}'s portrait from gallery.`);
                      }}
                      className="text-xs font-medium text-amber-600 dark:text-amber-400 hover:underline"
                    >
                      Set as {activeCharacter.name}&apos;s Avatar
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
