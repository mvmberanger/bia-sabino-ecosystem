# Preview V1 — authentication

Status: implementation candidate, not published. Local Node.js 22 tests with mocked Supabase passed 7/7; the four tested files' Git blob hashes match the remote copies. Live Supabase calls, full existing repository test suite and deployment remain unverified.

Deploy this feature branch to a separate HTTPS Node.js Web App on Hostinger (proposed hostname bia-preview.mvbglobal.site, not provisioned). Do not switch the existing production application or merge main. Start with server.js / npm start, Node 22. Configure:
- SUPABASE_URL=https://gntgpottpdtyrrytpaon.supabase.co
- SUPABASE_PUBLISHABLE_KEY: the project's public key
- APP_ORIGIN: the exact HTTPS preview origin without trailing slash, for example https://bia-preview.mvbglobal.site
- PORT: provided by host; defaults to 3000.
No service key or DB password is needed for this preview. No direct connection from GitHub to Supabase is needed.

Check Auth > MFA TOTP enrollment and verification are enabled. Use the administrator already created in Auth with its private password. Visit /login; sign in, set up a time-based authenticator manually, enter the six-digit code, then /admin. Sign out. Sign back in and verify the existing factor. If setup fails or an unverified factor remains, investigate via Supabase Auth securely; never share the seed or password.

Preview routes: /login, /aluno (identity-only placeholder), /admin (role and verified TOTP/AAL2 required), /mfa, /logout. No privileged administrative writes or protected course content yet. Server-side login via native fetch REST (no new dependencies); only an access token in a secure HttpOnly SameSite Strict cookie, capped at 15 minutes; no refresh implementation in V1. No browser secrets, no self-signup UI or password reset yet. Sign-in throttling, session revocation checks and MFA recovery/lifecycle must be assessed before production. AAL2 gate on admin routes is not a substitute for authorization on future privileged operations and data.

Acceptance before production: existing landing page regression tests; real login, MFA enrollment/verification, expired/revoked access, account confirmation, separate workspaces and RLS checks, cross-origin rejection and session/logout validation. Verify Supabase project reference and preview host before testing. Never run changes against unrelated projects.
