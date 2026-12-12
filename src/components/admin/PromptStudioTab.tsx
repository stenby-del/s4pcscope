import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  History,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  X,
} from 'lucide-react';
import { createSystemPrompt, saveSystemPromptVersion } from '../../lib/firestoreData';
import type { PromptHistoryEntry, SystemPromptDoc } from '../../shared/types';

interface PromptStudioTabProps {
  prompts: SystemPromptDoc[];
  loading?: boolean;
  adminEmail: string;
  onPromptsChanged: (prompts: SystemPromptDoc[]) => void;
  onRestoreDefaults: () => Promise<void>;
}

const PROMPT_ORDER = ['global_persona', 'rfp_mapper', 'dependency_radar', 'narrative_builder'];

function toPromptId(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

function formatReadableError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  try {
    const parsed = JSON.parse(err.message) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    // Plain error message
  }
  return err.message || fallback;
}

export function PromptStudioTab({
  prompts,
  loading = false,
  adminEmail,
  onPromptsChanged,
  onRestoreDefaults,
}: PromptStudioTabProps) {
  const orderedPrompts = [...prompts].sort((a, b) => {
    const ai = PROMPT_ORDER.indexOf(a.id);
    const bi = PROMPT_ORDER.indexOf(b.id);
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  const [selectedId, setSelectedId] = useState<string>(orderedPrompts[0]?.id ?? 'global_persona');
  const [creatingNew, setCreatingNew] = useState(false);

  // Edit existing prompt draft
  const [nameDraft, setNameDraft] = useState('');
  const [descDraft, setDescDraft] = useState('');
  const [contentDraft, setContentDraft] = useState('');
  const [tempDraft, setTempDraft] = useState(0.2);

  // New prompt draft
  const [newName, setNewName] = useState('');
  const [newId, setNewId] = useState('');
  const [newIdEdited, setNewIdEdited] = useState(false);
  const [newDesc, setNewDesc] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newTemp, setNewTemp] = useState(0.2);

  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const selectedPrompt =
    orderedPrompts.find((p) => p.id === selectedId) ?? orderedPrompts[0] ?? null;

  const missingCoreDefaults = PROMPT_ORDER.some(
    (coreId) => !prompts.some((p) => p.id === coreId),
  );

  // Sync draft fields when switching prompts (do NOT wipe savedNotice when only version increments)
  useEffect(() => {
    if (selectedPrompt) {
      setNameDraft(selectedPrompt.name);
      setDescDraft(selectedPrompt.description);
      setContentDraft(selectedPrompt.content);
      setTempDraft(selectedPrompt.temperature);
    }
  }, [selectedPrompt?.id, selectedPrompt?.version]);

  const handleSelectPrompt = (id: string) => {
    setCreatingNew(false);
    setSelectedId(id);
    setSavedNotice(null);
    setErrorNotice(null);
  };

  const handleOpenNewPrompt = () => {
    setCreatingNew(true);
    setNewName('');
    setNewId('');
    setNewIdEdited(false);
    setNewDesc('');
    setNewContent('');
    setNewTemp(0.2);
    setSavedNotice(null);
    setErrorNotice(null);
  };

  const handleCreatePrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorNotice(null);
    setSavedNotice(null);

    const resolvedId = (newIdEdited ? newId : toPromptId(newName)).trim();
    if (!newName.trim() || !resolvedId || !newContent.trim()) {
      setErrorNotice('Prompt Name, Prompt ID, and Prompt Instructions are required.');
      return;
    }

    setSaving(true);
    try {
      const created = await createSystemPrompt({
        id: resolvedId,
        name: newName,
        description: newDesc,
        content: newContent,
        temperature: newTemp,
      });
      onPromptsChanged([...prompts, created]);
      setCreatingNew(false);
      setSelectedId(created.id);
      setSavedNotice(`Created system prompt "${created.name}" (Version 1).`);
    } catch (err) {
      setErrorNotice(formatReadableError(err, 'Failed to create system prompt.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveNewVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPrompt || !contentDraft.trim()) {
      setErrorNotice('Prompt instructions cannot be empty.');
      return;
    }
    setSaving(true);
    setSavedNotice(null);
    setErrorNotice(null);
    try {
      const updated = await saveSystemPromptVersion(
        selectedPrompt,
        contentDraft,
        tempDraft,
        adminEmail,
        { name: nameDraft, description: descDraft },
      );
      onPromptsChanged(prompts.map((p) => (p.id === updated.id ? updated : p)));
      setSavedNotice(`Saved Version ${updated.version}.`);
    } catch (err) {
      setErrorNotice(formatReadableError(err, 'Failed to save new prompt version.'));
    } finally {
      setSaving(false);
    }
  };

  const handleRollback = async (entry: PromptHistoryEntry) => {
    if (!selectedPrompt) return;
    setSaving(true);
    setSavedNotice(null);
    setErrorNotice(null);
    try {
      const updated = await saveSystemPromptVersion(
        selectedPrompt,
        entry.content,
        selectedPrompt.temperature,
        adminEmail,
      );
      onPromptsChanged(prompts.map((p) => (p.id === updated.id ? updated : p)));
      setHistoryOpen(false);
      setSavedNotice(
        `Rolled back to Version ${entry.version} content (saved as Version ${updated.version}).`,
      );
    } catch (err) {
      setErrorNotice(formatReadableError(err, 'Failed to roll back prompt version.'));
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreDefaultsClick = async () => {
    setRestoring(true);
    setErrorNotice(null);
    setSavedNotice(null);
    try {
      await onRestoreDefaults();
      setCreatingNew(false);
      setSavedNotice('Default system prompts restored.');
    } catch (err) {
      setErrorNotice(formatReadableError(err, 'Failed to restore default prompts.'));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      {/* Left Prompt Selector Sidebar */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 h-fit space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">System Prompts</h2>
          <button
            type="button"
            onClick={handleOpenNewPrompt}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Prompt</span>
          </button>
        </div>

        {missingCoreDefaults && !loading && (
          <button
            type="button"
            disabled={restoring}
            onClick={() => void handleRestoreDefaultsClick()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-60 transition-colors"
          >
            {restoring ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{restoring ? 'Loading Defaults...' : 'Load Default SAP Prompts'}</span>
          </button>
        )}

        {loading ? (
          <div className="space-y-2 py-2 animate-pulse">
            <div className="h-12 bg-slate-100 rounded-lg" />
            <div className="h-12 bg-slate-100 rounded-lg" />
            <div className="h-12 bg-slate-100 rounded-lg" />
          </div>
        ) : orderedPrompts.length === 0 ? (
          <p className="text-xs text-slate-500 py-3">
            No system prompts found yet. Load the 4 default SAP prompts above or click &ldquo;New
            Prompt&rdquo; to write one.
          </p>
        ) : (
          <ul className="space-y-1">
            {orderedPrompts.map((prompt) => {
              const active = !creatingNew && prompt.id === selectedPrompt?.id;
              return (
                <li key={prompt.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectPrompt(prompt.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">{prompt.name}</span>
                      <span
                        className={`text-[11px] font-mono tabular-nums ${
                          active ? 'text-slate-300' : 'text-slate-400'
                        }`}
                      >
                        v{prompt.version}
                      </span>
                    </div>
                    <p
                      className={`text-[11px] mt-0.5 line-clamp-2 ${
                        active ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {prompt.description}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      {/* Right Prompt Editor */}
      <section className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
        {errorNotice && (
          <div
            role="alert"
            className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorNotice}</span>
          </div>
        )}

        {savedNotice && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}

        {creatingNew ? (
          <form onSubmit={handleCreatePrompt} className="space-y-5">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">New System Prompt</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Write a new governed system prompt stored in Firestore with version tracking.
                </p>
              </div>
              <button
                type="button"
                aria-label="Cancel new prompt"
                onClick={() => setCreatingNew(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="new-prompt-name"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Prompt Name
                </label>
                <input
                  id="new-prompt-name"
                  type="text"
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    if (!newIdEdited) {
                      setNewId(toPromptId(e.target.value));
                    }
                  }}
                  placeholder="Clean Core Architecture Reviewer"
                  required
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="new-prompt-id"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Prompt ID
                </label>
                <input
                  id="new-prompt-id"
                  type="text"
                  value={newId}
                  onChange={(e) => {
                    setNewIdEdited(true);
                    setNewId(e.target.value);
                  }}
                  placeholder="clean_core_reviewer"
                  required
                  className="w-full px-3 py-2 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="new-prompt-desc"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Description
              </label>
              <input
                id="new-prompt-desc"
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Short summary of what this system prompt governs"
                className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="new-prompt-content"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Prompt Instructions
              </label>
              <textarea
                id="new-prompt-content"
                rows={10}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                required
                placeholder="Write the system prompt instructions..."
                className="w-full px-3.5 py-2.5 text-sm font-mono leading-relaxed text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="new-prompt-temperature"
                  className="text-xs font-medium text-slate-700"
                >
                  Generation Temperature
                </label>
                <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                  {newTemp.toFixed(2)}
                </span>
              </div>
              <input
                id="new-prompt-temperature"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={newTemp}
                onChange={(e) => setNewTemp(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setCreatingNew(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Creating...' : 'Create System Prompt'}</span>
              </button>
            </div>
          </form>
        ) : loading ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-8">
            <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
            <span>Loading system prompts...</span>
          </div>
        ) : !selectedPrompt ? (
          <div className="py-8 text-center space-y-4">
            <p className="text-sm text-slate-600">
              No system prompts are currently stored in Firestore.
            </p>
            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                disabled={restoring}
                onClick={() => void handleRestoreDefaultsClick()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{restoring ? 'Loading...' : 'Load Default SAP Prompts'}</span>
              </button>
              <button
                type="button"
                onClick={handleOpenNewPrompt}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Write Custom Prompt</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveNewVersion} className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs text-slate-500 font-mono">
                  {selectedPrompt.id} · Version {selectedPrompt.version}
                </div>
                <h2 className="text-lg font-semibold text-slate-900 mt-0.5">
                  {selectedPrompt.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <History className="w-3.5 h-3.5" />
                <span>
                  Version History (
                  <span className="font-mono tabular-nums">{selectedPrompt.history.length}</span>)
                </span>
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="prompt-name-editor"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Display Name
                </label>
                <input
                  id="prompt-name-editor"
                  type="text"
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="prompt-desc-editor"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Description
                </label>
                <input
                  id="prompt-desc-editor"
                  type="text"
                  value={descDraft}
                  onChange={(e) => setDescDraft(e.target.value)}
                  className="w-full px-3 py-2 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="prompt-content-editor"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Prompt Instructions
              </label>
              <textarea
                id="prompt-content-editor"
                rows={10}
                value={contentDraft}
                onChange={(e) => setContentDraft(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 text-sm font-mono leading-relaxed text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="prompt-temperature"
                  className="text-xs font-medium text-slate-700"
                >
                  Generation Temperature
                </label>
                <span className="text-xs font-mono tabular-nums font-semibold text-slate-900">
                  {tempDraft.toFixed(2)}
                </span>
              </div>
              <input
                id="prompt-temperature"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={tempDraft}
                onChange={(e) => setTempDraft(Number(e.target.value))}
                className="w-full accent-blue-700"
              />
              <div className="flex justify-between text-[11px] text-slate-400 mt-1">
                <span>0.00 (Strict &amp; Deterministic)</span>
                <span>1.00 (More Creative)</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save New Version'}</span>
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Version History Drawer */}
      {historyOpen && selectedPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="version-history-title"
          className="fixed inset-0 z-50 bg-slate-950/40 flex justify-end"
        >
          <div className="w-full max-w-lg bg-white h-full border-l border-slate-200 flex flex-col">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 id="version-history-title" className="text-base font-semibold text-slate-900">
                  Version History — {selectedPrompt.name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Current active version: v{selectedPrompt.version}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close version history drawer"
                onClick={() => setHistoryOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {selectedPrompt.history.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No previous versions yet. Saving changes creates a snapshot here for one-click
                  rollback.
                </p>
              ) : (
                selectedPrompt.history.map((entry) => (
                  <div
                    key={`${entry.version}-${entry.updatedAt}`}
                    className="border border-slate-200 rounded-lg p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs">
                        <span className="font-mono font-semibold text-slate-900">
                          Version {entry.version}
                        </span>
                        <span className="mx-1.5 text-slate-300" aria-hidden="true">·</span>
                        <span className="text-slate-500">{entry.updatedBy}</span>
                      </div>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleRollback(entry)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 rounded-md hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Rollback</span>
                      </button>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-400">
                      {new Date(entry.updatedAt).toLocaleString()}
                    </div>
                    <pre className="text-xs font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-md p-3 whitespace-pre-wrap max-h-40 overflow-y-auto">
                      {entry.content}
                    </pre>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
