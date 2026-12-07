# Foundation V1 Implementation Plan

> For agentic workers: use superpowers:executing-plans, task by task.

**Goal:** Establish identity, access grants and tenant isolation for Bia Sabino.
**Architecture:** Supabase Auth owns identities; PostgreSQL owns admin roles, product entitlements and workspace membership. Browser users have limited RLS-protected access; privileged provisioning is server-only.
**Tech Stack:** PostgreSQL/Supabase, Node.js >=20, Hostinger.
**Spec:** docs/superpowers/specs/2026-12-07-ecosystem-foundation-design.md

## Global constraints
- Only target project gntgpottpdtyrrytpaon. No GitHub-to-Supabase direct binding. No production main changes.
- Public repository: no passwords, secrets, private email or admin UUID in commits.
- No automatic API exposure. RLS on all exposed tables; explicit minimal grants.
- The connection in this chat lacks project access. SQL Editor installation candidate is kept under database/ rather than pretending a CLI-generated migration exists. Do not apply until target checked. Later reconcile with CLI migration history.

## Review focus
- Browser user cannot create admin roles, grant products or change membership.
- Workspace access requires both membership and current PRO entitlement.
- Expired or revoked entitlement denies workspace access.
- Unauthenticated users cannot read private tables.
- Existing coming-soon page remains untouched.

## Task 1 — Database contract and verification
Files: database/verify-foundation-v1.sql, database/foundation-v1.sql.
- [ ] Create verification queries that check expected tables, RLS, grants, initial product keys and policies; run against a clean staging database to observe missing objects before installation.
- [ ] Create transactional installation SQL for profiles, platform_admins, catalog_products, entitlements, workspaces and workspace_members; use UUIDs, FKs and constraints. Allow authenticated users to select their own rows, insert/update only safe profile columns, read active catalog and read their own workspace with current PRO entitlement. All other writes via trusted backend/SQL Editor. No public SECURITY DEFINER functions.
- [ ] Execute installation and verification on target or isolated Supabase test environment. Check actual authorization using two confirmed test accounts, one unentitled, one PRO; check that admin status cannot be self-assigned and revoked access blocks workspace. Capture output. No production access available from this chat; execution remains pending.
- [ ] Commit candidate scripts on feature branch, never main.

## Task 2 — Bootstrap admin
Files: database/README.md; operator-only SQL using a confirmed Auth UUID.
- [ ] Create admin account through Authentication > Users, confirm ownership, enable MFA before admin access in application.
- [ ] Insert admin UUID using privileged SQL Editor; verify only that UUID has admin status and no client write privilege. Do not store admin email in public repository.
- [ ] Confirm login via actual Auth account. Do not publish admin endpoint before server-side session validation and MFA enforcement.

## Task 3 — Application integration (next implementation stage)
Files: .env.example, server.js, src/auth/*, test/auth.test.js (exact interfaces to be finalized after DB verification).
- [ ] Add pinned Supabase client and lockfile; validate target URL, use publishable key for ordinary user session; keep secret key backend only.
- [ ] Test invalid/expired/missing token, unconfirmed user, non-admin, non-MFA admin and no entitlement. Implement authenticated login and protected session routes; admin status read server-side against database and MFA enforced. Do not log tokens. Add backend-only provisioning with strict authorization.
- [ ] Run unit and integration tests, preserve root page, then homologate in isolated deployment. Do not merge or deploy without user approval.

Status: scripts are candidates until executed and tested against real PostgreSQL/Supabase. No database or Auth changes made by this plan.
