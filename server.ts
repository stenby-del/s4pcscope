import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import { DEFAULT_SKILLS, DEFAULT_SYSTEM_PROMPTS } from './src/shared/defaults';
import {
  DOC_TYPES,
  LOBS,
  type AdvisorySkill,
  type DealSpace,
  type ExecuteRequestPayload,
  type SystemPromptDoc,
} from './src/shared/types';
import { buildDealContextBlock, buildMetadataFilter } from './src/utils/sapUtils';
import { requireAdmin, requireAuth } from './server/auth';
import {
  fsCreateDoc,
  fsDeleteDoc,
  fsGetDoc,
  fsHasReadyContextDocument,
  fsPatchDoc,
} from './server/firestoreRest';
import {
  deleteGeminiDocument,
  ensureFileSearchStore,
  executeAdvisoryPrompt,
  uploadAndIndexDocument,
} from './server/gemini';

const PORT = 3000;
const ALLOWED_LOBS = new Set<string>(LOBS);
const ALLOWED_DOC_TYPES = new Set<string>(DOC_TYPES.map((d) => d.value));

const EXTENSION_MIME_MAP: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.docx':
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB max per document
    files: 1,
  },
});

function isValidFirestoreId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Idempotent bootstrap for pre-seeded System Prompts & Starter Skills (Admin only)
  app.post('/api/bootstrap', requireAuth, requireAdmin, async (req, res) => {
    try {
      const idToken = req.authUser!.idToken;
      let promptsSeeded = 0;
      let skillsSeeded = 0;

      for (const prompt of DEFAULT_SYSTEM_PROMPTS) {
        const existing = await fsGetDoc('system_prompts', prompt.id, idToken);
        if (!existing) {
          await fsCreateDoc(
            'system_prompts',
            prompt.id,
            {
              id: prompt.id,
              name: prompt.name,
              description: prompt.description,
              content: prompt.content,
              temperature: prompt.temperature,
              version: 1,
              history: [],
            },
            ['updatedAt'],
            idToken,
          );
          promptsSeeded += 1;
        }
      }

      for (const skill of DEFAULT_SKILLS) {
        const existing = await fsGetDoc('skills', skill.id, idToken);
        if (!existing) {
          await fsCreateDoc(
            'skills',
            skill.id,
            {
              name: skill.name,
              slug: skill.slug,
              description: skill.description,
              category: skill.category,
              instructions: skill.instructions,
              defaultLobFilter: skill.defaultLobFilter,
              defaultDocTypeFilter: skill.defaultDocTypeFilter,
              enabled: skill.enabled,
            },
            ['createdAt', 'updatedAt'],
            idToken,
          );
          skillsSeeded += 1;
        }
      }

      res.json({ ok: true, promptsSeeded, skillsSeeded });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Bootstrap failed';
      res.status(500).json({ error: message });
    }
  });

  // 1. POST /api/admin/documents/upload (Admin only)
  app.post(
    '/api/admin/documents/upload',
    requireAuth,
    requireAdmin,
    upload.single('file'),
    async (req, res) => {
      const idToken = req.authUser!.idToken;
      const uid = req.authUser!.uid;
      const file = req.file;

      if (!file) {
        res.status(400).json({ error: 'A document file (PDF, DOCX, TXT, or MD) is required.' });
        return;
      }

      const ext = path.extname(file.originalname).toLowerCase();
      const resolvedMime = EXTENSION_MIME_MAP[ext];
      if (!resolvedMime) {
        res.status(400).json({
          error: 'Unsupported file type. Only PDF, DOCX, TXT, and MD files are allowed.',
        });
        return;
      }

      const scopeItemId = String(req.body.scopeItemId ?? '').trim().toUpperCase().slice(0, 32);
      const lob = String(req.body.lob ?? '').trim();
      const docType = String(req.body.docType ?? '').trim();
      const release = String(req.body.release ?? '2608').trim().slice(0, 32) || '2608';

      if (!scopeItemId) {
        res.status(400).json({ error: 'Scope Item ID (e.g., BD9, J45) is required.' });
        return;
      }
      if (!ALLOWED_LOBS.has(lob)) {
        res.status(400).json({ error: 'Invalid Line of Business value.' });
        return;
      }
      if (!ALLOWED_DOC_TYPES.has(docType)) {
        res.status(400).json({ error: 'Invalid Document Type value.' });
        return;
      }

      const safeFileName = path.basename(file.originalname).slice(0, 255);
      const docId = generateId('doc');

      try {
        const storeName = await ensureFileSearchStore(idToken);

        await fsCreateDoc(
          'context_documents',
          docId,
          {
            fileName: safeFileName,
            geminiDocumentName: '',
            scopeItemId,
            lob,
            docType,
            release,
            fileSize: file.size,
            status: 'indexing',
            errorMessage: '',
            uploadedBy: uid,
          },
          ['createdAt'],
          idToken,
        );

        try {
          const geminiDocumentName = await uploadAndIndexDocument({
            storeName,
            fileBuffer: file.buffer,
            mimeType: resolvedMime,
            originalName: safeFileName,
            scopeItemId,
            lob,
            docType,
            release,
          });

          await fsPatchDoc(
            'context_documents',
            docId,
            {
              status: 'ready',
              geminiDocumentName,
              errorMessage: '',
            },
            [],
            idToken,
          );

          res.status(201).json({
            id: docId,
            status: 'ready',
            geminiDocumentName,
            fileName: safeFileName,
          });
        } catch (indexErr) {
          const errorMessage = (
            indexErr instanceof Error ? indexErr.message : 'Indexing failed'
          ).slice(0, 1000);

          await fsPatchDoc(
            'context_documents',
            docId,
            {
              status: 'error',
              geminiDocumentName: '',
              errorMessage,
            },
            [],
            idToken,
          );

          res.status(500).json({
            id: docId,
            status: 'error',
            error: errorMessage,
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Document upload failed';
        res.status(500).json({ error: message });
      }
    },
  );

  // 2. DELETE /api/admin/documents/:docId (Admin only)
  app.delete('/api/admin/documents/:docId', requireAuth, requireAdmin, async (req, res) => {
    try {
      const docId = String(req.params.docId ?? '');
      if (!isValidFirestoreId(docId)) {
        res.status(400).json({ error: 'Invalid document ID.' });
        return;
      }

      const idToken = req.authUser!.idToken;
      const existing = await fsGetDoc<{ geminiDocumentName?: string }>(
        'context_documents',
        docId,
        idToken,
      );

      if (!existing) {
        res.status(404).json({ error: 'Context document not found.' });
        return;
      }

      if (existing.geminiDocumentName) {
        try {
          await deleteGeminiDocument(existing.geminiDocumentName);
        } catch (geminiErr) {
          // If Gemini already deleted the document (404), continue cleaning Firestore
          const msg = geminiErr instanceof Error ? geminiErr.message : String(geminiErr);
          if (!msg.includes('404') && !msg.includes('NOT_FOUND')) {
            throw geminiErr;
          }
        }
      }

      await fsDeleteDoc('context_documents', docId, idToken);
      res.json({ ok: true, id: docId });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to delete document';
      res.status(500).json({ error: message });
    }
  });

  // 3. POST /api/workbench/execute (Authenticated users)
  app.post('/api/workbench/execute', requireAuth, async (req, res) => {
    try {
      const idToken = req.authUser!.idToken;
      const uid = req.authUser!.uid;
      const body = req.body as Partial<ExecuteRequestPayload>;

      const dealId = String(body.dealId ?? '').trim();
      const mode = body.mode;
      const targetId = String(body.targetId ?? '').trim();
      const userInput = String(body.userInput ?? '').trim();
      const filters = body.filters;
      const extraParams = body.extraParams ?? {};

      if (!isValidFirestoreId(dealId)) {
        res.status(400).json({ error: 'A valid active Deal Space is required.' });
        return;
      }
      if (mode !== 'tool' && mode !== 'skill' && mode !== 'chat') {
        res.status(400).json({ error: 'Invalid execution mode.' });
        return;
      }
      if (!userInput || userInput.length > 20000) {
        res.status(400).json({ error: 'Input prompt is required (max 20,000 characters).' });
        return;
      }

      // Fetch active Deal Space (enforced by Firestore rules: owner or admin)
      const deal = await fsGetDoc<Omit<DealSpace, 'id'>>('deals', dealId, idToken);
      if (!deal) {
        res.status(404).json({ error: 'Active Deal Space not found or access denied.' });
        return;
      }

      const dealContextBlock = buildDealContextBlock({
        clientName: deal.clientName ?? '',
        industry: deal.industry ?? '',
        currentLandscape: deal.currentLandscape ?? '',
        strategicDrivers: deal.strategicDrivers ?? '',
        pinnedScopeItems: Array.isArray(deal.pinnedScopeItems) ? deal.pinnedScopeItems : [],
      });

      // Fetch Global Persona prompt (fallback to exact seeded default if not yet in Firestore)
      const globalPromptDoc = await fsGetDoc<Omit<SystemPromptDoc, 'id'>>(
        'system_prompts',
        'global_persona',
        idToken,
      );
      const defaultGlobal = DEFAULT_SYSTEM_PROMPTS.find((p) => p.id === 'global_persona')!;
      const globalPersonaText = globalPromptDoc?.content || defaultGlobal.content;

      let instructionSection = '';
      let toolOrSkillName = 'Ask the Library';
      let temperature = typeof globalPromptDoc?.temperature === 'number'
        ? globalPromptDoc.temperature
        : defaultGlobal.temperature;
      let effectiveLob = filters?.lob;
      let effectiveDocType = filters?.docType;

      if (mode === 'tool') {
        if (!isValidFirestoreId(targetId)) {
          res.status(400).json({ error: 'Invalid tool target ID.' });
          return;
        }
        const toolDoc = await fsGetDoc<Omit<SystemPromptDoc, 'id'>>(
          'system_prompts',
          targetId,
          idToken,
        );
        const fallbackTool = DEFAULT_SYSTEM_PROMPTS.find((p) => p.id === targetId);
        if (!toolDoc && !fallbackTool) {
          res.status(404).json({ error: `Tool prompt "${targetId}" not found.` });
          return;
        }
        instructionSection = toolDoc?.content || fallbackTool!.content;
        toolOrSkillName = toolDoc?.name || fallbackTool!.name;
        temperature =
          typeof toolDoc?.temperature === 'number'
            ? toolDoc.temperature
            : fallbackTool?.temperature ?? temperature;
      } else if (mode === 'skill') {
        if (!isValidFirestoreId(targetId)) {
          res.status(400).json({ error: 'Invalid skill target ID.' });
          return;
        }
        const skillDoc = await fsGetDoc<Omit<AdvisorySkill, 'id'>>(
          'skills',
          targetId,
          idToken,
        );
        if (!skillDoc || !skillDoc.enabled) {
          res.status(404).json({ error: 'Selected skill is unavailable or disabled.' });
          return;
        }
        instructionSection = skillDoc.instructions;
        toolOrSkillName = skillDoc.name;
        if (!effectiveLob && skillDoc.defaultLobFilter) {
          effectiveLob = skillDoc.defaultLobFilter;
        }
        if (!effectiveDocType && skillDoc.defaultDocTypeFilter) {
          effectiveDocType = skillDoc.defaultDocTypeFilter;
        }
      } else {
        instructionSection =
          'Answer the consultant question directly using the indexed SAP S/4HANA Public Cloud documentation. Cite exact Scope Item IDs in bold and structure the answer cleanly with headings or Markdown tables where helpful.';
        toolOrSkillName = 'Ask the Library';
      }

      const systemInstruction = [
        globalPersonaText,
        '',
        '### Task Instructions',
        instructionSection,
        '',
        '### Active Deal Context',
        dealContextBlock,
      ].join('\n');

      const extraLines = Object.entries(extraParams)
        .filter(([, v]) => typeof v === 'string' && v.trim().length > 0)
        .map(([k, v]) => `${k}: ${v.trim()}`);

      const contents =
        extraLines.length > 0
          ? `${extraLines.join('\n')}\n\n${userInput}`
          : userInput;

      // Attach File Search store if configured AND has at least one ready document
      let geminiStoreName: string | undefined;
      const storeSetting = await fsGetDoc<{ geminiStoreName?: string }>(
        'settings',
        'file_search',
        idToken,
      );
      if (storeSetting?.geminiStoreName) {
        const hasReadyDocs = await fsHasReadyContextDocument(idToken);
        if (hasReadyDocs) {
          geminiStoreName = storeSetting.geminiStoreName;
        }
      }

      const metadataFilter = buildMetadataFilter({
        lob: effectiveLob,
        docType: effectiveDocType,
      });

      const result = await executeAdvisoryPrompt({
        systemInstruction,
        contents,
        temperature,
        geminiStoreName,
        metadataFilter,
      });

      const executionId = generateId('exec');
      await fsCreateDoc(
        'executions',
        executionId,
        {
          dealId,
          userId: uid,
          toolOrSkillName: toolOrSkillName.slice(0, 160),
          userInput: userInput.slice(0, 20000),
          outputText: result.text.slice(0, 100000),
          citations: result.citations.slice(0, 40),
        },
        ['createdAt'],
        idToken,
      );

      res.json({
        executionId,
        text: result.text,
        citations: result.citations,
        groundedWithFileSearch: result.groundedWithFileSearch,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Workbench execution failed';
      res.status(500).json({ error: message });
    }
  });

  // Multer error handler
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (err instanceof multer.MulterError) {
        res.status(400).json({ error: `Upload error: ${err.message}` });
        return;
      }
      next(err);
    },
  );

  // Mount Vite dev middleware or production static assets
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SAP Advisory Workbench server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
