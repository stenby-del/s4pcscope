import { GoogleGenAI } from '@google/genai';
import type { Citation } from '../src/shared/types';
import { extractCitationsFromGrounding } from '../src/utils/sapUtils';
import { fsCreateDoc, fsGetDoc } from './firestoreRest';

const FILE_SEARCH_STORE_DISPLAY_NAME = 'sap-public-cloud-library';
const EMBEDDING_MODEL = 'models/gemini-embedding-2';
const GENERATION_MODEL = 'gemini-2.5-flash';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function ensureFileSearchStore(idToken: string): Promise<string> {
  const existing = await fsGetDoc<{ geminiStoreName?: string }>(
    'settings',
    'file_search',
    idToken,
  );
  if (existing?.geminiStoreName) {
    return existing.geminiStoreName;
  }

  const ai = getGeminiClient();
  const store = await ai.fileSearchStores.create({
    config: {
      displayName: FILE_SEARCH_STORE_DISPLAY_NAME,
      embeddingModel: EMBEDDING_MODEL,
    },
  });

  if (!store.name) {
    throw new Error('Gemini File Search Store creation did not return a store resource name.');
  }

  await fsCreateDoc(
    'settings',
    'file_search',
    {
      geminiStoreName: store.name,
      displayName: FILE_SEARCH_STORE_DISPLAY_NAME,
    },
    ['createdAt'],
    idToken,
  );

  return store.name;
}

export async function uploadAndIndexDocument(params: {
  storeName: string;
  fileBuffer: Buffer;
  mimeType: string;
  originalName: string;
  scopeItemId: string;
  lob: string;
  docType: string;
  release: string;
}): Promise<string> {
  const ai = getGeminiClient();
  const blob = new Blob([new Uint8Array(params.fileBuffer)], {
    type: params.mimeType,
  });

  let operation = await ai.fileSearchStores.uploadToFileSearchStore({
    fileSearchStoreName: params.storeName,
    file: blob,
    config: {
      mimeType: params.mimeType,
      displayName: `${params.scopeItemId} - ${params.originalName}`,
      customMetadata: [
        { key: 'scope_item_id', stringValue: params.scopeItemId },
        { key: 'lob', stringValue: params.lob },
        { key: 'doc_type', stringValue: params.docType },
        { key: 'release', stringValue: params.release },
      ],
    },
  });

  const maxAttempts = 60;
  let attempts = 0;
  while (!operation.done && attempts < maxAttempts) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    operation = await ai.operations.get({ operation });
    attempts += 1;
  }

  if (!operation.done) {
    throw new Error('Timed out while waiting for Gemini File Search indexing operation to complete.');
  }

  if (operation.error) {
    const errMsg =
      typeof operation.error === 'object' && 'message' in operation.error
        ? String((operation.error as { message?: unknown }).message)
        : JSON.stringify(operation.error);
    throw new Error(`Gemini File Search indexing failed: ${errMsg}`);
  }

  const rawDocName = operation.response?.documentName ?? '';
  if (!rawDocName) {
    throw new Error('Gemini File Search indexing completed without returning a document resource name.');
  }

  if (rawDocName.startsWith('fileSearchStores/')) {
    return rawDocName;
  }
  return `${params.storeName}/documents/${rawDocName}`;
}

export async function deleteGeminiDocument(geminiDocumentName: string): Promise<void> {
  if (!geminiDocumentName) return;
  const ai = getGeminiClient();
  await ai.fileSearchStores.documents.delete({
    name: geminiDocumentName,
    config: { force: true },
  });
}

export async function executeAdvisoryPrompt(params: {
  systemInstruction: string;
  contents: string;
  temperature?: number;
  geminiStoreName?: string;
  metadataFilter?: string;
}): Promise<{ text: string; citations: Citation[]; groundedWithFileSearch: boolean }> {
  const ai = getGeminiClient();
  const useFileSearch = Boolean(params.geminiStoreName);

  const tools = useFileSearch
    ? [
        {
          fileSearch: {
            fileSearchStoreNames: [params.geminiStoreName!],
            ...(params.metadataFilter ? { metadataFilter: params.metadataFilter } : {}),
          },
        },
      ]
    : undefined;

  const response = await ai.models.generateContent({
    model: GENERATION_MODEL,
    contents: params.contents,
    config: {
      systemInstruction: params.systemInstruction,
      ...(typeof params.temperature === 'number'
        ? { temperature: Math.max(0, Math.min(1, params.temperature)) }
        : {}),
      ...(tools ? { tools } : {}),
    },
  });

  const text = response.text ?? '';
  const groundingMetadata = response.candidates?.[0]?.groundingMetadata;
  const citations = extractCitationsFromGrounding(groundingMetadata);

  return {
    text,
    citations,
    groundedWithFileSearch: useFileSearch,
  };
}
