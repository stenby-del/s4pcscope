import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { AdvisoryWorkbench } from './components/AdvisoryWorkbench';
import { AuthScreen } from './components/AuthScreen';
import { DealSidebar } from './components/DealSidebar';
import { ScopeBasketDrawer } from './components/ScopeBasketDrawer';
import { TopNav, type ActiveRoute } from './components/TopNav';
import { AdminPortal } from './components/admin/AdminPortal';
import { auth } from './lib/firebase';
import {
  createDealSpace,
  deleteDealSpace,
  ensureUserProfile,
  listContextDocuments,
  listDealExecutions,
  listEnabledSkills,
  listUserDeals,
  updateDealSpace,
} from './lib/firestoreData';
import type {
  AdvisorySkill,
  DealSpace,
  PinnedScopeItem,
  UserProfile,
  WorkbenchExecution,
} from './shared/types';

function readRouteFromPath(): ActiveRoute {
  return window.location.pathname.startsWith('/admin') ? 'admin' : 'workbench';
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [route, setRoute] = useState<ActiveRoute>(readRouteFromPath);

  // Workbench data
  const [deals, setDeals] = useState<DealSpace[]>([]);
  const [activeDealId, setActiveDealId] = useState<string | null>(null);
  const [skills, setSkills] = useState<AdvisorySkill[]>([]);
  const [executions, setExecutions] = useState<WorkbenchExecution[]>([]);
  const [readyDocCount, setReadyDocCount] = useState(0);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [basketOpen, setBasketOpen] = useState(true);

  useEffect(() => {
    const onPopState = () => setRoute(readRouteFromPath());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback(
    (target: ActiveRoute) => {
      const safeTarget: ActiveRoute =
        target === 'admin' && profile?.role !== 'admin' ? 'workbench' : target;
      const nextPath = safeTarget === 'admin' ? '/admin' : '/';
      if (window.location.pathname !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
      setRoute(safeTarget);
    },
    [profile?.role],
  );

  // Guard /admin route if a non-admin visits it directly
  useEffect(() => {
    if (profile && profile.role !== 'admin' && route === 'admin') {
      window.history.replaceState({}, '', '/');
      setRoute('workbench');
    }
  }, [profile, route]);

  const loadWorkspaceData = useCallback(async (uid: string, isAdmin: boolean) => {
    setLoadingWorkspace(true);
    try {
      const [dealsRes, skillsRes, docsRes] = await Promise.all([
        listUserDeals(uid),
        listEnabledSkills(),
        listContextDocuments(isAdmin),
      ]);
      setDeals(dealsRes);
      setActiveDealId((prev) =>
        prev && dealsRes.some((d) => d.id === prev) ? prev : (dealsRes[0]?.id ?? null),
      );
      setSkills(skillsRes);
      setReadyDocCount(docsRes.filter((d) => d.status === 'ready').length);
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  // Firebase Auth Subscription
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setDeals([]);
        setActiveDealId(null);
        setSkills([]);
        setExecutions([]);
        setAuthReady(true);
        return;
      }

      if (!user.emailVerified) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      try {
        const userProfile = await ensureUserProfile(user);
        setProfile(userProfile);
        setAuthReady(true);
        await loadWorkspaceData(userProfile.uid, userProfile.role === 'admin');
      } catch (err) {
        console.error('Failed to initialize user profile:', err);
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, [loadWorkspaceData]);

  // Load execution history when active deal changes
  useEffect(() => {
    if (!profile || !activeDealId) {
      setExecutions([]);
      return;
    }
    let cancelled = false;
    void listDealExecutions(profile.uid, activeDealId).then((res) => {
      if (!cancelled) setExecutions(res);
    });
    return () => {
      cancelled = true;
    };
  }, [profile, activeDealId]);

  const handleRefreshVerification = async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    if (auth.currentUser.emailVerified) {
      const userProfile = await ensureUserProfile(auth.currentUser);
      setFirebaseUser(auth.currentUser);
      setProfile(userProfile);
      await loadWorkspaceData(userProfile.uid, userProfile.role === 'admin');
    }
  };

  const activeDeal = deals.find((d) => d.id === activeDealId) ?? null;

  const handleCreateDeal = async (input: {
    clientName: string;
    industry: string;
    currentLandscape: string;
    strategicDrivers: string;
  }) => {
    if (!profile) return;
    const created = await createDealSpace(profile.uid, input);
    setDeals((prev) => [created, ...prev]);
    setActiveDealId(created.id);
  };

  const handleUpdateDealContext = async (
    dealId: string,
    updates: {
      clientName: string;
      industry: string;
      currentLandscape: string;
      strategicDrivers: string;
    },
  ) => {
    await updateDealSpace(dealId, updates);
    setDeals((prev) =>
      prev.map((d) =>
        d.id === dealId ? { ...d, ...updates, updatedAt: new Date().toISOString() } : d,
      ),
    );
  };

  const handleDeleteDeal = async (dealId: string) => {
    await deleteDealSpace(dealId);
    setDeals((prev) => {
      const remaining = prev.filter((d) => d.id !== dealId);
      if (activeDealId === dealId) {
        setActiveDealId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  };

  const handleUpdatePinnedItems = async (items: PinnedScopeItem[]) => {
    if (!activeDeal) return;
    await updateDealSpace(activeDeal.id, { pinnedScopeItems: items });
    setDeals((prev) =>
      prev.map((d) =>
        d.id === activeDeal.id
          ? { ...d, pinnedScopeItems: items, updatedAt: new Date().toISOString() }
          : d,
      ),
    );
  };

  const handlePinScopeItem = async (item: PinnedScopeItem) => {
    if (!activeDeal) return;
    if (activeDeal.pinnedScopeItems.some((i) => i.id.toUpperCase() === item.id.toUpperCase())) {
      return;
    }
    const nextItems = [...activeDeal.pinnedScopeItems, item];
    await handleUpdatePinnedItems(nextItems);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
          <span>Initializing SAP Advisory Workbench...</span>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return <AuthScreen />;
  }

  if (!firebaseUser.emailVerified) {
    return (
      <AuthScreen
        unverifiedUser={firebaseUser}
        onVerificationRefresh={handleRefreshVerification}
      />
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
          <span>Loading user workspace...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-slate-50 overflow-hidden">
      <TopNav
        user={profile}
        route={route}
        onNavigate={navigate}
        onSignOut={() => void signOut(auth)}
      />

      {route === 'admin' && profile.role === 'admin' ? (
        <AdminPortal
          currentUser={profile}
          onDataUpdated={async () => {
            await loadWorkspaceData(profile.uid, true);
          }}
        />
      ) : (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-y-auto lg:overflow-hidden">
          <DealSidebar
            deals={deals}
            activeDeal={activeDeal}
            loading={loadingWorkspace}
            onSelectDeal={setActiveDealId}
            onCreateDeal={handleCreateDeal}
            onUpdateDeal={handleUpdateDealContext}
            onDeleteDeal={handleDeleteDeal}
          />
          <AdvisoryWorkbench
            deal={activeDeal}
            skills={skills}
            executions={executions}
            readyDocCount={readyDocCount}
            onPinScopeItem={handlePinScopeItem}
            onExecutionCreated={(exec) => setExecutions((prev) => [exec, ...prev])}
          />
          <ScopeBasketDrawer
            deal={activeDeal}
            open={basketOpen}
            onToggle={() => setBasketOpen((prev) => !prev)}
            onUpdatePinnedItems={handleUpdatePinnedItems}
          />
        </div>
      )}
    </div>
  );
}
