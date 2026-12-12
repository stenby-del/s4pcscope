import {
  DOC_TYPES,
  LOBS,
  type Citation,
  type DealSpace,
  type PinnedScopeItem,
} from '../shared/types';

const COMMON_THREE_CHAR_STOPWORDS = new Set([
  'SAP', 'BTP', 'ERP', 'RFP', 'RFI', 'RFQ', 'CFO', 'CIO', 'COO', 'CEO', 'CTO',
  'CSV', 'API', 'LOB', 'ECC', 'NAV', 'PDF', 'DOC', 'TXT', 'XML', 'SQL', 'RFC',
  'BPC', 'EWM', 'TMS', 'IBP', 'SAC', 'CPI', 'SOA', 'EDI', 'SSO', 'IAM', 'RBAC',
  'SLA', 'ROI', 'TCO', 'KPI', 'FTE', 'BOM', 'MRP', 'ATP', 'WMS', 'MES', 'PLM',
  'CRM', 'SRM', 'HCM', 'MDG', 'GRC', 'IAS', 'IPS', 'BAP', 'CDS', 'RAP', 'ODP',
  'THE', 'AND', 'FOR', 'NOT', 'ARE', 'BUT', 'ALL', 'ANY', 'CAN', 'HAS', 'NEW',
  'TOP', 'GAP', 'FIT', 'KEY', 'END', 'LOW', 'SET', 'USE', 'MAY', 'OUT', 'WHO',
  'WHY', 'HOW', 'ONE', 'TWO', 'ADD', 'RUN', 'MAX', 'MIN', 'STD', 'YES', 'PRO',
  'VIA', 'PER', 'OWN', 'OUR', 'YOU', 'ITS', 'WAS', 'HAD', 'DID', 'GET', 'PUT',
  'SEE', 'NOW', 'WAY', 'DAY', 'OLD', 'BIG', 'SUB', 'TAX', 'VAT', 'NON', 'PRE',
  'RAW', 'DUE', 'NET', 'PAY', 'BUY', 'TRY', 'WHY', 'USD', 'EUR', 'GBP', 'AUD',
  'CAD', 'JPY', 'CHF', 'CNY', 'SEK', 'NOK', 'DKK', 'JAN', 'FEB', 'MAR', 'APR',
  'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC', 'MON', 'TUE', 'WED', 'THU',
  'FRI', 'SAT', 'SUN', 'REQ', 'DOC', 'REF', 'URL', 'URI', 'APP', 'WEB', 'DEV',
  'QAS', 'PRD', 'UAT', 'SIT', 'E2E', 'B2B', 'B2C', 'P2P', 'O2C', 'R2R', 'P2M',
  'D2O', 'S2P', 'A2R', 'L2C', 'M2S', 'Q2C', 'I2M',
]);

/**
 * Detects 3-character SAP S/4HANA Public Cloud Scope Item IDs (e.g., BD9, J45, 1GA, BJE)
 * from Markdown output while filtering out English words and common ERP acronyms.
 */
export function extractScopeItemIds(markdown: string): string[] {
  if (!markdown) return [];

  const found = new Set<string>();

  // 1. Mixed letter + digit 3-char uppercase tokens anywhere (strongest SAP Scope Item signal: BD9, J45, 1GA, 2EL)
  const mixedRegex = /\b(?=[A-Z0-9]{3}\b)(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*[0-9])[A-Z0-9]{3}\b/g;
  for (const match of markdown.matchAll(mixedRegex)) {
    const code = match[0];
    if (!COMMON_THREE_CHAR_STOPWORDS.has(code)) {
      found.add(code);
    }
  }

  // 2. Bolded or parenthesized 3-letter uppercase codes (e.g. **BJE**, **BKK**, (BNS))
  const boldOrParenRegex = /(?:\*\*|\()([A-Z]{3})(?:\*\*|\))/g;
  for (const match of markdown.matchAll(boldOrParenRegex)) {
    const code = match[1];
    if (!COMMON_THREE_CHAR_STOPWORDS.has(code)) {
      found.add(code);
    }
  }

  // 3. Three-letter codes inside Markdown table cells that look like Scope Item IDs
  const lines = markdown.split('\n');
  for (const line of lines) {
    if (!line.trim().startsWith('|')) continue;
    const cells = line.split('|').map((c) => c.trim());
    // Look at the 2nd column (often Scope Item ID(s)) if present
    if (cells.length >= 3) {
      const idTokens = cells[2].match(/\b[A-Z][A-Z0-9]{2}\b/g) ?? [];
      for (const token of idTokens) {
        if (!COMMON_THREE_CHAR_STOPWORDS.has(token)) {
          found.add(token);
        }
      }
    }
  }

  return Array.from(found);
}

/**
 * Escapes a single CSV field per RFC 4180 and neutralizes spreadsheet formula injection.
 */
