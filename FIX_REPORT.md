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

The previous validation used Node.js 22.24.0. Final validation is pending after the migration-guard and report updates.

- Prior checks: `npm ci`, lint, tests, coverage, build, and production dependency audit passed. Final results are recorded in [TEST_REPORT.md](./TEST_REPORT.md).
- Supabase migrations were applied twice to an isolated PostgreSQL 15.19 database with Supabase-compatible auth/storage stubs. Verified blog RLS, denied direct article writes for client roles, retained service-role writes/public reads, and contact-message grants.
- A static browser spot check at 390px found no horizontal overflow on home, about, editor, and pricing pages; checked inputs had labels. This does not replace a production Lighthouse or assistive-technology audit.

## Not Performed

- No production migrations, live database writes, paid Razorpay transactions, Google OAuth, email reset, Vercel/Render deployment, or live Supabase Storage calls.
- Supabase migration remains incomplete for contact messages, payment/membership/audit records, local media, and identity reconciliation. SQLite must not be retired until separately implemented and verified.
- The new SQL security migration is not live until approved and deployed.
- Verified remaining migration and coverage work is tracked in GitHub issues [#16](https://github.com/ridhamgupta020-ai/Blogging-Platform/issues/16) and [#17](https://github.com/ridhamgupta020-ai/Blogging-Platform/issues/17).
