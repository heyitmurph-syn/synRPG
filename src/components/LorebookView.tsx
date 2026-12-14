import React, { useMemo, useState } from 'react';
import { BookOpen, Cpu, Plus, Search, Trash2 } from 'lucide-react';
import type { CharacterCard, LocalStackConfig, LorebookEntry, MemoryChunk } from '../types';
import { estimateTokens, retrieveMemories, scanLorebook } from '../engine/lorebook';
import { fetchOllamaEmbedding } from '../engine/localClients';

interface LorebookViewProps {
  entries: LorebookEntry[];
  memories: MemoryChunk[];
  characters: CharacterCard[];
  stackConfig: LocalStackConfig;
  onUpdateEntries: (entries: LorebookEntry[]) => void;
  onUpdateMemories: (memories: MemoryChunk[]) => void;
}

export function LorebookView({
  entries,
  memories,
  characters,
  stackConfig,
  onUpdateEntries,
  onUpdateMemories,
}: LorebookViewProps) {
  const [subTab, setSubTab] = useState<'lorebook' | 'rag'>('lorebook');
  const [selectedId, setSelectedId] = useState<string>(entries[0]?.id ?? '');
  const [testPhrase, setTestPhrase] = useState('Clockwork Citadel logbook');
  const [ragQuery, setRagQuery] = useState('brass key desk drawer');
  const [newMemoryText, setNewMemoryText] = useState('');
  const [newMemoryCharId, setNewMemoryCharId] = useState<string>(characters[0]?.id ?? 'global');
  const [ragStatus, setRagStatus] = useState<string | null>(null);
  const [isEmbedding, setIsEmbedding] = useState(false);

  const selected = entries.find((e) => e.id === selectedId) ?? entries[0];

  const liveScan = useMemo(() => {
    if (!testPhrase.trim()) return null;
    return scanLorebook(
      entries,
      [
        {
          id: 'test-msg',
          role: 'user',
          senderName: 'Tester',
          swipes: [testPhrase],
          activeSwipe: 0,
          timestamp: '',
        },
      ],
      stackConfig.lorebookTokenBudget
    );
  }, [entries, testPhrase, stackConfig.lorebookTokenBudget]);

  const ragHits = useMemo(
    () => retrieveMemories(ragQuery, memories, 5),
    [ragQuery, memories]
  );

  const handleCreateEntry = () => {
    const fresh: LorebookEntry = {
      id: `lore-${Date.now()}`,
      title: 'New World Info Entry',
      keys: ['keyword'],
      secondaryKeys: [],
      secondaryLogic: 'AND',
      content: 'Describe location, faction, or lore rule injected when keywords appear.',
      enabled: true,
      constant: false,
      caseSensitive: false,
      useRegex: false,
      priority: 80,
      insertionPosition: 'after_char',
      scanDepth: 4,
      bookName: 'Brinegate World Info',
    };
    onUpdateEntries([fresh, ...entries]);
    setSelectedId(fresh.id);
  };

  const updateSelected = (patch: Partial<LorebookEntry>) => {
    if (!selected) return;
    onUpdateEntries(entries.map((e) => (e.id === selected.id ? { ...e, ...patch } : e)));
  };

  const handleAddMemoryChunk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemoryText.trim()) return;
    setIsEmbedding(true);
    setRagStatus(null);

    const embedding = await fetchOllamaEmbedding(stackConfig, newMemoryText.trim());
    const nextChunk: MemoryChunk = {
      id: `mem-${Date.now()}`,
      characterId: newMemoryCharId,
      text: newMemoryText.trim(),
      source: 'pinned',
      createdAt: new Date().toISOString(),
      embedding: embedding ?? undefined,
    };

    onUpdateMemories([nextChunk, ...memories]);
    setNewMemoryText('');
    setIsEmbedding(false);
    setRagStatus(
      embedding
        ? `Embedded with local Ollama (${stackConfig.embeddingModel}, ${embedding.length}d vector).`
        : `Saved offline (Ollama embeddings unreachable — using built-in lexical retrieval fallback).`
    );
  };

  return (
    <div className="h-full flex flex-col min-h-0 bg-white dark:bg-[#0c0e12]">
      {/* Sub-navigation bar */}
      <div className="px-6 py-3.5 border-b border-stone-200 dark:border-[#232834] flex flex-wrap items-center justify-between gap-4 bg-stone-50/70 dark:bg-[#101319]">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-stone-200/70 dark:bg-[#171b24]">
          <button
            type="button"
            onClick={() => setSubTab('lorebook')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'lorebook'
                ? 'bg-white dark:bg-[#232938] text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            World Info / Lorebook ({entries.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('rag')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'rag'
                ? 'bg-white dark:bg-[#232938] text-stone-900 dark:text-stone-100 shadow-xs'
                : 'text-stone-600 dark:text-stone-400 hover:text-stone-900 dark:hover:text-stone-200'
            }`}
          >
            Local Vector Memory / RAG ({memories.length})
          </button>
        </div>

        {subTab === 'lorebook' && (
          <button
            type="button"
            onClick={handleCreateEntry}
            className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Lore Entry</span>
          </button>
        )}
      </div>

      {subTab === 'lorebook' ? (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* Lorebook List & Trigger Tester */}
          <div className="w-full lg:w-96 shrink-0 border-b lg:border-b-0 lg:border-r border-stone-200 dark:border-[#232834] flex flex-col bg-stone-50/40 dark:bg-[#101319]">
            <div className="p-4 border-b border-stone-200 dark:border-[#232834] space-y-2">
              <label htmlFor="lore-tester" className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                Live Keyword Trigger Simulator
              </label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="lore-tester"
                  type="text"
                  value={testPhrase}
                  onChange={(e) => setTestPhrase(e.target.value)}
                  placeholder="Type a sample chat sentence..."
                  className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] pl-8 pr-3 py-1.5 text-xs"
                />
              </div>
              {liveScan && (
                <div className="text-xs text-stone-500 dark:text-stone-400 font-mono tabular-nums">
                  Matches: {liveScan.triggered.length} entries · {liveScan.usedTokens} / {stackConfig.lorebookTokenBudget} tok
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-stone-200 dark:divide-[#1f2430]">
              {entries.map((entry) => {
                const isHit = liveScan?.triggered.some((t) => t.id === entry.id);
                const isSelected = selected?.id === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedId(entry.id)}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      isSelected
                        ? 'bg-amber-500/10'
                        : 'hover:bg-stone-100/80 dark:hover:bg-[#171c26]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-sm font-medium truncate ${entry.enabled ? 'text-stone-900 dark:text-stone-100' : 'text-stone-400 line-through'}`}>
                        {entry.title}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-stone-500 dark:text-stone-400 shrink-0">
                        {estimateTokens(entry.content)}t
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 truncate">
                      <span>{entry.constant ? 'Constant' : entry.keys.join(', ') || 'No keys'}</span>
                      {isHit && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                            Triggered
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lorebook Entry Editor */}
          <div className="flex-1 overflow-y-auto p-6">
            {selected ? (
              <div className="max-w-2xl mx-auto space-y-5">
                <div className="flex items-center justify-between gap-4 pb-3 border-b border-stone-200 dark:border-[#232834]">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-amber-500" />
                    <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                      {selected.title}
                    </h2>
                  </div>

                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 text-xs text-stone-600 dark:text-stone-300">
                      <input
                        type="checkbox"
                        checked={selected.enabled}
                        onChange={(e) => updateSelected({ enabled: e.target.checked })}
                        className="accent-amber-600"
                      />
                      <span>Enabled</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-xs text-stone-600 dark:text-stone-300">
                      <input
                        type="checkbox"
                        checked={selected.constant}
                        onChange={(e) => updateSelected({ constant: e.target.checked })}
                        className="accent-amber-600"
                      />
                      <span>Always Active</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const remaining = entries.filter((e) => e.id !== selected.id);
                        onUpdateEntries(remaining);
                        setSelectedId(remaining[0]?.id ?? '');
                      }}
                      aria-label={`Delete lore entry ${selected.title}`}
                      className="p-1.5 text-stone-500 hover:text-red-500 rounded"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="lore-title" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Entry Title
                    </label>
                    <input
                      id="lore-title"
                      type="text"
                      value={selected.title}
                      onChange={(e) => updateSelected({ title: e.target.value })}
                      className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="lore-book" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Lorebook Collection
                    </label>
                    <input
                      id="lore-book"
                      type="text"
                      value={selected.bookName}
                      onChange={(e) => updateSelected({ bookName: e.target.value })}
                      className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="lore-keys" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Primary Trigger Keys (comma-separated)
                    </label>
                    <input
                      id="lore-keys"
                      type="text"
                      value={selected.keys.join(', ')}
                      onChange={(e) =>
                        updateSelected({
                          keys: e.target.value
                            .split(',')
                            .map((k) => k.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="lore-secondary" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Optional Secondary Keys ({selected.secondaryLogic})
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="lore-secondary"
                        type="text"
                        value={selected.secondaryKeys.join(', ')}
                        onChange={(e) =>
                          updateSelected({
                            secondaryKeys: e.target.value
                              .split(',')
                              .map((k) => k.trim())
                              .filter(Boolean),
                          })
                        }
                        className="flex-1 rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-xs font-mono"
                      />
                      <select
                        aria-label="Secondary key logic"
                        value={selected.secondaryLogic}
                        onChange={(e) =>
                          updateSelected({ secondaryLogic: e.target.value as 'AND' | 'NOT' })
                        }
                        className="rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-2 text-xs font-mono"
                      >
                        <option value="AND">AND</option>
                        <option value="NOT">NOT</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="lore-pos" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Injection Slot
                    </label>
                    <select
                      id="lore-pos"
                      value={selected.insertionPosition}
                      onChange={(e) =>
                        updateSelected({
                          insertionPosition: e.target.value as 'before_char' | 'after_char',
                        })
                      }
                      className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-2.5 py-2 text-xs"
                    >
                      <option value="before_char">Before Character</option>
                      <option value="after_char">After Character</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="lore-priority" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Priority Order
                    </label>
                    <input
                      id="lore-priority"
                      type="number"
                      value={selected.priority}
                      onChange={(e) => updateSelected({ priority: Number(e.target.value) || 0 })}
                      className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-2.5 py-2 text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="lore-depth" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1">
                      Scan Depth (msgs)
                    </label>
                    <input
                      id="lore-depth"
                      type="number"
                      min={1}
                      max={20}
                      value={selected.scanDepth}
                      onChange={(e) => updateSelected({ scanDepth: Number(e.target.value) || 4 })}
                      className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-2.5 py-2 text-xs font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="lore-content" className="text-xs font-medium text-stone-700 dark:text-stone-300">
                      Injected Lore Content
                    </label>
                    <span className="text-xs font-mono tabular-nums text-stone-500">
                      ~{estimateTokens(selected.content)} tokens
                    </span>
                  </div>
                  <textarea
                    id="lore-content"
                    rows={6}
                    value={selected.content}
                    onChange={(e) => updateSelected({ content: e.target.value })}
                    className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-sm leading-relaxed"
                  />
                </div>
              </div>
            ) : (
              <div className="p-10 text-center text-sm text-stone-500">
                Select or create a Lorebook entry to configure keyword triggers.
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Local Vector Memory / RAG Tab */
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                  Pin Episodic Memory Chunk
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                  Uses local Ollama embeddings ({stackConfig.embeddingModel}) when running, with automatic offline lexical retrieval when air-gapped.
                </p>
              </div>

              <form onSubmit={handleAddMemoryChunk} className="space-y-3">
                <select
                  aria-label="Assign memory to character"
                  value={newMemoryCharId}
                  onChange={(e) => setNewMemoryCharId(e.target.value)}
                  className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-xs"
                >
                  <option value="global">All Characters (Global)</option>
                  {characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={3}
                  value={newMemoryText}
                  onChange={(e) => setNewMemoryText(e.target.value)}
                  placeholder="Enter a plot fact, promise, or secret to recall automatically in future turns..."
                  aria-label="New memory fact"
                  className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={isEmbedding || !newMemoryText.trim()}
                  className="px-4 py-2 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white flex items-center gap-1.5"
                >
                  <Cpu className="w-3.5 h-3.5" />
                  <span>{isEmbedding ? 'Embedding...' : 'Save & Embed Memory'}</span>
                </button>
              </form>

              {ragStatus && (
                <p className="text-xs text-amber-700 dark:text-amber-300">{ragStatus}</p>
              )}

              <div className="pt-4 border-t border-stone-200 dark:border-[#232834] space-y-2">
                <h3 className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Stored Local Memory Bank ({memories.length})
                </h3>
                <div className="space-y-2">
                  {memories.map((mem) => {
                    const charName =
                      mem.characterId === 'global'
                        ? 'Global'
                        : characters.find((c) => c.id === mem.characterId)?.name ?? 'Character';
                    return (
                      <div
                        key={mem.id}
                        className="p-3 rounded-lg border border-stone-200 dark:border-[#232834] bg-stone-50/70 dark:bg-[#13161c] flex items-start justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="text-xs text-stone-500 dark:text-stone-400">
                            {charName} · {mem.embedding ? `Vector (${mem.embedding.length}d)` : 'Offline Lexical'}
                          </div>
                          <p className="text-sm text-stone-800 dark:text-stone-200">{mem.text}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateMemories(memories.filter((m) => m.id !== mem.id))
                          }
                          aria-label="Delete memory chunk"
                          className="p-1 text-stone-400 hover:text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Live Retrieval Tester */}
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                  Semantic Retrieval Preview
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
                  Verify which memories get recalled and injected into context before sending to Ollama.
                </p>
              </div>
              <input
                type="text"
                value={ragQuery}
                onChange={(e) => setRagQuery(e.target.value)}
                aria-label="Test memory retrieval query"
                placeholder="Type a scene phrase to test recall..."
                className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-sm"
              />
              <div className="space-y-2">
                {ragHits.length === 0 ? (
                  <p className="text-xs text-stone-500">
                    No stored memories match that query yet.
                  </p>
                ) : (
                  ragHits.map((hit) => (
                    <div
                      key={hit.chunk.id}
                      className="p-3 rounded-lg border border-stone-200 dark:border-[#232834] bg-white dark:bg-[#13161c]"
                    >
                      <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400 mb-1">
                        <span>Method: {hit.method}</span>
                        <span className="font-mono tabular-nums text-amber-600 dark:text-amber-400">
                          Score {(hit.score * 100).toFixed(0)}%
                        </span>
                      </div>
                      <p className="text-sm text-stone-800 dark:text-stone-200">{hit.chunk.text}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
