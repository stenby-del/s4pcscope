import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_SKILLS,
  DEFAULT_SYSTEM_PROMPTS,
} from '../shared/defaults';
import type {
  AdvisorySkill,
  ContextDocument,
  DealSpace,
  PinnedScopeItem,
  PromptHistoryEntry,
  SkillCategory,
  SystemPromptDoc,
  UserProfile,
  UserRole,
  WorkbenchExecution,
} from '../shared/types';
import { slugifySkillName } from '../utils/sapUtils';
import { bootstrapSeedData } from './api';
import { db, handleFirestoreError, OperationType } from './firebase';

function formatTimestamp(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') {
    return val;
  }
  return new Date().toISOString();
}

export async function ensureUserProfile(firebaseUser: User): Promise<UserProfile> {
  const uid = firebaseUser.uid;
  const userRef = doc(db, 'users', uid);
  const path = `users/${uid}`;
  const isBootstrappedAdmin =
    firebaseUser.emailVerified &&
    firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  let profile: UserProfile | null = null;
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data();
      profile = {
        uid: String(data.uid ?? uid),
        email: String(data.email ?? firebaseUser.email ?? ''),
        displayName: String(data.displayName ?? firebaseUser.displayName ?? 'Consultant'),
        role: (data.role === 'admin' ? 'admin' : 'consultant') as UserRole,
        createdAt: formatTimestamp(data.createdAt),
      };

      // Ensure bootstrapped admin always has admin role
      if (isBootstrappedAdmin && profile.role !== 'admin') {
        await updateDoc(userRef, { role: 'admin' });
        profile.role = 'admin';
      }
    } else {
      const role: UserRole = isBootstrappedAdmin ? 'admin' : 'consultant';
      const displayName = (
        firebaseUser.displayName ||
        (isBootstrappedAdmin ? 'Admin' : firebaseUser.email?.split('@')[0] || 'Consultant')
      ).slice(0, 120);
      const email = (firebaseUser.email || '').slice(0, 254);

      await setDoc(userRef, {
        uid,
        email,
        displayName,
        role,
        createdAt: serverTimestamp(),
      });

      profile = {
        uid,
        email,
        displayName,
        role,
        createdAt: new Date().toISOString(),
      };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }

  // Idempotently seed default system_prompts and skills directly via client SDK when an admin signs in
  if (profile && profile.role === 'admin') {
    try {
      await seedDefaultsViaClient();
    } catch (seedErr) {
      console.warn('Client default seed check deferred:', seedErr);
      try {
        await bootstrapSeedData();
      } catch (apiSeedErr) {
        console.warn('Server bootstrap seed deferred:', apiSeedErr);
      }
    }
  }

  return profile!;
}

export async function seedDefaultsViaClient(): Promise<{
  promptsSeeded: number;
  skillsSeeded: number;
}> {
  let promptsSeeded = 0;
  let skillsSeeded = 0;

  for (const prompt of DEFAULT_SYSTEM_PROMPTS) {
    const ref = doc(db, 'system_prompts', prompt.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        id: prompt.id,
        name: prompt.name,
        description: prompt.description,
        content: prompt.content,
        temperature: prompt.temperature,
        version: 1,
        history: [],
        updatedAt: serverTimestamp(),
      });
      promptsSeeded += 1;
    }
  }

  for (const skill of DEFAULT_SKILLS) {
    const ref = doc(db, 'skills', skill.id);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        name: skill.name,
        slug: skill.slug,
        description: skill.description,
        category: skill.category,
        instructions: skill.instructions,
        defaultLobFilter: skill.defaultLobFilter,
        defaultDocTypeFilter: skill.defaultDocTypeFilter,
        enabled: skill.enabled,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      skillsSeeded += 1;
    }
  }

  return { promptsSeeded, skillsSeeded };
}

