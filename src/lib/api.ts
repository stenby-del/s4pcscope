import type { ExecuteRequestPayload, ExecuteResponsePayload } from '../shared/types';
import { auth } from './firebase';

async function getAuthHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to call this endpoint.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
  };
}

export async function bootstrapSeedData(): Promise<{
  ok: boolean;
  promptsSeeded: number;
  skillsSeeded: number;
}> {
  const headers = await getAuthHeader();
  const res = await fetch('/api/bootstrap', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
  });
  const data = (await res.json()) as {
    ok?: boolean;
    promptsSeeded?: number;
    skillsSeeded?: number;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to seed workbench prompts and skills.');
  }
  return {
    ok: Boolean(data.ok),
    promptsSeeded: data.promptsSeeded ?? 0,
    skillsSeeded: data.skillsSeeded ?? 0,
  };
}

export async function uploadContextDocument(params: {
  file: File;
  scopeItemId: string;
  lob: string;
  docType: string;
  release: string;
}): Promise<{ id: string; status: string; geminiDocumentName: string; fileName: string }> {
  const headers = await getAuthHeader();
  const formData = new FormData();
  formData.append('file', params.file);
  formData.append('scopeItemId', params.scopeItemId);
  formData.append('lob', params.lob);
  formData.append('docType', params.docType);
  formData.append('release', params.release);

  const res = await fetch('/api/admin/documents/upload', {
    method: 'POST',
    headers,
    body: formData,
  });

  const data = (await res.json()) as {
    id?: string;
    status?: string;
    geminiDocumentName?: string;
    fileName?: string;
    error?: string;
  };

  if (!res.ok) {
    throw new Error(data.error || `Upload failed for ${params.file.name}.`);
  }

  return {
    id: data.id ?? '',
    status: data.status ?? 'ready',
    geminiDocumentName: data.geminiDocumentName ?? '',
    fileName: data.fileName ?? params.file.name,
  };
}

export async function deleteContextDocument(docId: string): Promise<void> {
  const headers = await getAuthHeader();
  const res = await fetch(`/api/admin/documents/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
    headers,
  });
  const data = (await res.json()) as { ok?: boolean; error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Failed to delete context document.');
  }
}

export async function executeWorkbench(
  payload: ExecuteRequestPayload,
): Promise<ExecuteResponsePayload> {
  const headers = await getAuthHeader();
  const res = await fetch('/api/workbench/execute', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json()) as Partial<ExecuteResponsePayload> & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Advisory workbench execution failed.');
  }

  return {
    executionId: data.executionId ?? '',
    text: data.text ?? '',
    citations: Array.isArray(data.citations) ? data.citations : [],
    groundedWithFileSearch: Boolean(data.groundedWithFileSearch),
  };
}
