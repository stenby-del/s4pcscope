import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDealContextBlock,
  buildMetadataFilter,
  escapeCsvCell,
  extractCitationsFromGrounding,
  extractScopeItemIds,
  formatFileSize,
  parseMarkdownTablesToCsv,
  scopeBasketToCsv,
  slugifySkillName,
} from './sapUtils';

test('extractScopeItemIds detects SAP Scope Item IDs and ignores common English/ERP acronyms', () => {
  const sample = `
| Requirement | Scope Item ID(s) | Fit Rating | Rationale |
| --- | --- | --- | --- |
| Order to Cash standard selling | **BD9**, **1GA** | Standard | Uses SAP BTP only if needed |
| Procurement of direct materials | **J45**, **BJE** | Standard | Replaces legacy ECC process |
| Core financial close | **2EL**, **5XU** | Config | CFO and CIO aligned on Clean Core |
  `;

  const ids = extractScopeItemIds(sample);
  assert.deepEqual(ids.sort(), ['1GA', '2EL', '5XU', 'BD9', 'BJE', 'J45'].sort());
});

test('parseMarkdownTablesToCsv parses GFM table and strips bold/code markers', () => {
  const md = `
Here is your mapping:

| Requirement | Scope Item ID(s) | Fit Rating | Rationale |
| --- | :---: | --- | --- |
| Sell from stock | **BD9** | Standard | Clean Core fit, zero custom code |
| Direct procurement | \`J45\` | Config | Requires "standard" pricing setup |

### Executive Summary
- Top risk 1
  `;

  const csv = parseMarkdownTablesToCsv(md);
  assert.ok(csv !== null);
  const lines = csv.split('\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'Requirement,Scope Item ID(s),Fit Rating,Rationale');
  assert.equal(lines[1], 'Sell from stock,BD9,Standard,"Clean Core fit, zero custom code"');
  assert.equal(lines[2], 'Direct procurement,J45,Config,"Requires ""standard"" pricing setup"');
});

test('parseMarkdownTablesToCsv returns null when no table exists', () => {
  assert.equal(parseMarkdownTablesToCsv('Just a plain paragraph with no table.'), null);
});

test('escapeCsvCell guards against spreadsheet formula injection', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell('+cmd'), "'+cmd");
  assert.equal(escapeCsvCell('Normal text'), 'Normal text');
});

test('scopeBasketToCsv formats client pinned items cleanly', () => {
  const csv = scopeBasketToCsv('Nordic Precision AB', [
    { id: 'BD9', title: 'Sell from Stock', fit: 'Standard', notes: 'Core O2C flow' },
  ]);
  assert.equal(
    csv,
    'Client,Scope Item ID,Title,Fit Rating,Consultant Notes\nNordic Precision AB,BD9,Sell from Stock,Standard,Core O2C flow',
  );
});

test('buildDealContextBlock includes client metadata and pinned items', () => {
  const block = buildDealContextBlock({
    clientName: 'Kestrel Industrial',
    industry: 'Discrete Manufacturing',
    currentLandscape: 'SAP ECC 6.0 with 400 Z-objects',
    strategicDrivers: 'Clean Core, faster M&A onboarding',
    pinnedScopeItems: [
      { id: 'BD9', title: 'Sell from Stock', fit: 'Standard', notes: 'Phase 1' },
    ],
  });

  assert.match(block, /Client: Kestrel Industrial/);
  assert.match(block, /Industry: Discrete Manufacturing/);
  assert.match(block, /BD9 - Sell from Stock - \[Standard\] - Notes: Phase 1/);
});

test('buildMetadataFilter strictly validates allowlisted LOB and docType values', () => {
  assert.equal(
    buildMetadataFilter({ lob: 'Finance', docType: 'fact_sheet' }),
    'lob = "Finance" AND doc_type = "fact_sheet"',
  );
  assert.equal(buildMetadataFilter({ lob: 'Finance' }), 'lob = "Finance"');
  assert.equal(buildMetadataFilter({ lob: 'Finance" OR 1=1', docType: 'invalid' }), undefined);
  assert.equal(buildMetadataFilter({}), undefined);
});

test('slugifySkillName produces valid kebab-case slugs', () => {
  assert.equal(slugifySkillName('Clean Core Gap Challenger'), 'clean-core-gap-challenger');
  assert.equal(slugifySkillName('  SAP Process Translator (v2)! '), 'sap-process-translator-v2');
  assert.equal(slugifySkillName('!!!'), 'custom-skill');
});

test('formatFileSize formats bytes, KB, and MB cleanly', () => {
  assert.equal(formatFileSize(512), '512 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(1024 * 1024 * 2.5), '2.50 MB');
});

test('extractCitationsFromGrounding deduplicates and bounds citations', () => {
  const citations = extractCitationsFromGrounding({
    groundingChunks: [
      {
        retrievedContext: {
          title: 'BD9 - Sell_from_Stock_2608.pdf',
          uri: 'fileSearchStores/abc/documents/1',
          text: 'Scope item BD9 covers standard sales order processing.',
        },
      },
      {
        retrievedContext: {
          title: 'BD9 - Sell_from_Stock_2608.pdf',
          uri: 'fileSearchStores/abc/documents/1',
          text: 'Scope item BD9 covers standard sales order processing.',
        },
      },
    ],
  });

  assert.equal(citations.length, 1);
  assert.equal(citations[0].title, 'BD9 - Sell_from_Stock_2608.pdf');
});
