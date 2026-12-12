import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pin,
  Plus,
  Trash2,
} from 'lucide-react';
import { FIT_RATINGS, type DealSpace, type PinnedScopeItem } from '../shared/types';
import { scopeBasketToCsv } from '../utils/sapUtils';

interface ScopeBasketDrawerProps {
  deal: DealSpace | null;
  open: boolean;
  onToggle: () => void;
  onUpdatePinnedItems: (items: PinnedScopeItem[]) => Promise<void>;
}

function triggerCsvDownload(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function ScopeBasketDrawer({
  deal,
  open,
  onToggle,
  onUpdatePinnedItems,
}: ScopeBasketDrawerProps) {
  const [newId, setNewId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newFit, setNewFit] = useState<string>('Standard');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [titleDraft, setTitleDraft] = useState('');
  const [fitDraft, setFitDraft] = useState('Standard');

  const items = deal?.pinnedScopeItems ?? [];

  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deal) return;
    const cleanId = newId.trim().toUpperCase().slice(0, 32);
    if (!cleanId) return;
    if (items.some((i) => i.id.toUpperCase() === cleanId)) {
      setNewId('');
      return;
    }

    const updated: PinnedScopeItem[] = [
      ...items,
      {
        id: cleanId,
        title: newTitle.trim().slice(0, 200),
        fit: newFit,
        notes: '',
      },
    ];
    await onUpdatePinnedItems(updated);
    setNewId('');
    setNewTitle('');
  };

  const handleRemove = async (id: string) => {
    if (!deal) return;
    await onUpdatePinnedItems(items.filter((i) => i.id !== id));
  };

  const startEditingItem = (item: PinnedScopeItem) => {
    setEditingNoteId(item.id);
    setTitleDraft(item.title);
    setFitDraft(item.fit || 'Standard');
    setNoteDraft(item.notes);
  };

  const saveEditingItem = async (id: string) => {
    if (!deal) return;
    const updated = items.map((item) =>
      item.id === id
        ? {
            ...item,
            title: titleDraft.trim().slice(0, 200),
            fit: fitDraft,
            notes: noteDraft.trim().slice(0, 1000),
          }
        : item,
    );
    await onUpdatePinnedItems(updated);
    setEditingNoteId(null);
  };

  const handleExportCsv = () => {
    if (!deal || items.length === 0) return;
    const csv = scopeBasketToCsv(deal.clientName, items);
    const safeClient = deal.clientName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'deal';
    triggerCsvDownload(`${safeClient}-scope-basket.csv`, csv);
  };

  if (!open) {
    return (
      <aside className="hidden lg:flex flex-col items-center w-12 shrink-0 bg-white border-l border-slate-200 py-4 gap-3">
        <button
          type="button"
          onClick={onToggle}
          aria-label="Expand Pinned Scope Basket"
          className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="flex flex-col items-center gap-1 text-slate-500">
          <Pin className="w-4 h-4" />
          <span className="text-xs font-mono tabular-nums font-medium text-slate-900">
            {items.length}
          </span>
        </div>
      </aside>
    );
  }

  return (
    <aside className="w-full lg:w-80 shrink-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col">
      <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 truncate">
            Pinned Scope Basket
          </h2>
          <p className="text-xs text-slate-500">
            <span className="font-mono tabular-nums">{items.length}</span> Scope Item
            {items.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!deal || items.length === 0}
            aria-label="Export Scope Basket to CSV"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={onToggle}
            aria-label="Collapse Pinned Scope Basket"
            className="hidden lg:inline-flex p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Quick Add Form */}
      {deal && (
        <form onSubmit={handleAddManual} className="p-3 border-b border-slate-200 bg-slate-50/70 space-y-2">
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              value={newId}
              onChange={(e) => setNewId(e.target.value)}
              placeholder="ID (e.g. BD9)"
              aria-label="Scope Item ID"
              maxLength={32}
              className="col-span-1 px-2.5 py-1.5 text-xs font-mono uppercase bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
            />
            <select
              value={newFit}
              onChange={(e) => setNewFit(e.target.value)}
              aria-label="Fit Rating"
              className="col-span-2 px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
            >
              {FIT_RATINGS.map((fit) => (
                <option key={fit} value={fit}>
                  Fit: {fit}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Optional title (e.g. Sell from Stock)"
              aria-label="Scope Item Title"
              maxLength={200}
              className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              aria-label="Pin Scope Item"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Pin</span>
            </button>
          </div>
        </form>
      )}

      {/* Pinned List */}
      <div className="flex-1 overflow-y-auto p-3">
        {!deal ? (
          <p className="text-xs text-slate-500 text-center py-8">
            Select or create a Deal Space to manage pinned Scope Items.
          </p>
        ) : items.length === 0 ? (
          <div className="text-center py-8 px-3">
            <Pin className="w-5 h-5 text-slate-300 mx-auto mb-2" />
            <p className="text-xs text-slate-500 leading-relaxed">
              No Scope Items pinned yet. Pin detected IDs directly from advisory outputs or add one
              above.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200">
            {items.map((item) => {
              const isEditing = editingNoteId === item.id;
              return (
                <li key={item.id} className="py-3 first:pt-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-900">
                          {item.id}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-xs text-slate-600">{item.fit || 'Standard'}</span>
                      </div>
                      {item.title && !isEditing && (
                        <p className="text-xs font-medium text-slate-800 mt-0.5">{item.title}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`Remove ${item.id} from scope basket`}
                      onClick={() => void handleRemove(item.id)}
                      className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isEditing ? (
                    <div className="mt-2 space-y-2">
                      <input
                        type="text"
                        value={titleDraft}
                        onChange={(e) => setTitleDraft(e.target.value)}
                        placeholder="Scope item title"
                        aria-label={`Title for ${item.id}`}
                        className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                      />
                      <select
                        value={fitDraft}
                        onChange={(e) => setFitDraft(e.target.value)}
                        aria-label={`Fit rating for ${item.id}`}
                        className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                      >
                        {FIT_RATINGS.map((fit) => (
                          <option key={fit} value={fit}>
                            {fit}
                          </option>
                        ))}
                      </select>
                      <textarea
                        rows={2}
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="Add pre-sales notes, risks, or discovery follow-ups..."
                        aria-label={`Notes for ${item.id}`}
                        className="w-full px-2 py-1 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingNoteId(null)}
                          className="px-2 py-1 text-xs text-slate-600 hover:text-slate-900"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveEditingItem(item.id)}
                          className="px-2.5 py-1 text-xs font-medium text-white bg-blue-700 rounded-md hover:bg-blue-800"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1.5">
                      {item.notes ? (
                        <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">
                          {item.notes}
                        </p>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => startEditingItem(item)}
                        className="mt-1 text-[11px] font-medium text-blue-700 hover:text-blue-800"
                      >
                        {item.notes || item.title ? 'Edit details & notes' : '+ Add title / notes'}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
}
