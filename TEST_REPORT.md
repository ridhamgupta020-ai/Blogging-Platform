# Draftly Test Report

## Local verification

**Fresh workspace verification (2026-12-16):** Node.js 24.13.0 / npm 11.6.2. The supported project and CI runtime remains Node.js 22.x, so CI on Node 22 is still the release authority.

| Check | Result |
|---|---|
| `npm ci` | Pass; 232 packages installed; npm warned that the local Node 24 runtime differs from the required Node 22.x and that ESLint 9.39.5 is deprecated |
| `npm run lint` | Pass |
| `npm test` | Pass; 27 tests, 0 failures (run with localhost socket permission) |
| `npm run test:coverage` | **Fail**; all 27 tests pass, but the configured coverage thresholds are not met |
| Coverage (lines / branches / functions) | **77.30% / 54.32% / 75.16%** |
| `npm audit` | Pass after lockfile-only update of transitive `semver` 7.8.5 to 7.8.6; 0 known vulnerabilities |
| `npm run build` | Pass |
| `npm run migrate:supabase:dry-run` | Blocked safely; this fresh checkout has no `blogging-platform.sqlite` source file, so no inventory or writes occurred |

Coverage enforcement in `package.json` uses a progress floor of 82% lines, 60% branches, and 80% functions. This checkout currently misses that floor as well as the requested 90% target; issue #16 remains open. Production modules were not excluded. The higher historical measurements later in this document are retained as prior-run evidence, not current results.

## Tracked test findings

| Issue / severity | Affected files | Root cause | Implemented solution | Verification | Remaining risk / status |
|---|---|---|---|---|---|
| #16 — Medium | `package.json`, `.github/workflows/ci.yml`, `Backend/tests/`, `scripts/` | Coverage was below target and CI had no minimum. | Added focused regression tests and an 82/60/80 progress floor. | 26 tests pass; coverage 82.87/60.56/80.55. | 90% in all metrics remains unmet; open. |
| #17 — High | `Backend/services/sqlite-supabase-migration.js`, `scripts/migrate-sqlite-to-supabase.js`, `supabase/migrations/20261105000100_sqlite_application_data.sql` | Prior migration did not cover all SQLite-owned records and media. | Added guarded, idempotent importer and destination schema. | Fixture tests, local dry-run, and isolated PostgreSQL replay pass. | No production cutover or live Auth/Storage validation; open. |
| #20 — Low | `.github/workflows/ci.yml`, `scripts/postgres-test-bootstrap.sql`, `scripts/postgres-migration-check.sql` | Supabase PR preview branches are disabled. | Added isolated PostgreSQL CI validation as the intended substitute. | Local replay and assertions pass; PR #22 `postgres-migrations` passes. Supabase Preview is skipped as configured. | Owner acceptance and documentation merge pending; open. |

## Migration and database validation

- Migration fixtures exercise record transfer, verified Auth identity matching, media path/signature checks, image upload checksum verification, replay idempotency, and backup mismatch safeguards.
- A regression test verifies absent optional SQLite tables are reported as empty and missing required tables fail closed.
- The repository migrations were previously applied twice to an isolated local PostgreSQL 15 cluster with test-only Supabase-compatible Auth/Storage stubs. RLS, grants, constraints, and row-visibility assertions passed.
- The actual local read-only SQLite dry run completed. It reported no user-generated records; this describes only the local file, not production.
- No production migration or destination write was attempted.

## Deployed read-only spot checks

- Render `GET /api/health`: HTTP 200; response indicated `status=ok`, Supabase configured, and connected.
- Vercel home and `/blogs` pages loaded in a browser. At 390px, the home page's document width matched the viewport width and a main landmark was present.
- These checks do not validate login, email recovery, live OAuth, Razorpay payments/webhooks, Storage permissions, private environment values, all routes, assistive technology, or Core Web Vitals.

## CI status and Supabase Preview

The local PostgreSQL validation is the planned CI substitute because Supabase per-PR preview branches remain disabled by owner decision. PR #22 `verify` and `postgres-migrations` checks passed; Vercel and Vercel Preview Comments passed; Supabase Preview was skipped. No paid service or Supabase project setting was changed.

## Test evidence versus claims

The test suite includes core API article ownership/draft/publish/search/comment/like/contact flows, Google OAuth PKCE, XSS sanitization, CSP, payment signature/repricing, Supabase content mapping/upload behavior, migration replay/backup/identity/media, build configuration, and migration SQL checks. It does not provide complete coverage for every requested auth/recovery/membership/admin/frontend flow. No live third-party payment or OAuth transaction was made.
