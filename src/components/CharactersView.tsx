import React, { useMemo, useRef, useState } from 'react';
import { Download, MessageSquare, Plus, Search, Trash2, Upload } from 'lucide-react';
import type { CharacterCard } from '../types';
import {
  embedCharaIntoPng,
  exportCharacterToCardV2,
  extractCharaFromPng,
  importCharacterFromCardV2,
} from '../engine/cardV2';
import { downloadBinaryFile, downloadTextFile } from '../utils/storage';
import { SafeImage } from './SafeImage';

interface CharactersViewProps {
  characters: CharacterCard[];
  activeCharacterId: string;
  onSaveCharacter: (card: CharacterCard) => void;
  onDeleteCharacter: (id: string) => void;
  onOpenChat: (id: string) => void;
}

function createEmptyCard(): CharacterCard {
  return {
    id: `char-${Date.now()}`,
    name: '',
    tagline: '',
    avatar: '',
    description: '',
    personality: '',
    scenario: '',
    firstMessage: '',
    alternateGreetings: [],
    exampleDialogue: '',
    systemPrompt:
      'Stay grounded in character as {{char}}. Never speak or decide actions for {{user}}.',
    creatorNotes: '',
    tags: [],
    voiceId: 'af_bella',
    comfyPromptPrefix: 'cinematic painterly portrait, natural chiaroscuro lighting',
    updatedAt: new Date().toISOString(),
  };
}

