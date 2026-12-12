# Draftly Fix Report

## Branch

`fix/draftly-final-production`, created from the latest fetched `main`. PR #15 was reviewed as empty (`changed_files=0`, no additions/deletions); recommend closing it rather than merging. No main-branch changes, production migrations, or automatic PR merges were performed.

## Changes implemented

| Issue / severity | Affected files | Root cause | Implemented solution | Verification | Remaining risks / status |
|---|---|---|---|---|---|
| #17 / High | `Backend/services/sqlite-supabase-migration.js`, `scripts/migrate-sqlite-to-supabase.js`, `supabase/migrations/20261105000100_sqlite_application_data.sql` | SQLite persisted contact, membership, payment, webhook, audit, and legacy-import data beyond the prior content-only migration. | Added restricted Supabase destinations, deterministic IDs, mapping ledger, Auth identity validation, image integrity checks, reconciliation, read-only inventory, and explicit approval/backup preconditions. | Fixture tests cover record classes, image verification, verified identity, replay, and backup mismatch. Local PostgreSQL migrations replay twice; actual local dry-run succeeds. | Runtime still uses SQLite for sessions/memberships/payments/audit. No live cutover or production apply; issue remains open. |
| MIG-DRYRUN-01 / Medium | `Backend/services/sqlite-supabase-migration.js`, `scripts/migrate-sqlite-to-supabase.js`, `scripts/migrate-sqlite-to-supabase.test.js` | Actual SQLite file lacked optional legacy tables, causing inventory to fail on a missing table. | Missing `contact_messages` and `legacy_import_records` are reported as optional/empty; missing required tables fail clearly. | Tests cover both schema cases; read-only dry-run completes on the local file. | None for the supported schema path; unknown older schemas remain fail-closed. |
| #16 / Medium | `package.json`, `Backend/tests/`, `scripts/`, `.github/workflows/ci.yml` | Coverage was below target and CI did not enforce a floor. | Added focused migration regression coverage and a progress floor of 82% lines, 60% branches, and 80% functions. | Full suite passes; coverage remains under 90%. | Issue stays open until 90%+ lines, branches, and functions are achieved. |
| #20 / Low | `.github/workflows/ci.yml`, `scripts/postgres-test-bootstrap.sql`, `scripts/postgres-migration-check.sql`, `DATABASE_MIGRATION.md` | Supabase per-PR preview branches are disabled. | Kept preview setting unchanged and added isolated PostgreSQL 15 migration replay plus permission/constraint assertions in CI. | Local replay/assertions and PR #22 `postgres-migrations` pass; Supabase Preview is skipped as configured. | Plan/cost constraints were not checked. Issue remains open pending merged documentation and owner acceptance. |
| Cleanup / Low | Seven stale numbered report copies; `.gitignore` | Numbered report snapshots duplicated canonical documentation. | Removed the numbered snapshots; confirmed `dist/` and `.DS_Store` are already ignored and neither is tracked. | File inventory and `git ls-files` check. | No `.gitignore` change was needed. |

## Verification

Latest full verification is recorded in `TEST_REPORT.md` and `PRODUCTION_READINESS_REPORT.md`. Commands run under the required Node.js 22 runtime include `npm ci`, lint, tests, coverage, dependency audit, production build, and the migration dry-run. No live Supabase writes or data migration occurred.

## Remaining release blockers

- Reach and enforce the requested 90% line, branch, and function coverage.
- Verify remote GitHub Actions for the proposed branch/PR.
- Complete live Supabase schema/Auth/Storage review and obtain explicit approval plus a verified backup before any production change.
- Implement and verify the full runtime cutover/rollback plan before retiring SQLite.
- Live OAuth, email recovery, Razorpay, Vercel/Render environment, and production backup checks remain outside this branch's verification.
