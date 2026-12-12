import React, { useState } from 'react';
import { Shield, UserCheck } from 'lucide-react';
import { updateUserRole } from '../../lib/firestoreData';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../../shared/defaults';
import type { UserProfile, UserRole } from '../../shared/types';

interface UsersAccessTabProps {
  users: UserProfile[];
  currentAdminUid: string;
  onRefresh: () => Promise<void>;
}

export function UsersAccessTab({
  users,
  currentAdminUid,
  onRefresh,
}: UsersAccessTabProps) {
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);

  const handleToggleRole = async (target: UserProfile) => {
    const nextRole: UserRole = target.role === 'admin' ? 'consultant' : 'admin';
    setUpdatingUid(target.uid);
    try {
      await updateUserRole(target.uid, nextRole);
      await onRefresh();
    } finally {
      setUpdatingUid(null);
    }
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="p-5 border-b border-slate-200">
        <h2 className="text-base font-semibold text-slate-900">Users &amp; Access Governance</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Manage Consultant and Administrator roles. Administrators can index SAP documentation,
          version prompts, manage skills, and promote users.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <th className="py-2.5 px-5 font-semibold">Name</th>
              <th className="py-2.5 px-5 font-semibold">Email</th>
              <th className="py-2.5 px-5 font-semibold">Role</th>
              <th className="py-2.5 px-5 font-semibold">Joined</th>
              <th className="py-2.5 px-5 font-semibold text-right">Access Control</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {users.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-500">
                  No registered user profiles found.
                </td>
              </tr>
            ) : (
              users.map((u) => {
                const isSelf = u.uid === currentAdminUid;
                const isRootAdmin =
                  u.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
                const locked = isSelf || isRootAdmin;

                return (
                  <tr key={u.uid} className="hover:bg-slate-50/70">
                    <td className="py-3 px-5 font-medium text-slate-900 whitespace-nowrap">
                      {u.displayName}
                      {isSelf && (
                        <span className="ml-1.5 text-[11px] font-normal text-slate-400">(You)</span>
                      )}
                    </td>
                    <td className="py-3 px-5 text-slate-600 whitespace-nowrap">{u.email}</td>
                    <td className="py-3 px-5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 font-medium ${
                          u.role === 'admin' ? 'text-blue-700' : 'text-slate-700'
                        }`}
                      >
                        {u.role === 'admin' ? (
                          <Shield className="w-3.5 h-3.5" />
                        ) : (
                          <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                        )}
                        <span className="capitalize">{u.role}</span>
                      </span>
                    </td>
                    <td className="py-3 px-5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(u.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {locked ? (
                        <span className="text-[11px] text-slate-400">Protected</span>
                      ) : (
                        <button
                          type="button"
                          disabled={updatingUid === u.uid}
                          onClick={() => void handleToggleRole(u)}
                          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors"
                        >
                          {updatingUid === u.uid
                            ? 'Updating...'
                            : u.role === 'admin'
                              ? 'Demote to Consultant'
                              : 'Promote to Admin'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
