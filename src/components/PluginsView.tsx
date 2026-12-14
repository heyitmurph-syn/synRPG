import { useMemo, useState } from 'react';
import { ArrowRight, Play, Plus, Trash2 } from 'lucide-react';
import type { CharacterCard, PerGensGenerator, PerGensPlugin, RegexRule } from '../types';
import {
  evaluatePerGensTemplate,
  parseTableDefinition,
  serializeTableDefinition,
} from '../engine/pergens';
import { applyRegexRules } from '../engine/promptBuilder';

interface PluginsViewProps {
  plugins: PerGensPlugin[];
  generators: PerGensGenerator[];
  regexRules: RegexRule[];
  activeCharacter: CharacterCard;
  personaName: string;
  onUpdatePlugins: (plugins: PerGensPlugin[]) => void;
  onUpdateGenerators: (generators: PerGensGenerator[]) => void;
  onUpdateRegexRules: (rules: RegexRule[]) => void;
  onSendToChat: (text: string) => void;
  onSendToComfy: (prompt: string) => void;
}

export function PluginsView({
  plugins,
  generators,
  regexRules,
  activeCharacter,
  personaName,
  onUpdatePlugins,
  onUpdateGenerators,
  onUpdateRegexRules,
  onSendToChat,
  onSendToComfy,
}: PluginsViewProps) {
  const [subTab, setSubTab] = useState<'plugins' | 'grammar' | 'regex'>('plugins');
  const [selectedGenId, setSelectedGenId] = useState<string>(generators[0]?.id ?? '');
  const [tableDraft, setTableDraft] = useState<string>(() =>
    generators[0] ? serializeTableDefinition(generators[0].tables) : ''
  );
  const [templateDraft, setTemplateDraft] = useState<string>(generators[0]?.template ?? '');
  const [generatedOutput, setGeneratedOutput] = useState<string>(() =>
    generators[0]
      ? evaluatePerGensTemplate(generators[0].template, {
          charName: activeCharacter.name,
          userName: personaName,
          tables: generators[0].tables,
        })
      : ''
  );
  const [regexSample, setRegexSample] = useState(
    '<think>Model checks character backstory before replying.</think>Aria sets down her brass spectacles.\n\n\n(OOC: Hope this pacing works!)'
  );

  const selectedGen = generators.find((g) => g.id === selectedGenId) ?? generators[0];

  const handleSelectGenerator = (gen: PerGensGenerator) => {
    setSelectedGenId(gen.id);
    setTableDraft(serializeTableDefinition(gen.tables));
    setTemplateDraft(gen.template);
    setGeneratedOutput(
      evaluatePerGensTemplate(gen.template, {
        charName: activeCharacter.name,
        userName: personaName,
        tables: gen.tables,
      })
    );
  };

  const handleRunGenerator = () => {
    const parsedTables = parseTableDefinition(tableDraft);
    if (selectedGen) {
      onUpdateGenerators(
        generators.map((g) =>
          g.id === selectedGen.id
            ? { ...g, tables: parsedTables, template: templateDraft }
            : g
        )
      );
    }
    const output = evaluatePerGensTemplate(templateDraft, {
      charName: activeCharacter.name,
      userName: personaName,
      tables: parsedTables,
    });
    setGeneratedOutput(output);
  };

  const handleCreateGenerator = () => {
    const fresh: PerGensGenerator = {
      id: `gen-${Date.now()}`,
      name: 'Custom Offline Table',
      category: 'Custom',
      description: 'Perchance-style weighted grammar executed locally in browser.',
      tables: {
        item: ['iron compass^2', 'wax-sealed note', 'silver pocket watch'],
        clue: ['smells faintly of coal smoke', 'bears a scratched harbor glyph'],
      },
      template: '{{user}} discovers a [item] that [clue] (Check: {{roll:1d20}}).',
    };
    onUpdateGenerators([fresh, ...generators]);
    handleSelectGenerator(fresh);
  };

  const togglePlugin = (id: PerGensPlugin['id']) => {
    onUpdatePlugins(
      plugins.map((p) => (p.id === id ? { ...p, enabled: !p.enabled } : p))
    );
  };

  const updatePluginSetting = (
    id: PerGensPlugin['id'],
    key: string,
    value: string | number | boolean
  ) => {
    onUpdatePlugins(
      plugins.map((p) =>
        p.id === id ? { ...p, settings: { ...p.settings, [key]: value } } : p
      )
    );
  };

  const regexPreview = useMemo(
    () => applyRegexRules(regexSample, regexRules, 'ai_output'),
    [regexSample, regexRules]
  );

  const handleAddRegex = () => {
    const fresh: RegexRule = {
      id: `regex-${Date.now()}`,
      name: 'Custom Cleanup Rule',
      pattern: '\\[END\\]',
      replacement: '',
      flags: 'gi',
      enabled: true,
      scope: 'ai_output',
    };
    onUpdateRegexRules([...regexRules, fresh]);
  };

  return (
    <div className="h-full flex flex-col min-h-0 bg-white dark:bg-[#0c0e12]">
      {/* Sub-tabs */}
      <div className="px-6 py-3.5 border-b border-stone-200 dark:border-[#232834] flex flex-wrap items-center justify-between gap-4 bg-stone-50/70 dark:bg-[#101319]">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-stone-200/70 dark:bg-[#171b24]">
          <button
            type="button"
            onClick={() => setSubTab('plugins')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'plugins'
                ? 'bg-white dark:bg-[#232938] text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            PerGens Modular Plugins ({plugins.filter((p) => p.enabled).length}/{plugins.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('grammar')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'grammar'
                ? 'bg-white dark:bg-[#232938] text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            Perchance Grammar Workbench ({generators.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('regex')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'regex'
                ? 'bg-white dark:bg-[#232938] text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            Regex Scripts ({regexRules.length})
          </button>
        </div>

        {subTab === 'grammar' && (
          <button
            type="button"
            onClick={handleCreateGenerator}
            className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Generator</span>
          </button>
        )}

        {subTab === 'regex' && (
          <button
            type="button"
            onClick={handleAddRegex}
            className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Regex Rule</span>
          </button>
        )}
      </div>

      {subTab === 'plugins' && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-5xl mx-auto space-y-6">
            <div>
              <h1 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
                Offline PerGens-Inspired Plugin Suite
              </h1>
              <p className="text-sm text-stone-500 dark:text-stone-400 mt-1">
                Modular extensions inspired by Perchance.org PerGens (SOFNEX) and SillyTavern Extensions — running 100% locally in your browser with zero external requests.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {plugins.map((plugin) => (
                <div
                  key={plugin.id}
                  className="rounded-xl border border-stone-200 dark:border-[#232834] bg-stone-50/50 dark:bg-[#13161c] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="text-xs text-stone-500 dark:text-stone-400">
                          {plugin.category} · {plugin.enabled ? 'Active in prompt stack' : 'Disabled'}
                        </div>
                        <h2 className="text-sm font-semibold text-stone-900 dark:text-stone-100 mt-0.5">
                          {plugin.name}
                        </h2>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={plugin.enabled}
                        aria-label={`Toggle ${plugin.name}`}
                        onClick={() => togglePlugin(plugin.id)}
                        className={`w-10 h-5.5 rounded-full transition-colors p-0.5 shrink-0 ${
                          plugin.enabled ? 'bg-amber-600' : 'bg-stone-300 dark:bg-[#2a3040]'
                        }`}
                      >
                        <span
                          className={`block w-4.5 h-4.5 rounded-full bg-white transition-transform ${
                            plugin.enabled ? 'translate-x-4.5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                    <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                      {plugin.description}
                    </p>
                  </div>

                  {/* Interactive Plugin Parameters */}
                  {plugin.id === 'scene_director' && plugin.enabled && (
                    <div className="pt-3 border-t border-stone-200 dark:border-[#232834] grid grid-cols-2 gap-2.5 text-xs">
                      <label className="space-y-1">
                        <span className="text-stone-500 dark:text-stone-400">Tone</span>
                        <select
                          value={String(plugin.settings.tone)}
                          onChange={(e) => updatePluginSetting(plugin.id, 'tone', e.target.value)}
                          className="w-full rounded border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2 py-1"
                        >
                          <option>Grounded Atmospheric</option>
                          <option>Taut Noir Suspense</option>
                          <option>Warm Fireside Dialogue</option>
                          <option>Crisp Hard Sci-Fi</option>
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-stone-500 dark:text-stone-400">Perspective</span>
                        <select
                          value={String(plugin.settings.pov)}
                          onChange={(e) => updatePluginSetting(plugin.id, 'pov', e.target.value)}
                          className="w-full rounded border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2 py-1"
                        >
                          <option>Third-Person Limited</option>
                          <option>Second-Person Immersive</option>
                          <option>First-Person Character</option>
                        </select>
                      </label>
                    </div>
                  )}

                  {plugin.id === 'auto_summarizer' && plugin.enabled && (
                    <div className="pt-3 border-t border-stone-200 dark:border-[#232834] flex items-center justify-between text-xs">
                      <span className="text-stone-500 dark:text-stone-400">Summarize interval (turns)</span>
                      <input
                        type="number"
                        min={4}
                        max={40}
                        aria-label="Summarize interval turns"
                        value={Number(plugin.settings.summarizeEveryTurns || 12)}
                        onChange={(e) =>
                          updatePluginSetting(
                            plugin.id,
                            'summarizeEveryTurns',
                            Number(e.target.value) || 12
                          )
                        }
                        className="w-16 rounded border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2 py-1 font-mono tabular-nums"
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'grammar' && (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* Generator Selector */}
          <div className="w-full lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-stone-200 dark:border-[#232834] bg-stone-50/50 dark:bg-[#101319] p-3 space-y-1.5 overflow-y-auto">
            {generators.map((gen) => (
              <button
                key={gen.id}
                type="button"
                onClick={() => handleSelectGenerator(gen)}
                className={`w-full text-left p-3 rounded-lg transition-colors ${
                  selectedGen?.id === gen.id
                    ? 'bg-amber-500/12 ring-1 ring-amber-500/30 text-stone-900 dark:text-stone-100'
                    : 'hover:bg-stone-200/60 dark:hover:bg-[#171c26] text-stone-700 dark:text-stone-300'
                }`}
              >
                <div className="text-sm font-semibold">{gen.name}</div>
                <div className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                  {gen.category} · {Object.keys(gen.tables).length} tables
                </div>
              </button>
            ))}
          </div>

          {/* Perchance Grammar Editor & Runner */}
          <div className="flex-1 overflow-y-auto p-6">
            <div className="max-w-3xl mx-auto space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                    {selectedGen?.name}
                  </h2>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    Supports weighted lists (`item^3`), nested `{`{a|b}`}`, table references `[table]`, `{'{{char}}'}`, and `{'{{roll:2d6}}'}`.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleRunGenerator}
                  className="px-4 py-2 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Run Generator</span>
                </button>
              </div>

              {/* Output Display */}
              <div className="rounded-xl border border-stone-200 dark:border-[#262c39] bg-stone-50 dark:bg-[#13161c] p-4 space-y-3">
                <div className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                  Generated Offline Output
                </div>
                <p
                  data-testid="pergens-output"
                  className="text-sm font-serif leading-relaxed text-stone-900 dark:text-stone-100"
                >
                  {generatedOutput}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-200 dark:border-[#232834]">
                  <button
                    type="button"
                    onClick={() => onSendToChat(generatedOutput)}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-stone-300 dark:border-[#2c3342] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#1b212d] flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span>Insert into Chat Composer</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onSendToComfy(generatedOutput)}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-stone-300 dark:border-[#2c3342] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#1b212d] flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span>Use as ComfyUI Scene Prompt</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="pergens-template" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                  Output Template
                </label>
                <textarea
                  id="pergens-template"
                  rows={3}
                  value={templateDraft}
                  onChange={(e) => setTemplateDraft(e.target.value)}
                  className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-xs font-mono"
                />
              </div>

              <div>
                <label htmlFor="pergens-tables" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                  Weighted Tables (Perchance indentation syntax)
                </label>
                <textarea
                  id="pergens-tables"
                  rows={10}
                  value={tableDraft}
                  onChange={(e) => setTableDraft(e.target.value)}
                  className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-xs font-mono leading-relaxed"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {subTab === 'regex' && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="space-y-3">
              {regexRules.map((rule) => (
                <div
                  key={rule.id}
                  className="rounded-lg border border-stone-200 dark:border-[#232834] bg-stone-50/50 dark:bg-[#13161c] p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center"
                >
                  <div className="md:col-span-3 flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      aria-label={`Enable regex ${rule.name}`}
                      onChange={(e) =>
                        onUpdateRegexRules(
                          regexRules.map((r) =>
                            r.id === rule.id ? { ...r, enabled: e.target.checked } : r
                          )
                        )
                      }
                      className="accent-amber-600"
                    />
                    <input
                      type="text"
                      value={rule.name}
                      aria-label="Regex rule name"
                      onChange={(e) =>
                        onUpdateRegexRules(
                          regexRules.map((r) =>
                            r.id === rule.id ? { ...r, name: e.target.value } : r
                          )
                        )
                      }
                      className="w-full bg-transparent text-xs font-semibold text-stone-900 dark:text-stone-100 focus:outline-none"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <input
                      type="text"
                      value={rule.pattern}
                      aria-label={`Regex pattern for ${rule.name}`}
                      onChange={(e) =>
                        onUpdateRegexRules(
                          regexRules.map((r) =>
                            r.id === rule.id ? { ...r, pattern: e.target.value } : r
                          )
                        )
                      }
                      className="w-full rounded border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <input
                      type="text"
                      value={rule.replacement}
                      placeholder="(empty = strip)"
                      aria-label={`Replacement for ${rule.name}`}
                      onChange={(e) =>
                        onUpdateRegexRules(
                          regexRules.map((r) =>
                            r.id === rule.id ? { ...r, replacement: e.target.value } : r
                          )
                        )
                      }
                      className="w-full rounded border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div className="md:col-span-2 flex items-center justify-end gap-2">
                    <select
                      aria-label={`Scope for ${rule.name}`}
                      value={rule.scope}
                      onChange={(e) =>
                        onUpdateRegexRules(
                          regexRules.map((r) =>
                            r.id === rule.id
                              ? { ...r, scope: e.target.value as RegexRule['scope'] }
                              : r
                          )
                        )
                      }
                      className="rounded border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] px-2 py-1 text-xs"
                    >
                      <option value="ai_output">AI Output</option>
                      <option value="user_input">User Input</option>
                      <option value="both">Both</option>
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateRegexRules(regexRules.filter((r) => r.id !== rule.id))
                      }
                      aria-label={`Delete regex ${rule.name}`}
                      className="p-1 text-stone-400 hover:text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-stone-200 dark:border-[#232834]">
              <div>
                <label htmlFor="regex-input" className="block text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                  Live Test Input (raw Ollama output)
                </label>
                <textarea
                  id="regex-input"
                  rows={4}
                  value={regexSample}
                  onChange={(e) => setRegexSample(e.target.value)}
                  className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <div className="text-xs font-semibold text-stone-700 dark:text-stone-300 mb-1.5">
                  Cleaned Result
                </div>
                <pre className="w-full h-[102px] overflow-auto rounded-md border border-stone-200 dark:border-[#232834] bg-stone-100/70 dark:bg-[#101319] px-3 py-2 text-xs font-mono whitespace-pre-wrap text-stone-800 dark:text-stone-200">
                  {regexPreview}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
