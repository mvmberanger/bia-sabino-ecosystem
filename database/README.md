# Database foundation V1

**Target:** project reference gntgpottpdtyrrytpaon only.
**Status:** installation candidate; not executed or validated against the target. The connected Supabase account lacks permission. No direct GitHub integration is required.

1. Confirm the project reference in the Supabase dashboard. Keep Data API enabled, automatic table grants disabled and automatic RLS enabled.
2. Run `verify-foundation-v1.sql` first; on a clean project the six objects should be absent. If any already exist, stop and reconcile.
3. Run `foundation-v1.sql` in the SQL Editor once, preferably first in an isolated test environment. It is transactional and intentionally fails on naming conflicts.
4. Run `verify-foundation-v1.sql` again: six tables present, RLS enabled for all, no anonymous table access, no full authenticated table writes. Only profiles should have authenticated column write access. Review returned policies.
5. In Authentication > Users, create the administrator account using a unique password kept outside this repository. Confirm the actual email owner and UUID. Enable MFA; do not expose an admin route before MFA enforcement is implemented.
6. Bootstrap the admin manually in the SQL Editor (replace UUID after verifying the Auth user's identity). Do not store the UUID or email in this public repo:

```sql
insert into public.platform_admins (user_id)
select id from auth.users
where id = '<CONFIRMED_AUTH_USER_UUID>'::uuid
  and email_confirmed_at is not null
on conflict (user_id) do nothing
returning user_id;
```

One returned UUID means a new grant; no returned row means already granted or not a confirmed user, so check privately. This is an authorization grant, not a login implementation. No browser permission to create roles or grant product access.

7. Before deployment, perform real authenticated integration tests for two separate workspaces, revoked/expired PRO, anonymous access, privilege escalation, profile edits and administrator MFA. Structural checks alone do not prove RLS isolation.
8. Configure SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in the Bia-only Hostinger environment when the application is implemented. Any secret key stays backend-only and out of GitHub. Do not touch other projects.

The scripts here are SQL Editor installation scripts, not recorded CLI migrations. Reconcile history before introducing automated migration deployment. The application login, provisioning endpoints, courses, checkout and PRO business tables are subsequent stages. The main branch and its coming-soon page are not modified.