// ---------------------------------------------------------------------------
// Deals
// ---------------------------------------------------------------------------
export async function listUserDeals(uid: string): Promise<DealSpace[]> {
  const path = 'deals';
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    const deals: DealSpace[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId ?? uid),
        clientName: String(data.clientName ?? ''),
        industry: String(data.industry ?? ''),
        currentLandscape: String(data.currentLandscape ?? ''),
        strategicDrivers: String(data.strategicDrivers ?? ''),
        pinnedScopeItems: Array.isArray(data.pinnedScopeItems)
          ? (data.pinnedScopeItems as PinnedScopeItem[])
          : [],
        createdAt: formatTimestamp(data.createdAt),
        updatedAt: formatTimestamp(data.updatedAt),
      };
    });
    return deals.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createDealSpace(
  uid: string,
  input: {
    clientName: string;
    industry: string;
    currentLandscape: string;
    strategicDrivers: string;
  },
): Promise<DealSpace> {
  const path = 'deals';
  try {
    const payload = {
      userId: uid,
      clientName: input.clientName.trim().slice(0, 160),
      industry: input.industry.trim().slice(0, 120),
      currentLandscape: input.currentLandscape.trim().slice(0, 1000),
      strategicDrivers: input.strategicDrivers.trim().slice(0, 2000),
      pinnedScopeItems: [] as PinnedScopeItem[],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const docRef = await addDoc(collection(db, path), payload);
    const nowIso = new Date().toISOString();
    return {
      id: docRef.id,
      userId: uid,
      clientName: payload.clientName,
      industry: payload.industry,
      currentLandscape: payload.currentLandscape,
      strategicDrivers: payload.strategicDrivers,
      pinnedScopeItems: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateDealSpace(
  dealId: string,
  updates: Partial<
    Pick<
      DealSpace,
      'clientName' | 'industry' | 'currentLandscape' | 'strategicDrivers' | 'pinnedScopeItems'
    >
  >,
): Promise<void> {
  const path = `deals/${dealId}`;
  try {
    const sanitized: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (updates.clientName !== undefined) {
      sanitized.clientName = updates.clientName.trim().slice(0, 160);
    }
    if (updates.industry !== undefined) {
      sanitized.industry = updates.industry.trim().slice(0, 120);
    }
    if (updates.currentLandscape !== undefined) {
      sanitized.currentLandscape = updates.currentLandscape.trim().slice(0, 1000);
    }
    if (updates.strategicDrivers !== undefined) {
      sanitized.strategicDrivers = updates.strategicDrivers.trim().slice(0, 2000);
    }
    if (updates.pinnedScopeItems !== undefined) {
      sanitized.pinnedScopeItems = updates.pinnedScopeItems.slice(0, 60).map((item) => ({
        id: item.id.trim().toUpperCase().slice(0, 32),
        title: item.title.trim().slice(0, 200),
        fit: item.fit.trim().slice(0, 64),
        notes: item.notes.trim().slice(0, 1000),
      }));
    }
    await updateDoc(doc(db, 'deals', dealId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteDealSpace(dealId: string): Promise<void> {
  const path = `deals/${dealId}`;
  try {
    await deleteDoc(doc(db, 'deals', dealId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// Executions
// ---------------------------------------------------------------------------
export async function listDealExecutions(
  uid: string,
  dealId: string,
): Promise<WorkbenchExecution[]> {
  const path = 'executions';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', uid),
      where('dealId', '==', dealId),
      limit(30),
    );
    const snap = await getDocs(q);
    const items: WorkbenchExecution[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        dealId: String(data.dealId ?? dealId),
        userId: String(data.userId ?? uid),
        toolOrSkillName: String(data.toolOrSkillName ?? ''),
        userInput: String(data.userInput ?? ''),
        outputText: String(data.outputText ?? ''),
        citations: Array.isArray(data.citations) ? data.citations : [],
        createdAt: formatTimestamp(data.createdAt),
      };
    });
    return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------
export async function listEnabledSkills(): Promise<AdvisorySkill[]> {
  const path = 'skills';
  try {
    const q = query(collection(db, path), where('enabled', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name ?? ''),
          slug: String(data.slug ?? d.id),
          description: String(data.description ?? ''),
          category: (data.category ?? 'Advisory') as SkillCategory,
          instructions: String(data.instructions ?? ''),
          defaultLobFilter: String(data.defaultLobFilter ?? ''),
          defaultDocTypeFilter: String(data.defaultDocTypeFilter ?? ''),
          enabled: Boolean(data.enabled),
          createdAt: formatTimestamp(data.createdAt),
          updatedAt: formatTimestamp(data.updatedAt),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function listAllSkills(): Promise<AdvisorySkill[]> {
  const path = 'skills';
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name ?? ''),
          slug: String(data.slug ?? d.id),
          description: String(data.description ?? ''),
          category: (data.category ?? 'Advisory') as SkillCategory,
          instructions: String(data.instructions ?? ''),
          defaultLobFilter: String(data.defaultLobFilter ?? ''),
          defaultDocTypeFilter: String(data.defaultDocTypeFilter ?? ''),
          enabled: Boolean(data.enabled),
          createdAt: formatTimestamp(data.createdAt),
          updatedAt: formatTimestamp(data.updatedAt),
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createSkill(input: {
  name: string;
  description: string;
  category: SkillCategory;
  instructions: string;
  defaultLobFilter: string;
  defaultDocTypeFilter: string;
  enabled: boolean;
}): Promise<AdvisorySkill> {
  const path = 'skills';
  try {
    const name = input.name.trim().slice(0, 120);
    const slug = slugifySkillName(name);
    const payload = {
      name,
      slug,
      description: input.description.trim().slice(0, 600),
      category: input.category,
      instructions: input.instructions.trim().slice(0, 30000),
      defaultLobFilter: input.defaultLobFilter.trim().slice(0, 64),
      defaultDocTypeFilter: input.defaultDocTypeFilter.trim().slice(0, 64),
      enabled: Boolean(input.enabled),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const docRef = await addDoc(collection(db, path), payload);
    const nowIso = new Date().toISOString();
    return {
      id: docRef.id,
      ...payload,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSkill(
  skillId: string,
  input: Partial<{
    name: string;
    description: string;
    category: SkillCategory;
    instructions: string;
    defaultLobFilter: string;
    defaultDocTypeFilter: string;
    enabled: boolean;
  }>,
): Promise<void> {
  const path = `skills/${skillId}`;
  try {
    const sanitized: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    if (input.name !== undefined) {
      const name = input.name.trim().slice(0, 120);
      sanitized.name = name;
      sanitized.slug = slugifySkillName(name);
    }
    if (input.description !== undefined) {
      sanitized.description = input.description.trim().slice(0, 600);
    }
    if (input.category !== undefined) {
      sanitized.category = input.category;
    }
    if (input.instructions !== undefined) {
      sanitized.instructions = input.instructions.trim().slice(0, 30000);
    }
    if (input.defaultLobFilter !== undefined) {
      sanitized.defaultLobFilter = input.defaultLobFilter.trim().slice(0, 64);
    }
    if (input.defaultDocTypeFilter !== undefined) {
      sanitized.defaultDocTypeFilter = input.defaultDocTypeFilter.trim().slice(0, 64);
    }
    if (input.enabled !== undefined) {
      sanitized.enabled = Boolean(input.enabled);
    }
    await updateDoc(doc(db, 'skills', skillId), sanitized);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSkill(skillId: string): Promise<void> {
  const path = `skills/${skillId}`;
  try {
    await deleteDoc(doc(db, 'skills', skillId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ---------------------------------------------------------------------------
// System Prompts (Admin Prompt Studio)
// ---------------------------------------------------------------------------
export async function listSystemPrompts(): Promise<SystemPromptDoc[]> {
  const path = 'system_prompts';
  try {
    const q = query(collection(db, path), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id ?? d.id),
        name: String(data.name ?? d.id),
        description: String(data.description ?? ''),
        content: String(data.content ?? ''),
        temperature: typeof data.temperature === 'number' ? data.temperature : 0.2,
        version: typeof data.version === 'number' ? data.version : 1,
        history: Array.isArray(data.history) ? (data.history as PromptHistoryEntry[]) : [],
        updatedAt: formatTimestamp(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createSystemPrompt(input: {
  id: string;
  name: string;
  description: string;
  content: string;
  temperature: number;
}): Promise<SystemPromptDoc> {
  const safeId = input.id
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);

  if (!safeId) {
    throw new Error('Prompt ID must contain letters, numbers, underscores, or hyphens.');
  }

  const path = `system_prompts/${safeId}`;
  try {
    const ref = doc(db, 'system_prompts', safeId);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      throw new Error(`A system prompt with ID "${safeId}" already exists.`);
    }

    const name = input.name.trim().slice(0, 120);
    const description = input.description.trim().slice(0, 500);
    const content = input.content.trim().slice(0, 20000);
    const temperature = Math.round(Math.max(0, Math.min(1, input.temperature)) * 100) / 100;

    if (!name || !content) {
      throw new Error('Prompt name and instructions are required.');
    }

    await setDoc(ref, {
      id: safeId,
      name,
      description,
      content,
      temperature,
      version: 1,
      history: [],
      updatedAt: serverTimestamp(),
    });

    return {
      id: safeId,
      name,
      description,
      content,
      temperature,
      version: 1,
      history: [],
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveSystemPromptVersion(
  current: SystemPromptDoc,
  newContent: string,
  newTemperature: number,
  updatedBy: string,
  meta?: { name?: string; description?: string },
): Promise<SystemPromptDoc> {
  const path = `system_prompts/${current.id}`;
  try {
    const historyEntry: PromptHistoryEntry = {
      version: current.version,
      content: current.content.slice(0, 20000),
      updatedAt: current.updatedAt || new Date().toISOString(),
      updatedBy: updatedBy.slice(0, 160),
    };
    const nextHistory = [historyEntry, ...current.history].slice(0, 50);
    const nextVersion = current.version + 1;
    const clampedTemp = Math.round(Math.max(0, Math.min(1, newTemperature)) * 100) / 100;
    const trimmedContent = newContent.trim().slice(0, 20000);
    const nextName = (meta?.name ?? current.name).trim().slice(0, 120) || current.name;
    const nextDescription = (meta?.description ?? current.description).trim().slice(0, 500);

    await updateDoc(doc(db, 'system_prompts', current.id), {
      name: nextName,
      description: nextDescription,
      content: trimmedContent,
      temperature: clampedTemp,
      version: nextVersion,
      history: nextHistory,
      updatedAt: serverTimestamp(),
    });

    return {
      ...current,
      name: nextName,
      description: nextDescription,
      content: trimmedContent,
      temperature: clampedTemp,
      version: nextVersion,
      history: nextHistory,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Context Documents
// ---------------------------------------------------------------------------
export async function listContextDocuments(isAdmin: boolean): Promise<ContextDocument[]> {
  const path = 'context_documents';
  try {
    const q = isAdmin
      ? query(collection(db, path), limit(200))
      : query(collection(db, path), where('status', '==', 'ready'), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          fileName: String(data.fileName ?? ''),
          geminiDocumentName: String(data.geminiDocumentName ?? ''),
          scopeItemId: String(data.scopeItemId ?? ''),
          lob: data.lob,
          docType: data.docType,
          release: String(data.release ?? ''),
          fileSize: typeof data.fileSize === 'number' ? data.fileSize : 0,
          status: data.status ?? 'indexing',
          errorMessage: String(data.errorMessage ?? ''),
          uploadedBy: String(data.uploadedBy ?? ''),
          createdAt: formatTimestamp(data.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ---------------------------------------------------------------------------
// Users & Access (Admin Only)
// ---------------------------------------------------------------------------
export async function listAllUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          uid: String(data.uid ?? d.id),
          email: String(data.email ?? ''),
          displayName: String(data.displayName ?? ''),
          role: (data.role === 'admin' ? 'admin' : 'consultant') as UserRole,
          createdAt: formatTimestamp(data.createdAt),
        };
      })
      .sort((a, b) => a.email.localeCompare(b.email));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateUserRole(uid: string, role: UserRole): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), { role });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
