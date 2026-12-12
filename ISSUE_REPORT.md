# Draftly Issue Report

## Executive status

The branch `fix/draftly-final-production` includes a guarded SQLite-to-Supabase import path, additive destination schema, isolated PostgreSQL CI validation, migration regression tests, and a coverage floor. It does not complete production cutover or meet the requested 90% coverage target. No production database, secrets, or paid services were accessed.

## Tracked issues

### #16 — Raise meaningful test coverage to 90%

- **Severity:** Medium
- **Affected files:** `package.json`, `.github/workflows/ci.yml`, `Backend/tests/`, `scripts/`
- **Root cause:** Production API branches and several auth/payment/error paths remain untested.
- **Implemented solution:** Added regression tests for SQLite migration schema drift, migration replay/media/identity safeguards; CI's `npm run test:coverage` enforces a current progress floor of 82% lines, 60% branches, and 80% functions.
- **Verification:** Full suite passes (26 tests). Actual coverage is 82.87% lines, 60.56% branches, and 80.55% functions under Node.js 22.
- **Remaining risk:** All three metrics remain below 90%; this issue stays open. No production modules are excluded.
- **Status:** Open.

### #17 — Complete SQLite-to-Supabase migration

- **Severity:** High
- **Affected files:** `Backend/services/sqlite-supabase-migration.js`, `scripts/migrate-sqlite-to-supabase.js`, `supabase/migrations/20261105000100_sqlite_application_data.sql`
- **Root cause:** Previous migration support handled content only, leaving SQLite-owned membership/payment/audit/contact data and local media outside a complete cutover.
- **Implemented solution:** Added additive restricted destination tables, verified Auth identity requirements, deterministic mappings, replay-safe upserts, foreign-key/ownership checks, media upload and checksum checks, source/destination reconciliation, dry-run inventory, and explicit approval plus verified-backup guards. Sessions are excluded by design.
- **Verification:** Fixture migration tests pass; all repository migrations replay twice in isolated PostgreSQL 15; local dry-run completed without Supabase credentials or writes.
- **Remaining risk:** No production apply, live Auth/Storage validation, or runtime read/write cutover occurred. SQLite remains required by the app. Keep open.
- **Status:** Open.

### #20 — Supabase Preview integration

- **Severity:** Low
- **Affected files:** `.github/workflows/ci.yml`, `scripts/postgres-test-bootstrap.sql`, `scripts/postgres-migration-check.sql`, `DATABASE_MIGRATION.md`
- **Root cause:** Supabase's per-PR preview-branch integration is disabled for this project.
- **Implemented solution:** Preserved the owner decision to keep previews disabled and added isolated PostgreSQL 15 migration replay/assertions to CI; documented that local PostgreSQL does not verify live Supabase settings or provider behavior.
- **Verification:** Local PostgreSQL migrations replayed twice and RLS/grant/constraint/visibility assertions passed. On PR #22, `postgres-migrations` and `verify` passed; Supabase Preview was skipped as configured.
- **Remaining risk:** Project plan/cost constraints and live Supabase behavior were not independently inspected. No preview setting or paid feature was changed.
- **Status:** Open pending merged documentation and issue-owner acceptance; do not enable previews without explicit approval.

## Pull request review

- **PR #15:** Current GitHub metadata showed an open PR with `changed_files=0`, no additions/deletions, base `fix/draftly-production-readiness`, and head `main`. It contains no unique changes in that comparison; recommend closing it rather than merging an empty changeset. No action was taken.
- **PRs #18 and #21:** Their already-merged changes are preserved by basing this branch on the latest fetched `main`.
- **Final PR:** [#22](https://github.com/ridhamgupta020-ai/Blogging-Platform/pull/22), open and not merged. `verify`, `postgres-migrations`, Vercel, and Vercel Preview Comments passed; Supabase Preview was skipped because preview branches are disabled.

## Additional verified findings

| ID | Severity | Affected files | Root cause | Solution/status |
|---|---|---|---|---|
| MIG-DRYRUN-01 | Medium | `Backend/services/sqlite-supabase-migration.js`, `scripts/migrate-sqlite-to-supabase.js` | The actual local SQLite file predates optional `contact_messages` and `legacy_import_records` tables; the first dry run aborted while counting an absent table. | Fixed by treating only these known optional tables as empty, reporting them, and rejecting absent required tables. Regression tests and actual dry run pass. |
| SEC-DEPLOY-01 | High | `supabase/migrations/20261104000100_restrict_direct_blog_writes.sql` | The security migration that revokes direct client writes is branch code and has not been applied to any live project. | Keep production rollout gated on owner approval and verified backup; live grant state remains unverified. |

## Superseded audit snapshot

The older numbered audit snapshot (`ISSUE_REPORT 2.md`, dated 2026-12-11) contained earlier findings from before the latest merged changes. Current source inspection confirms the relevant protections/paths now exist for private dashboard content and article editing, SSR `/blogs` API scripts and absolute links, editor preview sanitization and autosave timer clearing, Supabase upload signature checks, Supabase ID validation, like/comment input validation, admin price validation, payment webhooks, expired-session cleanup, aggregate RPCs, canonical metadata, frontend linting, and ignored build output. These checks are source-level confirmation, not end-to-end verification of every route.

Comprehensive accessibility and assistive-technology testing, profile email-change UX, all historical low-severity items, and full frontend E2E remain unverified. They are not represented as fixed or closed based only on the old snapshot.

No additional issues are labeled fixed without passing local verification. See `SECURITY_REPORT.md`, `TEST_REPORT.md`, and `PRODUCTION_READINESS_REPORT.md` for evidence and limits.
