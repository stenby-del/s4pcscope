import React, { useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Layers,
  Loader2,
  MessageSquare,
  Pin,
  Radar,
  Send,
  Wrench,
} from 'lucide-react';
import { executeWorkbench } from '../lib/api';
import {
  DOC_TYPES,
  EXECUTIVE_PERSONAS,
  LOBS,
  type AdvisorySkill,
  type Citation,
  type DealSpace,
  type ExecutivePersona,
  type PinnedScopeItem,
  type WorkbenchExecution,
} from '../shared/types';
import { extractScopeItemIds, parseMarkdownTablesToCsv } from '../utils/sapUtils';

type ActiveToolKey = 'rfp_mapper' | 'dependency_radar' | 'narrative_builder' | 'chat' | 'skills';

interface AdvisoryWorkbenchProps {
  deal: DealSpace | null;
  skills: AdvisorySkill[];
  executions: WorkbenchExecution[];
  readyDocCount: number;
  onPinScopeItem: (item: PinnedScopeItem) => Promise<void>;
  onExecutionCreated: (execution: WorkbenchExecution) => void;
}

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

interface OutputView {
  title: string;
  text: string;
  citations: Citation[];
  createdAt?: string;
}

export function AdvisoryWorkbench({
  deal,
  skills,
  executions,
  readyDocCount,
  onPinScopeItem,
  onExecutionCreated,
}: AdvisoryWorkbenchProps) {
  const [activeMode, setActiveMode] = useState<ActiveToolKey>('rfp_mapper');
  const [selectedSkillId, setSelectedSkillId] = useState<string | null>(null);

  // Inputs per mode
  const [rfpInput, setRfpInput] = useState('');
  const [radarInput, setRadarInput] = useState('');
  const [narrativePersona, setNarrativePersona] = useState<ExecutivePersona>('CFO');
  const [narrativeInput, setNarrativeInput] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [chatLob, setChatLob] = useState('');
  const [chatDocType, setChatDocType] = useState('');
  const [skillInput, setSkillInput] = useState('');
  const [skillLobOverride, setSkillLobOverride] = useState('');
  const [skillDocTypeOverride, setSkillDocTypeOverride] = useState('');

  // Execution state
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<OutputView | null>(null);
  const [citationsOpen, setCitationsOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [manualPinId, setManualPinId] = useState('');
  const [pinningId, setPinningId] = useState<string | null>(null);

  const selectedSkill = useMemo(
    () => skills.find((s) => s.id === selectedSkillId) ?? null,
    [skills, selectedSkillId],
  );

  const pinnedIdsSet = useMemo(
    () => new Set((deal?.pinnedScopeItems ?? []).map((item) => item.id.toUpperCase())),
    [deal?.pinnedScopeItems],
  );

  const detectedScopeIds = useMemo(
    () => (output?.text ? extractScopeItemIds(output.text) : []),
    [output?.text],
  );

  const exportableTableCsv = useMemo(
    () => (output?.text ? parseMarkdownTablesToCsv(output.text) : null),
    [output?.text],
  );

  const runExecution = async (params: {
    mode: 'tool' | 'skill' | 'chat';
    targetId: string;
    label: string;
    userInput: string;
    filters?: { lob?: string; docType?: string };
    extraParams?: Record<string, string>;
  }) => {
    if (!deal) {
      setError('Select or create a Deal Space in the left sidebar first.');
      return;
    }
    if (!params.userInput.trim()) {
      setError('Provide input text or pin Scope Items before running an analysis.');
      return;
    }

    setError(null);
    setRunning(true);
    try {
      const response = await executeWorkbench({
        dealId: deal.id,
        mode: params.mode,
        targetId: params.targetId,
        userInput: params.userInput.trim(),
        filters: params.filters,
        extraParams: params.extraParams,
      });

      const createdAt = new Date().toISOString();
      setOutput({
        title: params.label,
        text: response.text,
        citations: response.citations,
        createdAt,
      });
      setCitationsOpen(response.citations.length > 0);

      onExecutionCreated({
        id: response.executionId || `local_${Date.now()}`,
        dealId: deal.id,
        userId: deal.userId,
        toolOrSkillName: params.label,
        userInput: params.userInput.trim(),
        outputText: response.text,
        citations: response.citations,
        createdAt,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleQuickPin = async (code: string) => {
    if (!deal) return;
    const normalized = code.trim().toUpperCase().slice(0, 32);
    if (!normalized || pinnedIdsSet.has(normalized)) return;
    setPinningId(normalized);
    try {
      await onPinScopeItem({
        id: normalized,
        title: '',
        fit: 'Standard',
        notes: output ? `Pinned from ${output.title}` : '',
      });
    } finally {
      setPinningId(null);
    }
  };

  const handleManualPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualPinId.trim()) return;
    await handleQuickPin(manualPinId);
    setManualPinId('');
  };

  const handleAnalyzePinnedScope = () => {
    if (!deal || deal.pinnedScopeItems.length === 0) {
      setError('Pin at least one Scope Item to the active Deal Space first.');
      return;
    }
    const list = deal.pinnedScopeItems
      .map((i) => `${i.id}${i.title ? ` (${i.title})` : ''} [${i.fit || 'Standard'}]`)
      .join(', ');
    void runExecution({
      mode: 'tool',
      targetId: 'dependency_radar',
      label: 'Dependency & Complexity Radar',
      userInput: `Analyze the following pinned Scope Items for ${deal.clientName}: ${list}`,
    });
  };

  const handleGenerateNarrative = () => {
    const pinnedText =
      deal && deal.pinnedScopeItems.length > 0
        ? `Pinned Scope Items: ${deal.pinnedScopeItems
            .map((i) => `${i.id}${i.title ? ` - ${i.title}` : ''}`)
            .join(', ')}.`
        : '';
    const promptBody = [pinnedText, narrativeInput.trim()].filter(Boolean).join('\n\n');
    if (!promptBody) {
      setError('Pin Scope Items to your Deal Space or enter custom scope focus points.');
      return;
    }
    void runExecution({
      mode: 'tool',
      targetId: 'narrative_builder',
      label: `Executive Narrative (${narrativePersona})`,
      userInput: promptBody,
      extraParams: { 'Target Executive Persona': narrativePersona },
    });
  };

  const modeTabs: Array<{
    key: ActiveToolKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'rfp_mapper', label: 'RFP-to-Scope Mapper', icon: FileSpreadsheet },
    { key: 'dependency_radar', label: 'Dependency Radar', icon: Radar },
    { key: 'narrative_builder', label: 'Executive Narrative', icon: FileText },
    { key: 'chat', label: 'Ask the Library', icon: MessageSquare },
    { key: 'skills', label: `Skills (${skills.length})`, icon: Wrench },
  ];

  return (
    <main className="flex-1 min-w-0 overflow-y-auto bg-slate-50">
      <div className="max-w-5xl mx-auto px-6 py-6 space-y-6">
        {/* Workbench Header Bar */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              Phase 1 Advisory Workbench
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              {deal ? (
                <>
                  Active Deal: <span className="font-medium text-slate-800">{deal.clientName}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{deal.industry}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                </>
              ) : (
                <>No active Deal Space selected · </>
              )}
              <span className="font-mono tabular-nums">{readyDocCount}</span> indexed SAP reference
              {readyDocCount === 1 ? ' document' : ' documents'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowHistory((prev) => !prev)}
            aria-expanded={showHistory}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <History className="w-3.5 h-3.5" />
            <span>
              Run History (<span className="font-mono tabular-nums">{executions.length}</span>)
            </span>
          </button>
        </div>

        {/* Collapsible Recent Execution History */}
        {showHistory && (
          <section
            aria-label="Recent execution history"
            className="bg-white border border-slate-200 rounded-xl p-4"
          >
            <h2 className="text-xs font-semibold text-slate-900 mb-3">
              Recent Runs for {deal?.clientName || 'Active Deal'}
            </h2>
            {executions.length === 0 ? (
              <p className="text-xs text-slate-500">No executions saved for this Deal Space yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {executions.map((exec) => (
                  <button
                    key={exec.id}
                    type="button"
                    onClick={() => {
                      setOutput({
                        title: exec.toolOrSkillName,
                        text: exec.outputText,
                        citations: exec.citations,
                        createdAt: exec.createdAt,
                      });
                      setCitationsOpen(exec.citations.length > 0);
                      setShowHistory(false);
                    }}
                    className="w-full text-left py-2.5 px-2 hover:bg-slate-50 rounded-md transition-colors flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 truncate">
                        {exec.toolOrSkillName}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {exec.userInput}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                      {new Date(exec.createdAt).toLocaleDateString()}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Mode Switcher */}
        <div
          role="tablist"
          aria-label="Advisory Workbench tools"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200"
        >
          {modeTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeMode === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveMode(tab.key);
                  setError(null);
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-blue-700 text-blue-700 bg-white'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Active Tool Panel */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          {error && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Mode 1: RFP-to-Scope Mapper */}
          {activeMode === 'rfp_mapper' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  RFP-to-Scope Mapper
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Paste client RFP requirements, process pain points, or workshop notes to generate
                  a structured SAP Scope Item fit matrix and executive risk summary.
                </p>
              </div>
              <div>
                <label htmlFor="rfp-textarea" className="sr-only">
                  Client RFP Requirements
                </label>
                <textarea
                  id="rfp-textarea"
                  rows={6}
                  value={rfpInput}
                  onChange={(e) => setRfpInput(e.target.value)}
                  placeholder="Example:&#10;1. Standard order-to-cash with credit check, warehouse picking, and automated billing.&#10;2. Intercompany stock transfers across EU legal entities with transfer pricing.&#10;3. Three-way invoice matching for direct raw material purchase orders."
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs text-slate-400">
                  Outputs Markdown table + Clean Core rationale
                </span>
                <button
                  type="button"
                  disabled={running || !deal}
                  onClick={() =>
                    void runExecution({
                      mode: 'tool',
                      targetId: 'rfp_mapper',
                      label: 'RFP-to-Scope Mapper',
                      userInput: rfpInput,
                    })
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {running ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                  )}
                  <span>{running ? 'Mapping Scope...' : 'Map to SAP Scope'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Mode 2: Dependency & Complexity Radar */}
          {activeMode === 'dependency_radar' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Dependency &amp; Complexity Radar
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Identify mandatory prerequisite Scope Items, BTP side-by-side flags,
                    Communication Arrangements, and heavy Set-Up Instructions.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={running || !deal || deal.pinnedScopeItems.length === 0}
                  onClick={handleAnalyzePinnedScope}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-900 bg-slate-100 border border-slate-300 rounded-lg hover:bg-slate-200 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>
                    Analyze My Pinned Scope (
                    <span className="font-mono tabular-nums">
                      {deal?.pinnedScopeItems.length ?? 0}
                    </span>
                    )
                  </span>
                </button>
              </div>

              <div>
                <label htmlFor="radar-textarea" className="sr-only">
                  Capability or Scope Item IDs to analyze
                </label>
                <textarea
                  id="radar-textarea"
                  rows={4}
                  value={radarInput}
                  onChange={(e) => setRadarInput(e.target.value)}
                  placeholder="Enter specific Scope Item IDs (e.g., BD9, J45, 1GA) or describe a target capability such as Make-to-Order manufacturing with external MES integration..."
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={running || !deal}
                  onClick={() =>
                    void runExecution({
                      mode: 'tool',
                      targetId: 'dependency_radar',
                      label: 'Dependency & Complexity Radar',
                      userInput: radarInput,
                    })
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {running ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Radar className="w-3.5 h-3.5" />
                  )}
                  <span>{running ? 'Analyzing...' : 'Run Dependency Radar'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Mode 3: Executive Narrative Builder */}
          {activeMode === 'narrative_builder' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Executive Narrative Builder
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Translate pinned Scope Items or target capabilities into a board-ready business
                  narrative tailored to the client&apos;s industry and executive sponsor.
                </p>
              </div>

              <div>
                <span className="block text-xs font-medium text-slate-700 mb-2">
                  Target Executive Persona
                </span>
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {EXECUTIVE_PERSONAS.map((persona) => (
                    <button
                      key={persona}
                      type="button"
                      onClick={() => setNarrativePersona(persona)}
                      className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        narrativePersona === persona
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {persona}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="narrative-textarea" className="block text-xs font-medium text-slate-700 mb-1.5">
                  Additional Business Themes or Custom Scope (optional if Scope Items are pinned)
                </label>
                <textarea
                  id="narrative-textarea"
                  rows={4}
                  value={narrativeInput}
                  onChange={(e) => setNarrativeInput(e.target.value)}
                  placeholder="Optional: Add specific KPI goals, board concerns, timeline targets, or additional Scope Item IDs..."
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <span className="text-xs text-slate-500">
                  Automatically includes{' '}
                  <span className="font-mono tabular-nums font-medium text-slate-800">
                    {deal?.pinnedScopeItems.length ?? 0}
                  </span>{' '}
                  pinned Scope Items
                </span>
                <button
                  type="button"
                  disabled={running || !deal}
                  onClick={handleGenerateNarrative}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {running ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileText className="w-3.5 h-3.5" />
                  )}
                  <span>{running ? 'Drafting Narrative...' : `Generate ${narrativePersona} Narrative`}</span>
                </button>
              </div>
            </div>
          )}

          {/* Mode 4: Ask the Library (Chat) */}
          {activeMode === 'chat' && (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Ask the SAP Library
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Query indexed SAP Best Practices Scope Items with optional Line of Business and
                  Document Type metadata filters.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="chat-lob-filter" className="block text-xs font-medium text-slate-700 mb-1">
                    Line of Business Filter
                  </label>
                  <select
                    id="chat-lob-filter"
                    value={chatLob}
                    onChange={(e) => setChatLob(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="">All Lines of Business</option>
                    {LOBS.map((lob) => (
                      <option key={lob} value={lob}>
                        {lob}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="chat-doctype-filter" className="block text-xs font-medium text-slate-700 mb-1">
                    Document Type Filter
                  </label>
                  <select
                    id="chat-doctype-filter"
                    value={chatDocType}
                    onChange={(e) => setChatDocType(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    <option value="">All Document Types</option>
                    {DOC_TYPES.map((dt) => (
                      <option key={dt.value} value={dt.value}>
                        {dt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="chat-question" className="sr-only">
                  Ask a question about SAP S/4HANA Public Cloud
                </label>
                <textarea
                  id="chat-question"
                  rows={3}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask about scope item capabilities, configuration boundaries, prerequisites, or release 2608 features..."
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={running || !deal}
                  onClick={() =>
                    void runExecution({
                      mode: 'chat',
                      targetId: 'ask_library',
                      label: 'Ask the Library',
                      userInput: chatInput,
                      filters: {
                        lob: chatLob || undefined,
                        docType: chatDocType || undefined,
                      },
                    })
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {running ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>{running ? 'Searching Library...' : 'Ask Library'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Mode 5: Skills Launcher */}
          {activeMode === 'skills' && (
            <div className="space-y-5">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Advisory Skills Launcher
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Select a governed advisory skill authored by your practice administrators.
                </p>
              </div>

              {skills.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  No enabled skills are currently available. Administrators can create or enable
                  skills in the Admin Portal.
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  {skills.map((skill) => {
                    const isSelected = skill.id === selectedSkillId;
                    return (
                      <button
                        key={skill.id}
                        type="button"
                        onClick={() => {
                          setSelectedSkillId(skill.id);
                          setSkillLobOverride(skill.defaultLobFilter || '');
                          setSkillDocTypeOverride(skill.defaultDocTypeFilter || '');
                          setError(null);
                        }}
                        className={`text-left p-4 rounded-xl border transition-colors ${
                          isSelected
                            ? 'border-blue-700 bg-blue-50/40'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                        }`}
                      >
                        <div className="text-xs text-slate-500 mb-1">
                          <span>{skill.category}</span>
                          {skill.defaultLobFilter && (
                            <>
                              <span className="mx-1.5" aria-hidden="true">·</span>
                              <span>{skill.defaultLobFilter}</span>
                            </>
                          )}
                        </div>
                        <div className="text-sm font-semibold text-slate-900">{skill.name}</div>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed line-clamp-2">
                          {skill.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedSkill && (
                <div className="pt-4 border-t border-slate-200 space-y-4">
                  <div>
                    <div className="text-xs text-slate-500">
                      {selectedSkill.category}
                      {selectedSkill.defaultDocTypeFilter
                        ? ` · Default filter: ${selectedSkill.defaultDocTypeFilter}`
                        : ''}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 mt-0.5">
                      Run: {selectedSkill.name}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">{selectedSkill.description}</p>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="skill-lob" className="block text-xs font-medium text-slate-700 mb-1">
                        Line of Business Override
                      </label>
                      <select
                        id="skill-lob"
                        value={skillLobOverride}
                        onChange={(e) => setSkillLobOverride(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      >
                        <option value="">All Lines of Business</option>
                        {LOBS.map((lob) => (
                          <option key={lob} value={lob}>
                            {lob}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="skill-doctype" className="block text-xs font-medium text-slate-700 mb-1">
                        Document Type Override
                      </label>
                      <select
                        id="skill-doctype"
                        value={skillDocTypeOverride}
                        onChange={(e) => setSkillDocTypeOverride(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-blue-600"
                      >
                        <option value="">All Document Types</option>
                        {DOC_TYPES.map((dt) => (
                          <option key={dt.value} value={dt.value}>
                            {dt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="skill-input" className="sr-only">
                      Skill Input
                    </label>
                    <textarea
                      id="skill-input"
                      rows={4}
                      value={skillInput}
                      onChange={(e) => setSkillInput(e.target.value)}
                      placeholder={`Provide the requirement, Scope Item ID, or scenario for ${selectedSkill.name}...`}
                      className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={running || !deal}
                      onClick={() =>
                        void runExecution({
                          mode: 'skill',
                          targetId: selectedSkill.id,
                          label: selectedSkill.name,
                          userInput: skillInput,
                          filters: {
                            lob: skillLobOverride || undefined,
                            docType: skillDocTypeOverride || undefined,
                          },
                        })
                      }
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      {running ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wrench className="w-3.5 h-3.5" />
                      )}
                      <span>{running ? 'Running Skill...' : `Run ${selectedSkill.name}`}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Output Area */}
        {output && (
          <section
            aria-label="Advisory output"
            className="bg-white border border-slate-200 rounded-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">{output.title}</h2>
                {output.createdAt && (
                  <p className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                    Generated {new Date(output.createdAt).toLocaleString()}
                  </p>
                )}
              </div>

              {exportableTableCsv && (
                <button
                  type="button"
                  onClick={() =>
                    downloadCsv(
                      `${(deal?.clientName || 'sap-scope')
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')}-rfp-mapping.csv`,
                      exportableTableCsv,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Table to CSV</span>
                </button>
              )}
            </div>

            {/* Detected Scope Items Quick Pin Bar */}
            {deal && (
              <div className="px-6 py-3 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-slate-600 flex items-center gap-1.5">
                    <Pin className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      {detectedScopeIds.length > 0
                        ? 'Detected Scope Items:'
                        : 'Pin Scope Item to Deal:'}
                    </span>
                  </span>
                  {detectedScopeIds.map((code) => {
                    const alreadyPinned = pinnedIdsSet.has(code);
                    return (
                      <button
                        key={code}
                        type="button"
                        disabled={alreadyPinned || pinningId === code}
                        onClick={() => void handleQuickPin(code)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono font-medium rounded-md border transition-colors ${
                          alreadyPinned
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-800'
                        }`}
                      >
                        {alreadyPinned ? (
                          <Check className="w-3 h-3" />
                        ) : (
                          <span>+</span>
                        )}
                        <span>{code}</span>
                      </button>
                    );
                  })}
                </div>

                <form onSubmit={handleManualPinSubmit} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={manualPinId}
                    onChange={(e) => setManualPinId(e.target.value)}
                    placeholder="Add ID (e.g. BD9)"
                    aria-label="Quick pin Scope Item ID"
                    maxLength={32}
                    className="w-28 px-2.5 py-1 text-xs font-mono uppercase bg-white border border-slate-300 rounded-md focus:outline-none focus:border-blue-600"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 border border-slate-300 rounded-md hover:bg-slate-200 whitespace-nowrap"
                  >
                    + Pin Scope Item
                  </button>
                </form>
              </div>
            )}

            {/* Rendered Markdown Content */}
            <div className="p-6 overflow-x-auto">
              <div className="advisory-markdown">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{output.text}</ReactMarkdown>
              </div>
            </div>

            {/* Collapsible Sources & Citations Footer */}
            <div className="border-t border-slate-200 bg-slate-50/70">
              <button
                type="button"
                aria-expanded={citationsOpen}
                onClick={() => setCitationsOpen((prev) => !prev)}
                className="w-full px-6 py-3 flex items-center justify-between text-xs font-medium text-slate-700 hover:text-slate-900 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <BookOpen className="w-3.5 h-3.5 text-slate-500" />
                  <span>
                    Sources &amp; Citations (
                    <span className="font-mono tabular-nums">{output.citations.length}</span>)
                  </span>
                </span>
                {citationsOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {citationsOpen && (
                <div className="px-6 pb-4">
                  {output.citations.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      No indexed File Search document chunks were cited for this response. Upload
                      SAP Best Practices documents in the Admin Portal Context Library to ground
                      responses with document citations.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-200 border border-slate-200 rounded-lg bg-white">
                      {output.citations.map((cit, idx) => (
                        <li key={`${cit.title}-${idx}`} className="p-3.5">
                          <div className="text-xs font-semibold text-slate-900">
                            {cit.title}
                          </div>
                          {cit.uri && (
                            <div className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                              {cit.uri}
                            </div>
                          )}
                          {cit.snippet && (
                            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed whitespace-pre-wrap">
                              {cit.snippet}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
