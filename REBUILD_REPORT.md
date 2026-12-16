# Draftly 2.0 Rebuild Report

Date: 2026-12-16  
Branch: `feature/draftly-v2-rebuild`

## Phase status

| Phase | Status | Evidence |
| --- | --- | --- |
| Repository and security audit | PASSED | Existing pages, routes, schemas, RLS, authentication, payments, CI, and deployment configuration inventoried in `APPLICATION_AUDIT.md`. |
| Architecture boundary | PASSED | Incremental compatibility strategy documented in `ARCHITECTURE.md`. |
| Private bookmarks vertical slice | IMPLEMENTED | Additive SQLite table, Supabase migration/RLS, content-store method, authenticated API, reader control, and regression tests. |
| Next.js/Tiptap replacement | PENDING | Must not replace the working editor/session stack before parity and migration tests. |
| Notifications, follows, revisions, analytics, admin | PENDING | No fake controls or analytics added. |
| Production migration/deployment | BLOCKED | Requires owner approval, backup, schema reconciliation, credentials, and deployment access. |

## Fresh verification

On 2026-12-16, `npm test` passed all 27 tests, lint passed, and the frontend build passed. Coverage ran all tests successfully but failed its configured gate at 77.30% lines, 54.32% branches, and 75.16% functions. The migration dry-run failed closed because this fresh checkout does not contain the ignored SQLite source database. `npm audit` reports zero known vulnerabilities after a lockfile-only transitive `semver` update.

The verification host used Node.js 24.13.0 while the repository requires Node.js 22.x. CI on the pinned Node 22 runtime remains required before review or merge.

No production database was modified and no existing IDs or content were rewritten.
