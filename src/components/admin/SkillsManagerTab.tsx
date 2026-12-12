import React, { useRef, useState } from 'react';
import {
  Download,
  Edit3,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { createSkill, deleteSkill, updateSkill } from '../../lib/firestoreData';
import {
  DOC_TYPES,
  LOBS,
  SKILL_CATEGORIES,
  type AdvisorySkill,
  type SkillCategory,
} from '../../shared/types';
import { slugifySkillName } from '../../utils/sapUtils';

interface SkillsManagerTabProps {
  skills: AdvisorySkill[];
  onRefresh: () => Promise<void>;
}

export function SkillsManagerTab({ skills, onRefresh }: SkillsManagerTabProps) {
  const mdInputRef = useRef<HTMLInputElement | null>(null);
  const [editingSkill, setEditingSkill] = useState<AdvisorySkill | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<SkillCategory>('Advisory');
  const [defaultLobFilter, setDefaultLobFilter] = useState('');
  const [defaultDocTypeFilter, setDefaultDocTypeFilter] = useState('');
  const [instructions, setInstructions] = useState('');
  const [enabled, setEnabled] = useState(true);

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteSkill, setConfirmDeleteSkill] = useState<AdvisorySkill | null>(null);

  const openNewEditor = () => {
    setEditingSkill(null);
    setCreatingNew(true);
    setName('');
    setDescription('');
    setCategory('Advisory');
    setDefaultLobFilter('');
    setDefaultDocTypeFilter('');
    setInstructions('');
    setEnabled(true);
    setFormError(null);
  };

  const openEditEditor = (skill: AdvisorySkill) => {
    setCreatingNew(false);
    setEditingSkill(skill);
    setName(skill.name);
    setDescription(skill.description);
    setCategory(skill.category);
    setDefaultLobFilter(skill.defaultLobFilter);
    setDefaultDocTypeFilter(skill.defaultDocTypeFilter);
    setInstructions(skill.instructions);
    setEnabled(skill.enabled);
    setFormError(null);
  };

  const closeEditor = () => {
    setCreatingNew(false);
    setEditingSkill(null);
    setFormError(null);
  };

  const handleToggleEnabled = async (skill: AdvisorySkill) => {
    await updateSkill(skill.id, { enabled: !skill.enabled });
    await onRefresh();
  };

  const handleSaveSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Skill name is required.');
      return;
    }
    if (!instructions.trim()) {
      setFormError('SKILL.md Markdown instructions are required.');
      return;
    }

    setSaving(true);
    try {
      if (editingSkill) {
        await updateSkill(editingSkill.id, {
          name,
          description,
          category,
          defaultLobFilter,
          defaultDocTypeFilter,
          instructions,
          enabled,
        });
      } else {
        await createSkill({
          name,
          description,
          category,
          defaultLobFilter,
          defaultDocTypeFilter,
          instructions,
          enabled,
        });
      }
      await onRefresh();
      closeEditor();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save skill.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteSkill) return;
    setSaving(true);
    try {
      await deleteSkill(confirmDeleteSkill.id);
      setConfirmDeleteSkill(null);
      if (editingSkill?.id === confirmDeleteSkill.id) {
        closeEditor();
      }
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleImportMd = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setInstructions(text.slice(0, 30000));
    e.target.value = '';
  };

  const handleExportMd = () => {
    const slug = slugifySkillName(name || 'skill');
    const header = [
      '---',
      `name: ${name || 'Untitled Skill'}`,
      `slug: ${slug}`,
      `category: ${category}`,
      `description: ${description}`,
      '---',
      '',
    ].join('\n');
    const blob = new Blob([`${header}${instructions}`], {
      type: 'text/markdown;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slug}.SKILL.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const showEditor = creatingNew || editingSkill !== null;

  return (
    <div className="space-y-6">
      {!showEditor ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Advisory Skills Manager
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Author, enable, and govern Markdown-based advisory skills exposed in the Consultant
                Workbench Skills Launcher.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewEditor}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Skill</span>
            </button>
          </div>

          <div className="divide-y divide-slate-200">
            {skills.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                No advisory skills configured yet. Click &ldquo;New Skill&rdquo; to create one.
              </div>
            ) : (
              skills.map((skill) => (
                <div
                  key={skill.id}
                  className="p-5 flex flex-wrap items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>{skill.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-[11px]">{skill.slug}</span>
                      {skill.defaultLobFilter && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>LOB: {skill.defaultLobFilter}</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 mt-0.5">{skill.name}</h3>
                    <p className="text-xs text-slate-600 mt-1 max-w-2xl">{skill.description}</p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={skill.enabled}
                      aria-label={`Toggle ${skill.name} enabled`}
                      onClick={() => void handleToggleEnabled(skill)}
                      className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                        skill.enabled
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                          : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      <span>{skill.enabled ? 'Enabled' : 'Disabled'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditEditor(skill)}
                      aria-label={`Edit skill ${skill.name}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSkill(skill)}
                      aria-label={`Delete skill ${skill.name}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-200 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {editingSkill ? `Edit Skill: ${editingSkill.name}` : 'Create New Skill'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Slug: <span className="font-mono">{slugifySkillName(name || 'new-skill')}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={closeEditor}
              aria-label="Close skill editor"
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {formError && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {formError}
            </div>
          )}

          <form onSubmit={handleSaveSkill} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="skill-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Skill Name
                </label>
                <input
                  id="skill-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Clean Core Gap Challenger"
                  required
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label htmlFor="skill-category" className="block text-xs font-medium text-slate-700 mb-1">
                  Category
                </label>
                <select
                  id="skill-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as SkillCategory)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  {SKILL_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="skill-desc" className="block text-xs font-medium text-slate-700 mb-1">
                Description
              </label>
              <input
                id="skill-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short summary shown to consultants on the Skills Launcher card"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              />
            </div>

            <div className="grid sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="skill-default-lob" className="block text-xs font-medium text-slate-700 mb-1">
                  Default LOB Filter (Optional)
                </label>
                <select
                  id="skill-default-lob"
                  value={defaultLobFilter}
                  onChange={(e) => setDefaultLobFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="">None (All LOBs)</option>
                  {LOBS.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="skill-default-doctype" className="block text-xs font-medium text-slate-700 mb-1">
                  Default Doc Type Filter (Optional)
                </label>
                <select
                  id="skill-default-doctype"
                  value={defaultDocTypeFilter}
                  onChange={(e) => setDefaultDocTypeFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                >
                  <option value="">None (All Types)</option>
                  {DOC_TYPES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end pb-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => setEnabled(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span>Enabled for Consultants</span>
                </label>
              </div>
            </div>

            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="skill-instructions"
                  className="text-xs font-medium text-slate-700"
                >
                  Markdown Instructions (SKILL.md)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={mdInputRef}
                    type="file"
                    accept=".md,.txt"
                    onChange={(e) => void handleImportMd(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => mdInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import .md</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportMd}
                    disabled={!instructions.trim()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export .md</span>
                  </button>
                </div>
              </div>
              <textarea
                id="skill-instructions"
                rows={12}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                required
                placeholder="Write detailed Markdown instructions for how Gemini should execute this SAP advisory skill..."
                className="w-full px-3.5 py-2.5 text-sm font-mono leading-relaxed text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={closeEditor}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save Skill'}</span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Delete Skill Confirmation Modal */}
      {confirmDeleteSkill && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-skill-title"
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-6">
            <h3 id="delete-skill-title" className="text-base font-semibold text-slate-900 mb-2">
              Delete Skill
            </h3>
            <p className="text-sm text-slate-600 mb-5">
              Permanently delete <strong>{confirmDeleteSkill.name}</strong>? Consultants will no
              longer be able to launch this skill.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteSkill(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmDelete()}
                className="px-3.5 py-2 text-xs font-medium text-white bg-red-600 rounded-lg hover:bg-red-700 disabled:opacity-60"
              >
                {saving ? 'Deleting...' : 'Delete Skill'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
