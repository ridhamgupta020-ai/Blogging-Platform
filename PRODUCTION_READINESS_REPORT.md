# Draftly Production-Readiness Report

## Executive decision

**Status: Not approved for a production database cutover.** The branch adds safe migration preparation and validates important local flows, but does not retire SQLite, achieve the 90% coverage target, or verify all live integrations. Do not remove the Render SQLite disk, run a production migration, or promote this branch as a database cutover without owner approval and verified backups.

Fresh verification on `feature/draftly-v2-rebuild` (2026-12-16) supersedes the command counts below where they conflict: 27 tests pass, lint and build pass, but coverage fails at 77.30% lines / 54.32% branches / 75.16% functions. The local migration inventory is blocked because the ignored SQLite source database is not present in this checkout. The dependency audit is clean after a lockfile-only transitive advisory fix. These results were produced on Node.js 24.13.0; the pinned Node.js 22 CI run is still required.

Work is on `fix/draftly-final-production`, created from fetched `main`. PR #15 was inspected and is empty (`changed_files=0`, no additions/deletions); recommend closing it rather than merging an empty changeset. PRs #18 and #21 remain preserved in the base branch. No merge or production migration was performed.

## Verified work and issue status

| Issue / severity | Affected files | Root cause | Implemented solution | Verification evidence | Remaining risk / status |
|---|---|---|---|---|---|
| #17 — High | `Backend/services/sqlite-supabase-migration.js`, `scripts/migrate-sqlite-to-supabase.js`, `supabase/migrations/20261105000100_sqlite_application_data.sql` | Prior data migration omitted SQLite-owned payment, membership, webhook, audit, contact, legacy-import, and local media records. | Added restricted additive destination tables, verified Auth identity checks, deterministic mapping ledger/upserts, backup verification, image integrity checks, and reconciliation. Sessions are intentionally excluded. | Fixture tests, twice-replayed isolated PostgreSQL migrations, and successful read-only local dry run. | Runtime still uses SQLite for sessions, memberships, payments, and audits; no production import/cutover/rollback verification. Keep open. |
| #16 — Medium | `package.json`, `.github/workflows/ci.yml`, `Backend/tests/`, `scripts/` | Coverage was below target and CI had no coverage floor. | Added migration regression cases and an enforced progress floor of 82% lines, 60% branches, and 80% functions. | 26 tests pass; actual coverage 82.87% / 60.56% / 80.55%. | The required 90% for each metric is unmet. Keep open. |
| #20 — Low | `.github/workflows/ci.yml`, `scripts/postgres-test-bootstrap.sql`, `scripts/postgres-migration-check.sql`, `DATABASE_MIGRATION.md` | Supabase preview branches are disabled for the project integration. | Preserved the owner decision and added isolated PostgreSQL 15 migration replay plus RLS/grant/constraint/visibility assertions. | Local replay and assertions pass; PR #22 `postgres-migrations` check passes. Supabase Preview is skipped as configured. | No cost/plan details or live Supabase settings were checked; no paid service was enabled. Keep open pending documentation merge and owner acceptance. |
| SEC-001 — High | `supabase/migrations/20261104000100_restrict_direct_blog_writes.sql`, `Backend/services/supabase-content.js`, `Backend/services/public-pages.js`, `Frontend/js/blog-page.js` | Direct client article writes could bypass the Express sanitizer. | Revoke direct client writes and sanitize content at read/render boundaries. | XSS regression tests and isolated PostgreSQL grant/RLS assertions pass. | The grant migration is not live; current production grant state is unknown. Deployment requires approval, backup, and verification. |
| MIG-DRYRUN-01 — Medium, fixed | `Backend/services/sqlite-supabase-migration.js`, `scripts/migrate-sqlite-to-supabase.js`, `scripts/migrate-sqlite-to-supabase.test.js` | A real local SQLite file lacked two optional legacy tables and inventory aborted. | Treat only the known optional tables as empty and report them; fail closed when required tables are missing. | Added both missing-optional and missing-required schema tests; actual local dry run passes. | No remaining failure observed for the supported schema path. |
| PERF-01 — Low, measurement gap | `Frontend/`, public routes | No Lighthouse/Web Vitals baseline was captured. | Documented measured limits; did not claim a score or introduce unmeasured optimization. | 390px deployed-home width check and successful local build. | Lighthouse, real-device and load metrics remain unknown. |

