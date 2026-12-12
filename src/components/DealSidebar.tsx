import React, { useEffect, useState } from 'react';
import { Briefcase, Check, Edit3, Plus, Trash2, X } from 'lucide-react';
import type { DealSpace } from '../shared/types';

interface DealSidebarProps {
  deals: DealSpace[];
  activeDeal: DealSpace | null;
  loading: boolean;
  onSelectDeal: (dealId: string) => void;
  onCreateDeal: (input: {
    clientName: string;
    industry: string;
    currentLandscape: string;
    strategicDrivers: string;
  }) => Promise<void>;
  onUpdateDeal: (
    dealId: string,
    updates: {
      clientName: string;
      industry: string;
      currentLandscape: string;
      strategicDrivers: string;
    },
  ) => Promise<void>;
  onDeleteDeal: (dealId: string) => Promise<void>;
}

export function DealSidebar({
  deals,
  activeDeal,
  loading,
  onSelectDeal,
  onCreateDeal,
  onUpdateDeal,
  onDeleteDeal,
}: DealSidebarProps) {
  const [showNewModal, setShowNewModal] = useState(false);
  const [editingContext, setEditingContext] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // New Deal form state
  const [newClientName, setNewClientName] = useState('');
  const [newIndustry, setNewIndustry] = useState('');
  const [newLandscape, setNewLandscape] = useState('');
  const [newDrivers, setNewDrivers] = useState('');

  // Inline Edit Context state
  const [editClientName, setEditClientName] = useState('');
  const [editIndustry, setEditIndustry] = useState('');
  const [editLandscape, setEditLandscape] = useState('');
  const [editDrivers, setEditDrivers] = useState('');

  useEffect(() => {
    if (activeDeal) {
      setEditClientName(activeDeal.clientName);
      setEditIndustry(activeDeal.industry);
      setEditLandscape(activeDeal.currentLandscape);
      setEditDrivers(activeDeal.strategicDrivers);
      setEditingContext(false);
    }
  }, [activeDeal?.id]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newClientName.trim() || !newIndustry.trim()) {
      setFormError('Client Name and Industry are required.');
      return;
    }
    setSaving(true);
    try {
      await onCreateDeal({
        clientName: newClientName.trim(),
        industry: newIndustry.trim(),
        currentLandscape: newLandscape.trim(),
        strategicDrivers: newDrivers.trim(),
      });
      setNewClientName('');
      setNewIndustry('');
      setNewLandscape('');
      setNewDrivers('');
      setShowNewModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create Deal Space.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveContext = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDeal) return;
    if (!editClientName.trim() || !editIndustry.trim()) return;
    setSaving(true);
    try {
      await onUpdateDeal(activeDeal.id, {
        clientName: editClientName.trim(),
        industry: editIndustry.trim(),
        currentLandscape: editLandscape.trim(),
        strategicDrivers: editDrivers.trim(),
      });
      setEditingContext(false);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteId) return;
    setSaving(true);
    try {
      await onDeleteDeal(confirmDeleteId);
      setConfirmDeleteId(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <aside className="w-full lg:w-72 shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Deal Spaces</h2>
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setShowNewModal(true);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Deal Space</span>
          </button>
        </div>

        {/* Active Deal Context Summary Card */}
        <div className="p-4 border-b border-slate-200 bg-slate-50/70">
          {loading ? (
            <div className="space-y-2 animate-pulse">
              <div className="h-4 bg-slate-200 rounded w-3/4" />
              <div className="h-3 bg-slate-200 rounded w-1/2" />
              <div className="h-12 bg-slate-200 rounded w-full mt-3" />
            </div>
          ) : activeDeal ? (
            editingContext ? (
              <form onSubmit={handleSaveContext} className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-900">Edit Deal Context</span>
                  <button
                    type="button"
                    aria-label="Cancel editing deal context"
                    onClick={() => setEditingContext(false)}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  value={editClientName}
                  onChange={(e) => setEditClientName(e.target.value)}
                  placeholder="Client Name"
                  aria-label="Client Name"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                  required
                />
                <input
                  type="text"
                  value={editIndustry}
                  onChange={(e) => setEditIndustry(e.target.value)}
                  placeholder="Industry"
                  aria-label="Industry"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                  required
                />
                <textarea
                  rows={2}
                  value={editLandscape}
                  onChange={(e) => setEditLandscape(e.target.value)}
                  placeholder="Current Landscape (e.g., ECC 6.0, Dynamics)"
                  aria-label="Current Landscape"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                />
                <textarea
                  rows={2}
                  value={editDrivers}
                  onChange={(e) => setEditDrivers(e.target.value)}
                  placeholder="Strategic Drivers"
                  aria-label="Strategic Drivers"
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                />
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingContext(false)}
                    className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-60"
                  >
                    <Check className="w-3 h-3" />
                    <span>Save</span>
                  </button>
                </div>
              </form>
            ) : (
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 truncate">
                      {activeDeal.clientName}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {activeDeal.industry} ·{' '}
                      <span className="font-mono tabular-nums">
                        {activeDeal.pinnedScopeItems.length}
                      </span>{' '}
                      pinned
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Edit deal context"
                    onClick={() => setEditingContext(true)}
                    className="p-1.5 text-slate-400 hover:text-slate-800 rounded-md hover:bg-slate-200/60 transition-colors shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <dl className="mt-3 space-y-2 text-xs">
                  <div>
                    <dt className="text-slate-400 font-medium">Current Landscape</dt>
                    <dd className="text-slate-700 mt-0.5 leading-relaxed">
                      {activeDeal.currentLandscape || 'Not specified'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400 font-medium">Strategic Drivers</dt>
                    <dd className="text-slate-700 mt-0.5 leading-relaxed">
                      {activeDeal.strategicDrivers || 'Not specified'}
                    </dd>
                  </div>
                </dl>
              </div>
            )
          ) : (
            <div className="text-center py-4">
              <Briefcase className="w-6 h-6 text-slate-300 mx-auto mb-2" />
              <p className="text-xs text-slate-500 mb-3">
                Create your first Deal Space to ground advisory analyses in client context.
              </p>
              <button
                type="button"
                onClick={() => setShowNewModal(true)}
                className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors"
              >
                Create Deal Space
              </button>
            </div>
          )}
        </div>

        {/* Deal Space Switcher List */}
        <div className="flex-1 overflow-y-auto p-3">
          {deals.length > 0 && (
            <div className="mb-3 px-1">
              <label htmlFor="deal-select" className="block text-xs font-medium text-slate-500 mb-1">
                Active Deal Switcher
              </label>
              <select
                id="deal-select"
                value={activeDeal?.id ?? ''}
                onChange={(e) => onSelectDeal(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs text-slate-800 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
              >
                {deals.map((deal) => (
                  <option key={deal.id} value={deal.id}>
                    {deal.clientName} ({deal.industry})
                  </option>
                ))}
              </select>
            </div>
          )}

          <ul className="space-y-1" aria-label="Your Deal Spaces">
            {deals.map((deal) => {
              const isSelected = deal.id === activeDeal?.id;
              return (
                <li key={deal.id} className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onSelectDeal(deal.id)}
                    className={`flex-1 min-w-0 text-left px-3 py-2 rounded-lg transition-colors ${
                      isSelected
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div className="text-xs font-medium truncate">{deal.clientName}</div>
                    <div
                      className={`text-[11px] truncate mt-0.5 ${
                        isSelected ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {deal.industry} ·{' '}
                      <span className="font-mono tabular-nums">
                        {deal.pinnedScopeItems.length}
                      </span>{' '}
                      items
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete deal ${deal.clientName}`}
                    onClick={() => setConfirmDeleteId(deal.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity rounded-md"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </aside>

      {/* New Deal Space Modal */}
      {showNewModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-deal-title"
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 id="new-deal-title" className="text-lg font-semibold text-slate-900">
                New Deal Space
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowNewModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="new-deal-client"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Client Name
                </label>
                <input
                  id="new-deal-client"
                  type="text"
                  value={newClientName}
                  onChange={(e) => setNewClientName(e.target.value)}
                  placeholder="Nordic Precision Manufacturing AB"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="new-deal-industry"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Industry
                </label>
                <input
                  id="new-deal-industry"
                  type="text"
                  value={newIndustry}
                  onChange={(e) => setNewIndustry(e.target.value)}
                  placeholder="Industrial Manufacturing"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="new-deal-landscape"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Current Landscape
                </label>
                <textarea
                  id="new-deal-landscape"
                  rows={2}
                  value={newLandscape}
                  onChange={(e) => setNewLandscape(e.target.value)}
                  placeholder="SAP ECC 6.0 (heavily customized), regional Dynamics NAV subsidiaries, Salesforce CRM"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="new-deal-drivers"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Strategic Drivers
                </label>
                <textarea
                  id="new-deal-drivers"
                  rows={3}
                  value={newDrivers}
                  onChange={(e) => setNewDrivers(e.target.value)}
                  placeholder="Harmonize global Order-to-Cash and Record-to-Report, eliminate Z-code technical debt via Clean Core, accelerate post-M&A plant onboarding."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                >
                  {saving ? 'Creating...' : 'Create Deal Space'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Deal Confirmation Modal */}
      {confirmDeleteId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-deal-title"
          className="fixed inset-0 z-50 bg-slate-950/40 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-sm p-6">
            <h2 id="delete-deal-title" className="text-base font-semibold text-slate-900 mb-2">
              Delete Deal Space
            </h2>
            <p className="text-sm text-slate-600 mb-5">
              This permanently removes the Deal Space and its pinned Scope Basket. This action
              cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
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
                {saving ? 'Deleting...' : 'Delete Deal'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
