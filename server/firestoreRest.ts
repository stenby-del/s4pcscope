import fs from 'node:fs';
import path from 'node:path';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

let cachedConfig: FirebaseAppletConfig | null = null;

export function getFirebaseServerConfig(): FirebaseAppletConfig {
  if (cachedConfig) return cachedConfig;
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf-8');
  cachedConfig = JSON.parse(raw) as FirebaseAppletConfig;
  return cachedConfig;
}

export function getFirestoreBasePath(): {
  projectId: string;
  databaseId: string;
  documentsRoot: string;
  apiRoot: string;
} {
  const cfg = getFirebaseServerConfig();
  const databaseId =
    cfg.firestoreDatabaseId && cfg.firestoreDatabaseId.trim().length > 0
      ? cfg.firestoreDatabaseId
      : '(default)';
  const documentsRoot = `projects/${cfg.projectId}/databases/${databaseId}/documents`;
  const apiRoot = `https://firestore.googleapis.com/v1/${documentsRoot}`;
  return { projectId: cfg.projectId, databaseId, documentsRoot, apiRoot };
}

export type FirestoreValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { stringValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

export function toFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (val instanceof Date) {
    return { timestampValue: val.toISOString() };
  }
  if (Array.isArray(val)) {
    return val.length > 0
      ? { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } }
      : { arrayValue: {} };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function fromFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val) return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values ?? []).map((item) => fromFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue.fields ?? {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

export function decodeFirestoreDocument<T extends Record<string, unknown>>(doc: {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}): T & { id: string } {
  const id = doc.name ? doc.name.split('/').pop() ?? '' : '';
  const data: Record<string, unknown> = { id };
  if (doc.fields) {
    for (const [k, v] of Object.entries(doc.fields)) {
      data[k] = fromFirestoreValue(v);
    }
  }
  return data as T & { id: string };
}

function encodeFields(data: Record<string, unknown>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return fields;
}

export async function fsGetDoc<T extends Record<string, unknown>>(
  collection: string,
  docId: string,
  idToken: string,
): Promise<(T & { id: string }) | null> {
  const { apiRoot } = getFirestoreBasePath();
  const res = await fetch(
    `${apiRoot}/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`,
    {
      headers: { Authorization: `Bearer ${idToken}` },
    },
  );
  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Firestore GET ${collection}/${docId} failed (${res.status}): ${text}`);
  }
  const raw = (await res.json()) as { name?: string; fields?: Record<string, FirestoreValue> };
  return decodeFirestoreDocument<T>(raw);
}

export async function fsCreateDoc(
  collection: string,
  docId: string,
  data: Record<string, unknown>,
  serverTimestampFields: string[],
  idToken: string,
): Promise<void> {
  const { documentsRoot, apiRoot } = getFirestoreBasePath();
  const commitUrl = `${apiRoot}:commit`;
  const docName = `${documentsRoot}/${collection}/${docId}`;

  const write: Record<string, unknown> = {
    update: {
      name: docName,
      fields: encodeFields(data),
    },
    currentDocument: { exists: false },
  };

  if (serverTimestampFields.length > 0) {
    write.updateTransforms = serverTimestampFields.map((fieldPath) => ({
      fieldPath,
      setToServerValue: 'REQUEST_TIME',
    }));
  }

  const res = await fetch(commitUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ writes: [write] }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Firestore CREATE ${collection}/${docId} failed (${res.status}): ${text}`);
  }
}

export async function fsPatchDoc(
  collection: string,
  docId: string,
  data: Record<string, unknown>,
  serverTimestampFields: string[],
  idToken: string,
): Promise<void> {
  const { documentsRoot, apiRoot } = getFirestoreBasePath();
  const commitUrl = `${apiRoot}:commit`;
  const docName = `${documentsRoot}/${collection}/${docId}`;
  const fieldPaths = Object.keys(data);

  const write: Record<string, unknown> = {
    update: {
      name: docName,
      fields: encodeFields(data),
    },
    updateMask: { fieldPaths },
    currentDocument: { exists: true },
  };

  if (serverTimestampFields.length > 0) {
    write.updateTransforms = serverTimestampFields.map((fieldPath) => ({
      fieldPath,
      setToServerValue: 'REQUEST_TIME',
    }));
  }

  const res = await fetch(commitUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ writes: [write] }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Firestore PATCH ${collection}/${docId} failed (${res.status}): ${text}`);
  }
}

export async function fsDeleteDoc(
  collection: string,
  docId: string,
  idToken: string,
): Promise<void> {
  const { apiRoot } = getFirestoreBasePath();
  const res = await fetch(
    `${apiRoot}/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${idToken}` },
    },
  );
  if (!res.ok && res.status !== 404) {
    const text = await res.text();
    throw new Error(`Firestore DELETE ${collection}/${docId} failed (${res.status}): ${text}`);
  }
}

export async function fsHasReadyContextDocument(idToken: string): Promise<boolean> {
  const { apiRoot } = getFirestoreBasePath();
  const queryUrl = `${apiRoot}:runQuery`;

  const body = {
    structuredQuery: {
      from: [{ collectionId: 'context_documents' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'status' },
          op: 'EQUAL',
          value: { stringValue: 'ready' },
        },
      },
      limit: 1,
    },
  };

  const res = await fetch(queryUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    return false;
  }

  const rows = (await res.json()) as Array<{ document?: { name?: string } }>;
  return rows.some((row) => Boolean(row.document?.name));
}
