# Draftly Fix Report

## Implemented

| Issue | Fix | Verification |
|---|---|---|
| SEC-001 | Enabled Helmet CSP and security headers instead of disabling CSP. | Integration test/build runs; inspect `/api/health` headers with a running server. |
| SEC-002 | Added session-bound CSRF token issuance and `X-CSRF-Token` enforcement for mutating `/api` requests. Frontend API client obtains and retries CSRF tokens. | Added integration assertions for missing CSRF and passing mutations. |
| SEC-003 | Production and logout cookies use HttpOnly session cookies and `SameSite=Lax`; secure is enabled in production. | OAuth, login and logout tests pass. |
| DATA-001 | Added a dry-run/apply SQLite-to-Supabase migration script that refuses unmapped users and uses stable IDs. | Dry-run blocks safely when the SQLite database is absent. |
| OPS-001 | Added Node watch mode, coverage command, ESLint and Prettier scripts. | Tests and build verify scripts; lint run performed separately. |

## Remaining

- Supabase Storage migration is supported by existing upload code but requires live credentials and an explicit approval to migrate files.
- No live Supabase PostgreSQL migration was executed.
- No live Redis/shared session store was added; SQLite server sessions remain for local compatibility.
- Playwright browser tests were not added because the browser test dependency and approved browser runtime are not yet established.
- Node.js 22 was declared but this audit shell ran Node.js 24.13.0.