## Application, security, and data status

- **Authentication:** Local API/Google OAuth PKCE tests pass. Live Google OAuth, email confirmation, password reset, and cross-browser cookie behavior were not exercised.
- **Articles:** Local tests cover author ownership, drafts/publishing, search, comments, likes, and sanitization. Supabase content mapping is unit-tested. A production database cutover is not part of this branch.
- **Storage:** Uploads validate image signatures and user-scoped paths. Migration fixtures verify media bytes/checksums. Live Supabase Storage policies and existing production media were not inspected.
- **Payments:** Local mocked checkout verifies Razorpay HMAC handling, original order amount, and invalid-signature rejection. No live payment, webhook delivery, duplicate payment, or membership-expiration transaction was run.
- **Database:** Isolated PostgreSQL validates replay, RLS/grants, constraints, and visibility. This does not substitute for live Supabase Auth/Storage/project configuration checks.
- **Runtime architecture:** Supabase handles configured production content/Auth/Storage paths; SQLite still owns app sessions/mappings/membership/payment/audit data. Render's local session store remains a single-instance scaling constraint.
- **Security deployment:** The article-write grant migration is source-only until explicitly approved and applied. Do not claim the production XSS exposure is resolved until live grants are verified.

## Deployment and frontend observations

- Local Node.js 22 build passes.
- The public Render health endpoint returned HTTP 200 and reported `status=ok`, Supabase configured, and connected.
- The deployed Vercel home and `/blogs` pages loaded in a browser. The home at 390px had no measured horizontal overflow.
- These read-only checks do not verify private environment values, OAuth callbacks, payment secrets, database backups/PITR, all responsive breakpoints, accessibility conformance, or Core Web Vitals.

## Final automated verification

| Command/check | Result |
|---|---|
| `npm ci` (Node.js 22) | Pass; 231 packages installed |
| `npm run lint` | Pass |
| `npm test` | Pass; 26 tests |
| `npm run test:coverage` | Pass at enforced 82/60/80 floor; actual 82.87/60.56/80.55 |
| `npm audit` | Pass; zero reported vulnerabilities |
| `npm run build` | Pass |
| `npm run migrate:supabase:dry-run` | Pass; read-only; no Supabase writes |
| Isolated PostgreSQL migrations | Pass; applied twice with assertions |
| PR #22 GitHub Actions | `verify` and `postgres-migrations` pass; Vercel and Vercel Preview Comments pass; Supabase Preview skipped by project setting |

Remote GitHub Actions are verified for PR #22. Supabase Preview remains intentionally skipped because preview branches are disabled. The 90% coverage target is not met.

## PR and release guidance

- **PR title:** `fix: Draftly final production readiness, Supabase migration and test coverage`
- **PR #22:** [Open and not merged](https://github.com/ridhamgupta020-ai/Blogging-Platform/pull/22); `verify`, `postgres-migrations`, Vercel, and Vercel Preview Comments pass; Supabase Preview is skipped. Do not merge automatically.
- **PR #15:** recommend closing as empty; no change made.
- **Rollback:** preserve SQLite and uploads. The importer does not delete source records and has no automatic Supabase rollback. For an approved future cutover, stop writes and use the explicitly reviewed backup/restore and traffic-switch plan. A partial importer failure should be reconciled through its mapping ledger and deterministic replay, not broad deletion.

## Required follow-up before production cutover

1. Reach and enforce 90% line, branch, and function coverage without excluding production code.
2. Keep issues #16, #17, and #20 open until their remaining acceptance criteria are met; publish the PR CI evidence in issue updates.
3. Review live Supabase migration history, RLS/grants, Auth identity matches, Storage policies and object references in a staging environment.
4. Obtain explicit owner approval and verify restorable backups before any production schema/data migration.
5. Complete runtime migration/rollback planning for SQLite-owned sessions, memberships, payments, and audit records.
6. Exercise live OAuth/email recovery, Razorpay/webhooks, accessibility, and Lighthouse only in approved staging environments.
