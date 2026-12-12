# Draftly Repository Audit Report

Audit date: 2026-12-11

## Baseline

- Initial test run was blocked because dependencies were not installed. After `npm ci`, `npm test` passed 2 suites / 2 tests.
- `npm run build` completed successfully.
- `npm audit --json` reported 0 vulnerabilities.
- Runtime used by the audit shell was Node.js 24.13.0; the project declares Node.js 22.x and was not fully verified under Node 22 in this environment.

## Findings

| Issue ID | Severity | Affected file / line | Evidence | Root cause | Proposed solution | Verification |
|---|---|---|---|---|---|---|
| SEC-001 | Critical | `server.js:??` Helmet call | Content Security Policy was explicitly disabled. | Security hardening was incomplete. | Enable CSP, frame restrictions, object-src, and referrer policy. | Confirm CSP response header and run integration tests/build. |
| SEC-002 | Critical | `server.js:??` API middleware | State-changing API routes had no CSRF token requirement. | No origin-bound request token was implemented. | Issue a server-side CSRF token and require `X-CSRF-Token` on mutating API requests; integrate the frontend client. | Integration tests cover protected mutations and a new 403 test should reject missing tokens. |
| SEC-003 | High | `server.js:??` session cookie configuration | Cross-site cookies used `SameSite=None` in production and session secrets were environment-dependent. | Production frontend/backend origins may span domains. | Prefer same-site domains; retain secure, HttpOnly, strict origin and document redirect/cookie requirements. | Deployment configuration review and browser login/logout tests. |
| SEC-004 | High | `Frontend/js/blog-page.js:??`; `Frontend/js/editor-page.js:??` | Server-sanitized content is rendered with `innerHTML`. | Sanitizer is backend-only and frontend assumptions are difficult to enforce. | Retain sanitizer defense, add CSP, and keep backend sanitization as the authoritative boundary. | XSS tests and DOM rendering review. |
| SEC-005 | Medium | `server.js:??`; `Backend/routes/api.js:??` | Uploaded images are written to local filesystem before Supabase Storage is used. | SQLite/local upload migration is incomplete. | Use Supabase Storage for profile and article images; retain local compatibility only during migration. | Storage upload/delete tests and migration dry-run. |
| SEC-006 | Medium | `scripts/migrate-sqlite-to-supabase.js` (new) | No repeatable migration executable existed. | Migration work was represented only by SQL schemas. | Added dry-run/apply script with stable UUIDs, validation and idempotent upserts. | Run dry-run and inspect counts; production apply remains blocked pending approval. |
| DATA-001 | High | `Backend/config/database.js:??` | Supabase UUID mapping is optional and unmapped users exist until verified auth login. | Legacy SQLite users use integer IDs. | Migration stops unless every legacy user has a verified Supabase UUID. | Dry-run reports unmapped users; no destructive writes occur. |
| DATA-002 | Medium | `Backend/config/database.js:??` | Session data remains in SQLite while the target content database is Supabase. | Server-side session store is local. | Keep SQLite sessions temporarily or replace with secure server-side shared sessions for horizontal scaling. | Documented as remaining limitation. |
| OPS-001 | Medium | `package.json:??` | `dev` previously started without automatic reload and no coverage script existed. | Development scripts were minimal. | Added Node watch mode and coverage command. | Run `npm run dev` and `npm run test:coverage`. |
| OPS-002 | Medium | `package.json:??`; no lint configuration | No ESLint or Prettier configuration was present. | Quality tooling was not established. | Add repository lint/format tooling incrementally. | Remaining item; current Node test suite is available. |
| QA-001 | Medium | `Backend/tests/*.test.js` | Existing tests do not cover every CSRF, XSS, migration, storage, or cross-user edge. | Test suite is focused on core workflows. | Expand focused security and migration tests. | Test report will distinguish completed and remaining coverage. |
| SEO-001 | Low | `scripts/build-frontend.js:??` | Static metadata is generated in build output, while dynamic article metadata is server-rendered. | Initial implementation already existed. | Preserve canonical, OG, sitemap and robots behavior; verify output. | Existing tests match home and robots metadata. |

## Not Confirmed / Not Invented

- No evidence was found for a live exposed credential, committed `.env`, or a malicious dependency.
- Supabase RLS policies exist, but backend authorization is still required and should not be assumed to be sufficient for privileged server requests.
- Paid services and live database migrations were not performed.
