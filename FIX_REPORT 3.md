# Draftly Fix Report

## Completed on `fix/draftly-production-readiness`

- Added a shared article allowlist sanitizer and applied it when reading SQLite/Supabase articles and when rendering public article pages. Unsafe HTML already stored in Supabase is sanitized at runtime.
- Added an additive Supabase migration that removes direct article writes from `anon` and `authenticated`, preserving public reads and backend `service_role` writes.
- Removed inline JavaScript and inline event handlers from pages; CSP `script-src` no longer includes `'unsafe-inline'`.
- Corrected Razorpay hex-signature decoding and made payment verification honor the order's stored amount after later plan repricing.
- Made SQLite migration dry runs independent of Supabase credentials, documented unmigrated data categories, and guarded apply mode behind explicit approval, a separate SQLite backup, backup integrity, and matching row counts.
- Hardened the SQLite migration backup guard against symlink paths that resolve to the source database.
- Added regression tests for stored XSS, sanitizer allowlisting, CSP, payment signatures and repricing, Supabase Storage upload paths, migration dry-run/apply safeguards, and migration grants.
- Replaced accessibility-policy placeholders with verified testing limits and truthful reporting guidance.
- Corrected README statements about Supabase production storage, same-origin API proxying, SQLite persistence, and payment behavior.
- Replaced stale audit/test/security/migration/deployment reports with current evidence and added the performance report. Removed the superseded numbered `TEST_REPORT 3.md`.

## Verification

- Final local checks used Node.js 24.13.0 because Node.js 22 was unavailable. `npm ci` passed with an `EBADENGINE` warning; the project and CI require Node.js 22.x.
- `npm run lint` — passed.
- `npm test` — passed, 20 tests.
- `npm run test:coverage` — passed, 20 tests; Node.js 24 local coverage is 72.51% lines, 52.70% branches, 67.47% functions. The prior Node.js 22 CI run passed with 79.00% lines, 58.87% branches, and 74.41% functions. The requested 90% is not met.
- `npm run build` — passed.
- `npm audit --omit=dev` — zero known production dependency vulnerabilities.
- Supabase migrations were applied twice to an isolated PostgreSQL 15.19 database with Supabase-compatible auth/storage stubs. Verified blog RLS, denied direct article writes for client roles, retained service-role writes/public reads, and contact-message grants.
- A static browser spot check at 390px found no horizontal overflow on home, about, editor, and pricing pages; checked inputs had labels. This does not replace a production Lighthouse or assistive-technology audit.
- Final GitHub Actions run 49004733209 on Node.js 22 passed lint, all 20 tests, coverage, and build. PR #18 merged at 17:35 UTC; no production migration was run.

## Not Performed

- No production migrations, live database writes, paid Razorpay transactions, Google OAuth, email reset, Vercel/Render deployment, or live Supabase Storage calls.
- Supabase migration remains incomplete for contact messages, payment/membership/audit records, local media, and identity reconciliation. SQLite must not be retired until separately implemented and verified.
- The new SQL security migration is not live until approved and deployed.
- Remaining open migration and coverage work is tracked in [#17](https://github.com/ridhamgupta020-ai/Blogging-Platform/issues/17) and [#16](https://github.com/ridhamgupta020-ai/Blogging-Platform/issues/16). Owner decision to keep Supabase previews disabled, using isolated PostgreSQL as the CI substitute, is recorded in [#20](https://github.com/ridhamgupta020-ai/Blogging-Platform/issues/20).
