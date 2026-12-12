export type UserRole = 'admin' | 'consultant';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
}

export const LOBS = [
  'Finance',
  'Sales',
  'Sourcing & Procurement',
  'Supply Chain',
  'Manufacturing',
  'Asset Management',
  'Cross-Topics',
] as const;

export type LineOfBusiness = (typeof LOBS)[number];

export const DOC_TYPES = [
  { value: 'fact_sheet', label: 'Fact Sheet' },
  { value: 'process_flow', label: 'Process Flow' },
  { value: 'setup_guide', label: 'Set-Up Guide' },
  { value: 'test_script', label: 'Test Script' },
] as const;

export type DocumentType = (typeof DOC_TYPES)[number]['value'];

export const SKILL_CATEGORIES = [
  'Advisory',
  'Scoping',
  'Commercial',
  'Clean Core',
] as const;

export type SkillCategory = (typeof SKILL_CATEGORIES)[number];

export const EXECUTIVE_PERSONAS = [
  'CFO',
  'CIO',
  'Head of Supply Chain',
] as const;

export type ExecutivePersona = (typeof EXECUTIVE_PERSONAS)[number];

export const FIT_RATINGS = [
  'Standard',
  'Config',
  'Extension',
  'Gap',
] as const;

export type FitRating = (typeof FIT_RATINGS)[number];

export interface FileSearchSetting {
  geminiStoreName: string;
  displayName: string;
  createdAt: string;
}

export type ContextDocumentStatus = 'indexing' | 'ready' | 'error';

export interface ContextDocument {
  id: string;
  fileName: string;
  geminiDocumentName: string;
  scopeItemId: string;
  lob: LineOfBusiness;
  docType: DocumentType;
  release: string;
  fileSize: number;
  status: ContextDocumentStatus;
  errorMessage: string;
  uploadedBy: string;
  createdAt: string;
}

export interface PinnedScopeItem {
  id: string;
  title: string;
  fit: string;
  notes: string;
}

export interface DealSpace {
  id: string;
  userId: string;
  clientName: string;
  industry: string;
  currentLandscape: string;
  strategicDrivers: string;
  pinnedScopeItems: PinnedScopeItem[];
  createdAt: string;
  updatedAt: string;
}

export interface PromptHistoryEntry {
  version: number;
  content: string;
  updatedAt: string;
  updatedBy: string;
}

export interface SystemPromptDoc {
  id: string;
  name: string;
  description: string;
  content: string;
  temperature: number;
  version: number;
  history: PromptHistoryEntry[];
  updatedAt: string;
}

export interface AdvisorySkill {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: SkillCategory;
  instructions: string;
  defaultLobFilter: string;
  defaultDocTypeFilter: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Citation {
  title: string;
  uri: string;
  snippet: string;
}

export interface WorkbenchExecution {
  id: string;
  dealId: string;
  userId: string;
  toolOrSkillName: string;
  userInput: string;
  outputText: string;
  citations: Citation[];
  createdAt: string;
}

export type WorkbenchMode = 'tool' | 'skill' | 'chat';

export interface ExecuteRequestPayload {
  dealId: string;
  mode: WorkbenchMode;
  targetId: string;
  userInput: string;
  filters?: {
    lob?: string;
    docType?: string;
  };
  extraParams?: Record<string, string>;
}

export interface ExecuteResponsePayload {
  executionId: string;
  text: string;
  citations: Citation[];
  groundedWithFileSearch: boolean;
}
