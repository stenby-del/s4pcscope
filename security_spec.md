# Security Specification — SAP S/4HANA Public Cloud Advisory Workbench

## 1. Data Invariants
1. **User Profile & RBAC Integrity**: A user document at `users/{uid}` may only be read by its owner (`request.auth.uid == uid`) or an verified administrator. A non-admin user can never create a profile with `role: "admin"` or escalate their own `role`. Only the bootstrapped administrator (`stenby@gmail.com` with `email_verified == true`) or an existing administrator may hold or grant `role: "admin"`.
2. **Admin-Only Governance Collections**: Only verified administrators may write to `settings/file_search`, `context_documents/{docId}`, `system_prompts/{promptId}`, and `skills/{skillId}`.
3. **Scoped Library & Skills Visibility**: Consultants may only list `context_documents` with `status == "ready"` and `skills` with `enabled == true`; administrators may list all records.
4. **Deal Space Ownership**: A `deals/{dealId}` document belongs strictly to `userId` (`userId` and `createdAt` are immutable after creation). Consultants may only read, list, update, or delete their own deals.
5. **Execution Relational Integrity**: Every `executions/{execId}` document must reference an existing `deals/{dealId}` owned by the caller (or admin), has an immutable audit trail (`allow update: if false`), and uses server timestamps (`request.time`).
6. **Volumetric & Key Guarding**: All document IDs match `^[a-zA-Z0-9_\-]+$` (max 128 chars), every string enforces `.size()` bounds matching `firebase-blueprint.json`, every array enforces a strict maximum length, and all creates/updates enforce `hasOnly` allowlists to block shadow fields.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Assigned Admin Escalation (Create)**: Non-admin user attempts `create` on `users/{uid}` with `{ role: "admin" }`. Must return `PERMISSION_DENIED`.
2. **Self-Assigned Admin Escalation (Update)**: Consultant attempts `update` on own `users/{uid}` changing `role` from `"consultant"` to `"admin"`. Must return `PERMISSION_DENIED`.
3. **Email Spoofing Attack**: Caller with `email: "stenby@gmail.com"` and `email_verified: false` attempts admin read/write on `users` or `system_prompts`. Must return `PERMISSION_DENIED`.
4. **PII Cross-User Read**: Consultant A attempts `get` on `users/{consultantB}` or `list` on `/users`. Must return `PERMISSION_DENIED`.
5. **Shadow Field Injection on Deal**: Consultant attempts `create` or `update` on `deals/{dealId}` adding an undeclared ghost key `isApproved: true`. Must return `PERMISSION_DENIED`.
6. **Owner Immutability Hijack**: Consultant attempts `update` on `deals/{dealId}` changing `userId` to another user's UID. Must return `PERMISSION_DENIED`.
7. **Orphaned Execution Injection**: Consultant attempts `create` on `executions/{execId}` referencing a non-existent `dealId` or another consultant's `dealId`. Must return `PERMISSION_DENIED`.
8. **Execution Audit Tampering**: Consultant attempts `update` on `executions/{execId}` to alter `outputText`. Must return `PERMISSION_DENIED`.
9. **Unauthorized Prompt Tampering**: Consultant attempts `update` on `system_prompts/global_persona`. Must return `PERMISSION_DENIED`.
10. **Disabled Skill Scraping**: Consultant attempts `get` or `list` on `skills/{skillId}` where `enabled == false`. Must return `PERMISSION_DENIED`.
11. **ID Poisoning / Resource Exhaustion**: Attacker attempts `create` with a 200-char invalid `dealId` or a `clientName` exceeding 160 chars or >60 `pinnedScopeItems`. Must return `PERMISSION_DENIED`.
12. **Client-Forged Timestamp**: Caller attempts `create` on `deals/{dealId}` with a client-supplied past timestamp instead of `request.time`. Must return `PERMISSION_DENIED`.
