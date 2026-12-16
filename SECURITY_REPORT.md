# Draftly Security Report

## Scope and result

Reviewed authentication/session flows, route-level authorization and CSRF controls, article sanitization, upload validation, Supabase schema/grants/RLS, the SQLite importer, Razorpay verification, headers/CSP, and dependency audit. A focused security-review agent examined the security-sensitive changes and found no new exploitable vulnerability in that scope.

No live production database, account, secret, OAuth provider, payment, or paid service was accessed. The source branch changes have not been deployed to production.

## Security findings and fixes

### SEC-001 — High — Direct client article writes could bypass sanitization

- **Affected files:** `supabase/migrations/20261102000100_shared_content.sql`, `supabase/migrations/20261104000100_restrict_direct_blog_writes.sql`, `Backend/services/supabase-content.js`, `Backend/services/public-pages.js`, `Frontend/js/blog-page.js`
- **Root cause:** Authenticated clients previously had article write privileges in addition to the sanitized Express API path.
- **Solution:** The additive grant migration revokes direct article insert/update/delete for `anon` and `authenticated`, retains public reads, and permits trusted `service_role` writes. Article HTML is sanitized at relevant read/render boundaries to protect older content too.
- **Verification:** Sanitizer regression cases cover scripts, event handlers, unsafe links, and supported formatting. PostgreSQL migration replay and grant assertions pass in isolated PostgreSQL 15.
- **Remaining risk/status:** Migration is not applied to production. The current live grant state is unknown; release requires approval, backup, and post-migration verification. Code fix present; deployment remains a gate.

### SEC-002 — Medium — Inline-script CSP exception

- **Affected files:** `server.js`, `Frontend/pages/`, `Frontend/js/`
- **Root cause:** Inline scripts and event handlers required `'unsafe-inline'` in the previous `script-src`.
- **Solution:** Page logic and event handling were moved to same-origin JavaScript; `script-src` no longer includes `'unsafe-inline'`.
- **Verification:** API response header tests and page review pass.
- **Remaining risk/status:** `style-src` retains an inline-style exception for existing UI behavior; tightening it requires compatibility testing. Code fix present.

### PAY-001 — Medium — Razorpay HMAC signature decoding

- **Affected files:** `Backend/routes/api.js`, `Backend/tests/api.test.js`
- **Root cause:** The 64-character hexadecimal signature was compared as UTF-8 bytes against a binary digest.
- **Solution:** Validate its hex form, decode as hex, and compare with a constant-time primitive.
- **Verification:** A locally generated valid signature succeeds; invalid signatures remain rejected in mocked payment tests.
- **Remaining risk/status:** Live Razorpay account/webhook configuration was not tested. Code fix present.

## Controls reviewed

- Server-side session storage with HTTP-only cookies; session tokens are excluded from migration.
- CSRF tokens on state-changing API routes.
- Owner-scoped article/comment authorization and server-side validation.
- Parameterized SQLite queries.
- HTML allowlist sanitization plus text rendering for user profile/comment content.
- Upload type/size checks and signature validation; user-scoped Storage paths.
- Payment activation depends on server-side order/signature verification; demo/unconfigured checkout does not grant paid membership.
- Supabase payment, webhook, audit, and migration tables are restricted to `service_role`; isolated tests check grants and RLS.
- `npm audit` completed with zero reported vulnerabilities for the dependency tree at validation time.

Fresh verification on 2026-12-16 initially found one moderate transitive `semver` ReDoS advisory in the `better-sqlite3` install-tool chain. A lockfile-only update moved `semver` from 7.8.5 to 7.8.6; a subsequent audit reported zero known vulnerabilities. No direct application dependency or runtime behavior changed.

## Residual risk and verification boundary

- The Supabase grant migration is not live; production grants and stored content were not queried. Do not mark the production XSS risk resolved until the migration is applied and verified with approval and a backup.
- SQLite remains the source for sessions, memberships, payments, and audit records. The migration importer is not a production cutover.
- Supabase Auth templates/providers, Storage policies, CORS environment values, backup/PITR, production environment variables, and Razorpay webhook configuration were not remotely inspected.
- The Node.js security audit is point-in-time and cannot rule out unknown vulnerabilities.

No additional code-level exploitable vulnerability was confirmed by the focused security review.