export function CharactersView({
  characters,
  activeCharacterId,
  onSaveCharacter,
  onDeleteCharacter,
  onOpenChat,
}: CharactersViewProps) {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(activeCharacterId || characters[0]?.id || '');
  const [draft, setDraft] = useState<CharacterCard>(
    () => characters.find((c) => c.id === activeCharacterId) ?? characters[0] ?? createEmptyCard()
  );
  const [tagsInput, setTagsInput] = useState(() => draft.tags.join(', '));
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return characters;
    return characters.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.tagline.toLowerCase().includes(q) ||
        c.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [characters, search]);

  const selectForEdit = (card: CharacterCard) => {
    setSelectedId(card.id);
    setDraft(card);
    setTagsInput(card.tags.join(', '));
    setIsCreatingNew(false);
    setValidationError(null);
    setFeedback(null);
  };

  const startNewCharacter = () => {
    const fresh = createEmptyCard();
    setSelectedId(fresh.id);
    setDraft(fresh);
    setTagsInput('');
    setIsCreatingNew(true);
    setValidationError(null);
    setFeedback(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) {
      setValidationError('Character name is required before saving.');
      return;
    }
    if (!draft.firstMessage.trim()) {
      setValidationError('A first message (greeting) is required to start roleplay sessions.');
      return;
    }

    const cleanedCard: CharacterCard = {
      ...draft,
      name: draft.name.trim(),
      tagline: draft.tagline.trim() || 'Local Character Card V2',
      tags: tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      updatedAt: new Date().toISOString(),
    };

    onSaveCharacter(cleanedCard);
    setSelectedId(cleanedCard.id);
    setDraft(cleanedCard);
    setIsCreatingNew(false);
    setValidationError(null);
    setFeedback(`Saved "${cleanedCard.name}" locally.`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    try {
      if (file.name.toLowerCase().endsWith('.png')) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const extracted = extractCharaFromPng(bytes);
        if (!extracted) {
          setValidationError('PNG file does not contain a valid SillyTavern "chara" metadata chunk.');
          return;
        }
        const avatarDataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(file);
        });
        const imported = importCharacterFromCardV2(extracted, avatarDataUrl);
        if (!imported) {
          setValidationError('Unable to parse Character Card V2 fields from PNG.');
          return;
        }
        onSaveCharacter(imported);
        selectForEdit(imported);
        setFeedback(`Imported Tavern PNG Card "${imported.name}".`);
        return;
      }

      const text = await file.text();
      const parsed = JSON.parse(text);
      const imported = importCharacterFromCardV2(parsed);
      if (!imported) {
        setValidationError('JSON file is missing required Character Card V2 "name" field.');
        return;
      }
      onSaveCharacter(imported);
      selectForEdit(imported);
      setFeedback(`Imported Tavern JSON Card "${imported.name}".`);
    } catch {
      setValidationError('Could not read card file. Select a valid Tavern V2 .json or .png card.');
    }
  };

  const handleExportJson = () => {
    const payload = exportCharacterToCardV2(draft);
    const slug = (draft.name || 'character').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadTextFile(`${slug}.card-v2.json`, JSON.stringify(payload, null, 2), 'application/json');
    setFeedback(`Exported ${slug}.card-v2.json`);
  };

  const handleExportPng = async () => {
    try {
      // Render avatar onto a 512x512 PNG canvas and embed official SillyTavern "chara" tEXt chunk
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#151922';
      ctx.fillRect(0, 0, 512, 512);

      if (draft.avatar) {
        await new Promise<void>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            ctx.drawImage(img, 0, 0, 512, 512);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = draft.avatar;
        });
      } else {
        ctx.fillStyle = '#d97706';
        ctx.font = 'bold 120px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText((draft.name[0] || 'H').toUpperCase(), 256, 256);
      }

      const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!pngBlob) return;
      const rawBytes = new Uint8Array(await pngBlob.arrayBuffer());
      const embedded = embedCharaIntoPng(rawBytes, draft);
      if (!embedded) return;

      const slug = (draft.name || 'character').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      downloadBinaryFile(`${slug}.tavern-v2.png`, embedded, 'image/png');
      setFeedback(`Exported SillyTavern-compatible PNG Card (${slug}.tavern-v2.png).`);
    } catch {
      setValidationError('Could not encode PNG card. Try exporting as JSON instead.');
    }
  };

  return (
    <div className="h-full flex flex-col lg:flex-row min-h-0">
      {/* Left Library Column */}
      <div className="w-full lg:w-80 shrink-0 border-b lg:border-b-0 lg:border-r border-stone-200 dark:border-[#232834] bg-stone-50/70 dark:bg-[#101319] flex flex-col">
        <div className="p-4 border-b border-stone-200 dark:border-[#232834] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Character Cards ({characters.length})
            </h1>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-300 dark:border-[#2a3140] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#191e28] flex items-center gap-1 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import</span>
              </button>
              <button
                type="button"
                onClick={startNewCharacter}
                className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New</span>
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.png"
              onChange={handleImportFile}
              className="hidden"
              aria-label="Import Tavern Character Card V2 JSON or PNG"
            />
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter characters or tags..."
              aria-label="Filter characters"
              className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-white dark:bg-[#0c0e12] pl-8 pr-3 py-1.5 text-xs text-stone-900 dark:text-stone-100"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
          {filtered.map((card) => {
            const selected = !isCreatingNew && card.id === selectedId;
            return (
              <div
                key={card.id}
                className={`rounded-lg border p-2.5 transition-colors ${
                  selected
                    ? 'border-amber-500/40 bg-amber-500/10'
                    : 'border-transparent hover:bg-stone-200/60 dark:hover:bg-[#171c26]'
                }`}
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => selectForEdit(card)}
                    className="flex items-start gap-3 text-left min-w-0 flex-1"
                  >
                    <SafeImage
                      src={card.avatar}
                      alt={card.name}
                      fallbackLabel={card.name}
                      className="w-11 h-11 rounded-md shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                        {card.name}
                      </div>
                      <div className="text-xs text-stone-500 dark:text-stone-400 truncate">
                        {card.tagline}
                      </div>
                      <div className="text-[11px] text-stone-500 dark:text-stone-400 mt-1 truncate">
                        {card.tags.join(' · ') || 'No tags'}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenChat(card.id)}
                    aria-label={`Chat with ${card.name}`}
                    className="p-1.5 text-stone-500 hover:text-amber-600 dark:text-stone-400 dark:hover:text-amber-400 rounded hover:bg-stone-200/70 dark:hover:bg-[#222836]"
                    title="Open in Chat Studio"
                  >
                    <MessageSquare className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}

          {filtered.length === 0 && (
            <div className="p-6 text-center text-xs text-stone-500 dark:text-stone-400">
              No matching character cards.
            </div>
          )}
        </div>
      </div>

      {/* Right Card V2 Editor */}
      <div className="flex-1 overflow-y-auto p-6 bg-white dark:bg-[#0c0e12]">
        <form onSubmit={handleSubmit} className="max-w-3xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-200 dark:border-[#232834]">
            <div className="flex items-center gap-3.5">
              <SafeImage
                src={draft.avatar}
                alt={draft.name || 'New character'}
                fallbackLabel={draft.name || 'New'}
                className="w-14 h-14 rounded-lg border border-stone-200 dark:border-[#2a3140]"
              />
              <div>
                <h2 className="text-lg font-semibold text-stone-900 dark:text-stone-100">
                  {isCreatingNew ? 'Create Tavern Character Card V2' : draft.name}
                </h2>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Standard SillyTavern chara_card_v2 spec · Offline JSON & PNG metadata compatible
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {!isCreatingNew && (
                <>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-stone-300 dark:border-[#2a3140] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#191e28] flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>JSON V2</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPng}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-stone-300 dark:border-[#2a3140] text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-[#191e28] flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Tavern PNG</span>
                  </button>
                  {characters.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteCharacter(draft.id);
                        const next = characters.find((c) => c.id !== draft.id);
                        if (next) selectForEdit(next);
                      }}
                      aria-label={`Delete ${draft.name}`}
                      className="p-1.5 text-stone-500 hover:text-red-500 border border-stone-300 dark:border-[#2a3140] rounded-md"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </>
              )}
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-500 text-white whitespace-nowrap"
              >
                Save Character
              </button>
            </div>
          </div>

          {validationError && (
            <div role="alert" className="px-3.5 py-2.5 rounded-lg border border-red-500/40 bg-red-500/10 text-xs text-red-600 dark:text-red-300">
              {validationError}
            </div>
          )}

          {feedback && (
            <div className="px-3.5 py-2.5 rounded-lg border border-emerald-600/40 bg-emerald-600/10 text-xs text-emerald-700 dark:text-emerald-300">
              {feedback}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="card-name" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                Character Name *
              </label>
              <input
                id="card-name"
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder="e.g. Corvus Hale"
                className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
              />
            </div>

            <div>
              <label htmlFor="card-tagline" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                Subtitle / Role
              </label>
              <input
                id="card-tagline"
                type="text"
                value={draft.tagline}
                onChange={(e) => setDraft({ ...draft, tagline: e.target.value })}
                placeholder="e.g. Harbor Cartographer · Low Fantasy"
                className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="card-voice" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                Kokoro / Piper Voice ID
              </label>
              <input
                id="card-voice"
                type="text"
                value={draft.voiceId}
                onChange={(e) => setDraft({ ...draft, voiceId: e.target.value })}
                placeholder="af_bella, am_adam, bm_george..."
                className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-xs font-mono text-stone-900 dark:text-stone-100"
              />
            </div>

            <div>
              <label htmlFor="card-tags" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                Tags (comma-separated)
              </label>
              <input
                id="card-tags"
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="Mystery, Maritime, Slow-Burn"
                className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="card-desc" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Description (appearance, background, skills)
            </label>
            <textarea
              id="card-desc"
              rows={3}
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
              className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="card-personality" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                Personality Summary
              </label>
              <textarea
                id="card-personality"
                rows={3}
                value={draft.personality}
                onChange={(e) => setDraft({ ...draft, personality: e.target.value })}
                className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
              />
            </div>

            <div>
              <label htmlFor="card-scenario" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                Scenario
              </label>
              <textarea
                id="card-scenario"
                rows={3}
                value={draft.scenario}
                onChange={(e) => setDraft({ ...draft, scenario: e.target.value })}
                className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-sm text-stone-900 dark:text-stone-100"
              />
            </div>
          </div>

          <div>
            <label htmlFor="card-greeting" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              First Message (supports {'{{char}}'}, {'{{user}}'}, and *italics*) *
            </label>
            <textarea
              id="card-greeting"
              rows={4}
              value={draft.firstMessage}
              onChange={(e) => setDraft({ ...draft, firstMessage: e.target.value })}
              className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-sm text-stone-900 dark:text-stone-100 font-serif"
            />
          </div>

          <div>
            <label htmlFor="card-comfy" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              ComfyUI Visual Style Prefix (auto-prepended when illustrating scenes)
            </label>
            <input
              id="card-comfy"
              type="text"
              value={draft.comfyPromptPrefix}
              onChange={(e) => setDraft({ ...draft, comfyPromptPrefix: e.target.value })}
              className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-xs font-mono text-stone-900 dark:text-stone-100"
            />
          </div>

          <div>
            <label htmlFor="card-sysprompt" className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
              Character System Prompt Override
            </label>
            <textarea
              id="card-sysprompt"
              rows={2}
              value={draft.systemPrompt}
              onChange={(e) => setDraft({ ...draft, systemPrompt: e.target.value })}
              className="w-full rounded-md border border-stone-300 dark:border-[#2a3140] bg-stone-50 dark:bg-[#13161c] px-3 py-2 text-xs font-mono text-stone-900 dark:text-stone-100"
            />
          </div>
        </form>
      </div>
    </div>
  );
}
