# Draftly Production-Readiness Audit

**Audit date:** 2026-12-12  
**Branch:** `fix/draftly-production-readiness`  
**Scope:** Frontend, Express API, authentication/session handling, Supabase schema and Storage, payments, CI/deployment configuration, migrations, tests, and static performance/accessibility checks.

The audit used repository inspection, Node.js 22 tests, lint, dependency audit, a production frontend build, an isolated PostgreSQL 15.19 instance, and a local responsive browser check. No production service, database, credential, or paid feature was accessed. The source SQLite database was not available.

## Executive Summary

Three verified defects were fixed on this branch: direct Supabase writes could bypass article sanitization; CSP depended on unsafe inline scripts; and valid Razorpay signatures were decoded incorrectly. Payment verification also compared historical orders with the current plan price. Supabase image uploads and the core OAuth/article workflows have code-level or mocked regression coverage.

Two verified items remain open and are tracked for follow-up:

1. The SQLite-to-Supabase transfer covers only profiles, categories, articles, comments, likes, and newsletter subscriptions. Contact messages, payment/membership/audit records, and local media are not transferred. SQLite sessions should not be copied because they contain authentication tokens.
2. Line coverage is below the requested 90%; the latest Node.js 22 CI result is 79.00%. CI has no coverage threshold.
The owner decision is to keep Supabase preview branches disabled and use isolated local PostgreSQL migration validation as the CI substitute. No project setting or paid service was changed; the decision is recorded in [#20](https://github.com/ridhamgupta020-ai/Blogging-Platform/issues/20).

No evidence established a live deployment defect. Live OAuth, email reset, Razorpay credentials, Vercel/Render environment values, and Supabase project settings were not tested.

## Findings

### SEC-001 — High — Stored XSS through direct Supabase article writes — Fixed in branch; production migration pending

- **Affected files:** `supabase/migrations/20261102000100_shared_content.sql`, new `supabase/migrations/20261104000100_restrict_direct_blog_writes.sql`, `Backend/services/supabase-content.js`, `Backend/services/public-pages.js`, `server.js`, `Frontend/js/blog-page.js`.
- **Evidence:** The earlier migration granted authenticated users article insert/update/delete privileges. A user could write unsanitized `blogs.content` directly with Supabase Auth, bypassing Express. Article content is rendered as HTML in server and browser views.
- **Root cause:** Sanitization was enforced at the application write boundary only, while Supabase granted a second, client-accessible write path.
- **Fix:** The additive migration revokes direct article writes from `anon` and `authenticated` and grants writes to `service_role`. A shared allowlist sanitizer now runs on API reads, Supabase mappings, and server-rendered articles, protecting existing unsafe rows as well.
- **Verification:** Regression tests inject script and event-handler payloads through direct database-style content and assert they are removed while safe formatting remains. All migrations applied twice to isolated PostgreSQL 15.19; public reads and service-role writes remained available, and client writes were denied.
- **Release limitation:** The migration has not been applied to any live Supabase project. Keep the issue open until reviewed and deployed with the normal approval/backup process.

### SEC-002 — Medium — CSP allowed inline JavaScript — Fixed

- **Affected files:** `server.js`, `Frontend/pages/about.html`, `Frontend/pages/short.html`, `Frontend/pages/editor.html`, `Frontend/js/about-page.js`, `Frontend/js/editor-page.js`.
- **Evidence:** `script-src` included `'unsafe-inline'`; two pages contained inline scripts and the editor used inline event-handler attributes.
- **Root cause:** Older page-specific behavior and editor toolbar controls were embedded in HTML.
- **Fix:** Moved page logic into same-origin JavaScript, replaced editor inline event handlers with data attributes and delegated listeners, and removed `'unsafe-inline'` from `script-src`.
- **Verification:** API tests assert the response CSP no longer permits inline scripts; repository scan found no executable inline scripts or inline event-handler attributes in page HTML.

### PAY-001 — Medium — Valid Razorpay HMAC signatures rejected — Fixed

- **Affected files:** `Backend/routes/api.js`, `Backend/tests/api.test.js`.
- **Evidence:** Razorpay sends a 64-character hexadecimal SHA-256 signature, but verification compared its UTF-8 bytes with the raw 32-byte HMAC digest, so valid signatures failed.
- **Root cause:** The supplied hex digest was decoded using the wrong encoding.
- **Fix:** Validate the 64-hex-character format and decode using `"hex"` before constant-time comparison.
- **Verification:** A mocked checkout/order followed by a locally generated valid Razorpay HMAC activates the paid plan; invalid signatures remain rejected.

### PAY-002 — Medium — Repricing could reject an already-created order — Fixed

- **Affected files:** `Backend/routes/api.js`, `Backend/tests/api.test.js`.
- **Evidence:** Verification compared the stored order amount against the current plan price; an admin price update between order creation and payment invalidated the customer's original order.
- **Root cause:** The current catalog price was used instead of the immutable transaction amount.
- **Fix:** Match the selected plan by its stored plan ID and record the transaction's stored amount as the amount paid.
- **Verification:** Regression test creates a 500 INR order, changes the plan price to 600 INR, and verifies the original signed payment for 500 INR.

### DATA-001 — High — SQLite-to-Supabase cutover does not cover all persisted data — Open

- **Affected files:** `Backend/config/database.js`, `scripts/migrate-sqlite-to-supabase.js`, `supabase/migrations/`.
- **Evidence:** The SQLite schema includes contact messages, membership assignments, payment transactions, webhook events, and membership audit records. The migration script transfers profiles, categories, articles, comments, likes, and newsletter subscriptions only. Local upload files are not copied to Supabase Storage; the Supabase profile migration drops local-path avatar values. No complete destination schema/copy path exists for the omitted records.
- **Root cause:** Content migration was implemented as a partial first phase, not a complete application-data cutover.
- **Impact:** Switching reads/writes or retiring SQLite before completing and reconciling these categories would leave records or media behind. Sessions contain Supabase access/refresh tokens and should be invalidated/re-authenticated rather than copied.
- **Recommended solution:** Inventory and reconcile source/target row counts; design a privacy-safe migration for contact/payment/audit data; upload and verify referenced media; validate identity mappings against confirmed Supabase users; retain SQLite and a rollback window. No production migration was run.
- **Verification:** The dry-run now works without Supabase credentials, reports the uncovered categories, and apply mode requires explicit `MIGRATION_APPROVED=true` plus a separate SQLite backup whose integrity and row counts match the source. Those controls do not make the current partial data migration complete.
- **Tracking:** [#17 — Complete the SQLite-to-Supabase data cutover safely](https://github.com/ridhamgupta020-ai/Blogging-Platform/issues/17).

### QA-001 — Medium — Coverage is below the requested 90% — Open

- **Affected files:** `package.json`, `.github/workflows/ci.yml`, `Backend/tests/`, `scripts/`.
- **Evidence:** The required Node.js 22 GitHub Actions run reports **79.00% lines, 58.87% branches, and 74.41% functions** across instrumented files. A separate local Node.js 24 run reports **72.51% lines, 52.70% branches, and 67.47% functions**. The project remains below the requested 90% on both runtimes.
- **Root cause:** Production Supabase, migration-apply, OAuth recovery, and several error/edge paths are not exercised by the current automated suite.
- **Recommended solution:** Add focused tests for uncovered production data paths and establish a meaningful coverage threshold without excluding production modules or weakening tests.
- **Verification:** The current suite passes, but the 90% target is not met. No threshold was added to disguise this result.
- **Tracking:** [#16 — Raise meaningful coverage to 90% and enforce it in CI](https://github.com/ridhamgupta020-ai/Blogging-Platform/issues/16).

### OPS-001 — Low — Supabase PR preview branches are disabled — Decision accepted

- **Affected area:** Supabase project integration settings and PR migration validation.
- **Evidence:** The Supabase Preview check for PR #18 reports, “Creating a new preview branch per PR is disabled. You can re-enable it in Project Integrations Settings.” The check is skipped, not failed.
- **Root cause:** Preview-branch creation is disabled for this Supabase project integration.
- **Impact:** PRs do not get an ephemeral Supabase database preview. Migrations were instead applied twice to an isolated local PostgreSQL 15.19 instance, which does not validate the live project's dashboard settings or provider behavior.
- **Decision:** Keep preview-branch creation disabled; use isolated local PostgreSQL migration validation as the intended CI substitute.
- **Verification:** The owner chose to keep the integration disabled. No Supabase project setting or paid feature was changed.
- **Tracking:** Decision recorded in [#20 — Review the disabled Supabase preview-branch integration](https://github.com/ridhamgupta020-ai/Blogging-Platform/issues/20).

## Confirmed Architecture and Deployment Notes

- Production requires Supabase configuration. Supabase stores production article/profile/comment/like/newsletter data and the `blog-images` bucket; SQLite remains responsible for app-user mappings, sessions, memberships, payments, audit records, and local-mode storage.
- `render.yaml` configures `FRONTEND_API_PROXY=true`; Vercel rewrites `/api`, `/auth`, and `/uploads` to Render. The backend session store is SQLite-backed and therefore remains a single-instance scaling constraint.
- Razorpay credentials are required for checkout. Missing credentials return an explicit unavailable response; no demo payment activates membership.
- `npm audit --omit=dev` reported zero known production dependency vulnerabilities.
- No production secrets or database records were queried. The status of dashboard-side OAuth/email settings, live Supabase migrations, backup/PITR, and deployment secrets remains unverified.

## Severity Summary

| Severity | Resolved / accepted | Open |
|---|---:|---:|
| Critical | 0 | 0 |
| High | 1 | 1 |
| Medium | 3 | 1 |
| Low | 1 | 0 |
