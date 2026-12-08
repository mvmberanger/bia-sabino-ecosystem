# V1.8 — effective product rights
Prerequisites: foundation, academy V1.4, PRO V1, purchase sources V1.7A.
- Reuse self-scoped my_effective_products_preview() as canonical effective product read. Rename not necessary; preserve its signature and permissions. Academy student policy, PRO gate and workspace policy use the same evaluator. Existing admin policies untouched. Manual and paid sources remain separate. No write permission to commercial tables yet.
- Switch auth.activeProducts to RPC only; fail closed on migration absence, never fall back to inconsistent authorization. Apply SQL before redeploy.
- Add self-scoped read of real order records on student dashboard, independent of manual entitlement status. Show paid/refunded/chargeback only if present.
- No production payment side effects. Next step: server-only transaction that processes current verified Cakto API state, binds orders to verified customer identity, handles independent grants, revocations, and onboarding. Require exact offer/amount/terms approval and real webhook/API tests.
- Verification: structural policy checks, SQL behavior test in transaction with two actual test accounts only after owner chooses accounts, mocked JS checks, real student browser test. Do not declare launch ready.
