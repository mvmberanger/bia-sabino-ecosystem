# Auth Preview V1.1 — persistent sessions

Pre-launch homologation on the existing Bia hostname, as authorized by the owner. No additional Hostinger slot or subdomain. No traffic or sales until acceptance. Local Node 22 auth tests: 15/15 passed against mocked Supabase; two locally added test cases are not yet in the remote branch. Live login, database authorization, complete repository regression suite and deployment remain unverified.

## Environment
Set these on the Bia-only HTTPS Node app:
- SUPABASE_URL=https://gntgpottpdtyrrytpaon.supabase.co
- SUPABASE_PUBLISHABLE_KEY: public key from the Bia project.
- APP_ORIGIN=https://biasabino.mvbglobal.site (no trailing slash).
- SESSION_SECRET: unique 32-byte base64url random key, generated privately using Node:
  node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
- PORT: host-provided, default 3000.

Keep SESSION_SECRET only in Hostinger environment settings; never commit, paste into chat, or rotate unless invalidating all existing application cookies is intended. No Supabase secret key needed for the current preview. No SQL or GitHub/Supabase link required for this change.

## Policy
Student: absolute maximum 30 days from login. Admin: absolute maximum 8 hours from login, verified TOTP and AAL2 for admin routes. Refresh occurs as needed on protected requests, not by extending these deadlines. Role changes require a new login. Auth identity and admin role checked on each protected request. Student dashboard reads current active entitlements and excludes revoked, expired, future, or inactive products. Access and refresh tokens reside inside an authenticated encrypted HttpOnly Secure SameSite=Strict cookie. Old preview sessions require new sign-in. Logout attempts Supabase local revocation and clears the browser cookie. This does not guarantee immediate invalidation of a stolen unexpired access token; strict live session revocation and MFA recovery need integration tests before production. Concurrent refreshes are coalesced per Node process; cross-instance rotation behavior requires testing.

## Pending
Actual Cakto webhook and automatic refund-to-entitlement updates are not implemented. Course and PRO protected content/routes and administrative write operations remain to be built; each must re-check permissions server-side. Real Auth password and MFA flows, session refresh and expiry, logout, two-account isolation, password recovery, rate limiting, deployment and complete repository regression suite must be validated before launch. The existing hostname is the pre-launch test environment. Keep the Coming Soon homepage and checkout disabled until acceptance; no commercial launch before verification.