export function escapeCsvCell(value: string): string {
  const cleaned = value.replace(/\r?\n/g, ' ').trim();
  const safe = /^[=+\-@\t\r]/.test(cleaned) ? `'${cleaned}` : cleaned;
  if (/[",]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Extracts Markdown GFM table rows from advisory output and converts them to RFC 4180 CSV.
 * Returns null if no valid Markdown table is present.
 */
export function parseMarkdownTablesToCsv(markdown: string): string | null {
  if (!markdown) return null;

  const lines = markdown.split('\n');
  const rows: string[][] = [];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) {
      continue;
    }

    const cells = trimmed
      .slice(1, -1)
      .split('|')
      .map((cell) =>
        cell
          .replace(/\*\*(.*?)\*\*/g, '$1')
          .replace(/`(.*?)`/g, '$1')
          .trim(),
      );

    // Skip Markdown alignment divider rows like | --- | :---: | ---: |
    const isDivider = cells.every((cell) => /^:?-{2,}:?$/.test(cell));
    if (isDivider) {
      continue;
    }

    if (cells.length > 0 && cells.some((c) => c.length > 0)) {
      rows.push(cells);
    }
  }

  if (rows.length < 2) {
    return null;
  }

  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

/**
 * Exports a Deal Space's pinned Scope Items to an RFC 4180 CSV string.
 */
export function scopeBasketToCsv(clientName: string, items: PinnedScopeItem[]): string {
  const header = ['Client', 'Scope Item ID', 'Title', 'Fit Rating', 'Consultant Notes'];
  const rows = items.map((item) => [
    clientName,
    item.id,
    item.title,
    item.fit,
    item.notes,
  ]);
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
}

/**
 * Formats the exact Deal Context Block injected into Gemini system instructions.
 */
export function buildDealContextBlock(deal: Pick<
  DealSpace,
  'clientName' | 'industry' | 'currentLandscape' | 'strategicDrivers' | 'pinnedScopeItems'
>): string {
  const pinnedSummary =
    deal.pinnedScopeItems.length > 0
      ? deal.pinnedScopeItems
          .map((item) => {
            const parts = [item.id];
            if (item.title) parts.push(item.title);
            if (item.fit) parts.push(`[${item.fit}]`);
            if (item.notes) parts.push(`Notes: ${item.notes}`);
            return parts.join(' - ');
          })
          .join('; ')
      : 'None pinned yet';

  return [
    `Client: ${deal.clientName}`,
    `Industry: ${deal.industry}`,
    `Current Landscape: ${deal.currentLandscape || 'Not specified'}`,
    `Strategic Drivers: ${deal.strategicDrivers || 'Not specified'}`,
    `Pinned Scope Items: ${pinnedSummary}`,
  ].join(' | ');
}

const ALLOWED_LOBS = new Set<string>(LOBS);
const ALLOWED_DOC_TYPES = new Set<string>(DOC_TYPES.map((d) => d.value));

/**
 * Safely builds the Gemini File Search metadataFilter string using allowlisted values only.
 */
export function buildMetadataFilter(filters?: {
  lob?: string;
  docType?: string;
}): string | undefined {
  if (!filters) return undefined;

  const clauses: string[] = [];
  const lob = filters.lob?.trim();
  const docType = filters.docType?.trim();

  if (lob && ALLOWED_LOBS.has(lob)) {
    clauses.push(`lob = "${lob}"`);
  }
  if (docType && ALLOWED_DOC_TYPES.has(docType)) {
    clauses.push(`doc_type = "${docType}"`);
  }

  return clauses.length > 0 ? clauses.join(' AND ') : undefined;
}

/**
 * Converts a skill display name into a valid Firestore slug (`^[a-z0-9-]+$`).
 */
export function slugifySkillName(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return slug || 'custom-skill';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Extracts normalized, bounded citations from Gemini response groundingMetadata.
 */
export function extractCitationsFromGrounding(groundingMetadata: unknown): Citation[] {
  if (!groundingMetadata || typeof groundingMetadata !== 'object') {
    return [];
  }

  const meta = groundingMetadata as {
    groundingChunks?: Array<{
      retrievedContext?: {
        title?: string;
        uri?: string;
        text?: string;
        fileSearchStore?: string;
      };
      web?: {
        title?: string;
        uri?: string;
      };
    }>;
  };

  const chunks = Array.isArray(meta.groundingChunks) ? meta.groundingChunks : [];
  const seen = new Set<string>();
  const citations: Citation[] = [];

  for (const chunk of chunks) {
    const retrieved = chunk?.retrievedContext;
    const web = chunk?.web;

    const rawTitle = retrieved?.title || web?.title || '';
    const rawUri = retrieved?.uri || retrieved?.fileSearchStore || web?.uri || '';
    const rawSnippet = retrieved?.text || '';

    const title = rawTitle.trim().slice(0, 300) || 'SAP Best Practices Reference';
    const uri = rawUri.trim().slice(0, 1000);
    const snippet = rawSnippet.trim().slice(0, 2000);

    const dedupeKey = `${title}::${snippet.slice(0, 120)}`;
    if (!seen.has(dedupeKey) && (rawTitle || rawSnippet || rawUri)) {
      seen.add(dedupeKey);
      citations.push({ title, uri, snippet });
    }

    if (citations.length >= 40) break;
  }

  return citations;
}
