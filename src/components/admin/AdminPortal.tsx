import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, BookOpen, SlidersHorizontal, Users, Wrench } from 'lucide-react';
import {
  listAllSkills,
  listAllUsers,
  listContextDocuments,
  listSystemPrompts,
  seedDefaultsViaClient,
} from '../../lib/firestoreData';
import type {
  AdvisorySkill,
  ContextDocument,
  SystemPromptDoc,
  UserProfile,
} from '../../shared/types';
import { ContextLibraryTab } from './ContextLibraryTab';
import { PromptStudioTab } from './PromptStudioTab';
import { SkillsManagerTab } from './SkillsManagerTab';
import { UsersAccessTab } from './UsersAccessTab';

type AdminTab = 'library' | 'prompts' | 'skills' | 'users';

interface AdminPortalProps {
  currentUser: UserProfile;
  onDataUpdated: () => Promise<void>;
}

export function AdminPortal({ currentUser, onDataUpdated }: AdminPortalProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('library');
  const [documents, setDocuments] = useState<ContextDocument[]>([]);
  const [prompts, setPrompts] = useState<SystemPromptDoc[]>([]);
  const [skills, setSkills] = useState<AdvisorySkill[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAllAdminData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [docsResult, promptsResult, skillsResult, usersResult] =
        await Promise.allSettled([
          listContextDocuments(true),
          listSystemPrompts(),
          listAllSkills(),
          listAllUsers(),
        ]);

      const errors: string[] = [];

      if (docsResult.status === 'fulfilled') {
        setDocuments(docsResult.value);
      } else {
        errors.push('Context Library');
      }

      let loadedPrompts =
        promptsResult.status === 'fulfilled' ? promptsResult.value : [];
      if (promptsResult.status === 'rejected') {
        errors.push('System Prompts');
      }

      let loadedSkills =
        skillsResult.status === 'fulfilled' ? skillsResult.value : [];
      if (skillsResult.status === 'rejected') {
        errors.push('Skills');
      }

      if (usersResult.status === 'fulfilled') {
        setUsers(usersResult.value);
      } else {
        errors.push('Users');
      }

      // Automatically seed default prompts & skills if empty on first admin visit
      if (
        (promptsResult.status === 'fulfilled' && loadedPrompts.length === 0) ||
        (skillsResult.status === 'fulfilled' && loadedSkills.length === 0)
      ) {
        try {
          const seeded = await seedDefaultsViaClient();
          if (seeded.promptsSeeded > 0) {
            loadedPrompts = await listSystemPrompts();
          }
          if (seeded.skillsSeeded > 0) {
            loadedSkills = await listAllSkills();
          }
        } catch (seedErr) {
          console.warn('Auto-seed in AdminPortal failed:', seedErr);
        }
      }

      setPrompts(loadedPrompts);
      setSkills(loadedSkills);

      if (errors.length > 0) {
        setLoadError(
          `Some admin sections failed to load (${errors.join(', ')}). Check your account permissions or reload.`,
        );
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllAdminData();
  }, [loadAllAdminData]);

  const handleRefreshDocs = async () => {
    const docsRes = await listContextDocuments(true);
    setDocuments(docsRes);
    await onDataUpdated();
  };

  const handleRefreshSkills = async () => {
    const skillsRes = await listAllSkills();
    setSkills(skillsRes);
    await onDataUpdated();
  };

  const handleRestoreDefaults = async () => {
    await seedDefaultsViaClient();
    const [promptsRes, skillsRes] = await Promise.all([
      listSystemPrompts(),
      listAllSkills(),
    ]);
    setPrompts(promptsRes);
    setSkills(skillsRes);
    await onDataUpdated();
  };

  const handleRefreshUsers = async () => {
    const usersRes = await listAllUsers();
    setUsers(usersRes);
  };

  const tabs: Array<{
    key: AdminTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'library', label: 'Context Library', icon: BookOpen },
    { key: 'prompts', label: 'Prompt Studio', icon: SlidersHorizontal },
    { key: 'skills', label: 'Skills Manager', icon: Wrench },
    { key: 'users', label: 'Users & Access', icon: Users },
  ];

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50">
      <div className="max-w-6xl mx-auto px-6 py-6 space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Admin Governance Portal</h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage indexed SAP Best Practices documents, system prompt versions, advisory skills,
            and consultant permissions.
          </p>
        </div>

        {loadError && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
        )}

        <div
          role="tablist"
          aria-label="Admin Portal sections"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-t-lg border-b-2 transition-colors whitespace-nowrap shrink-0 ${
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

        {activeTab === 'library' && (
          <ContextLibraryTab
            documents={documents}
            loading={loading}
            onRefresh={handleRefreshDocs}
          />
        )}

        {activeTab === 'prompts' && (
          <PromptStudioTab
            prompts={prompts}
            loading={loading}
            adminEmail={currentUser.email}
            onPromptsChanged={setPrompts}
            onRestoreDefaults={handleRestoreDefaults}
          />
        )}

        {activeTab === 'skills' && (
          <SkillsManagerTab skills={skills} onRefresh={handleRefreshSkills} />
        )}

        {activeTab === 'users' && (
          <UsersAccessTab
            users={users}
            currentAdminUid={currentUser.uid}
            onRefresh={handleRefreshUsers}
          />
        )}
      </div>
    </main>
  );
}
