import React from 'react';
import { LogOut } from 'lucide-react';
import type { UserProfile } from '../shared/types';

export type ActiveRoute = 'workbench' | 'admin';

interface TopNavProps {
  user: UserProfile;
  route: ActiveRoute;
  onNavigate: (route: ActiveRoute) => void;
  onSignOut: () => void;
}

export function TopNav({ user, route, onNavigate, onSignOut }: TopNavProps) {
  return (
    <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-8 shrink-0">
      {/* Zone 1: Single-line Brand Wordmark */}
      <a
        href="/"
        onClick={(e) => {
          e.preventDefault();
          onNavigate('workbench');
        }}
        className="font-semibold text-base tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        SAP Advisory Workbench
      </a>

      {/* Zone 2: Clean Single-Line Text Navigation */}
      <nav aria-label="Primary navigation" className="flex items-center gap-6 text-sm font-medium">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('workbench');
          }}
          aria-current={route === 'workbench' ? 'page' : undefined}
          className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
            route === 'workbench'
              ? 'border-blue-700 text-slate-900'
              : 'border-transparent text-slate-600 hover:text-slate-900'
          }`}
        >
          Workbench
        </a>
        {user.role === 'admin' && (
          <a
            href="/admin"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('admin');
            }}
            aria-current={route === 'admin' ? 'page' : undefined}
            className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              route === 'admin'
                ? 'border-blue-700 text-slate-900'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            Admin Portal
          </a>
        )}
      </nav>

      {/* Zone 3: User Identity & Sign Out Action */}
      <div className="flex items-center gap-4 shrink-0">
        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 whitespace-nowrap">
          <span className="font-medium text-slate-800 max-w-[160px] truncate">
            {user.displayName}
          </span>
          <span aria-hidden="true">·</span>
          <span className="capitalize">{user.role}</span>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          aria-label="Sign out"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </header>
  );
}
