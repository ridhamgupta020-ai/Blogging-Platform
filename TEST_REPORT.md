# Draftly Test Report

**Local runtime:** Node.js 24.13.0 / npm 11.6.2
**Date:** 2026-12-12

The project and GitHub Actions require Node.js 22.x. Node.js 22 was not installed in this environment, so the final local checks ran on Node.js 24.13.0; `npm ci` emitted the expected `EBADENGINE` warning. The PR workflow must confirm the required runtime.

| Check | Result |
|---|---|
| `npm ci` | Pass; lockfile installed 231 packages; Node engine warning |
| `npm run lint` | Pass |
| `npm test` | Pass; 20 tests, 0 failures |
| `npm run test:coverage` | Pass; 20 tests, 0 failures |
| Node.js 24 local coverage (lines / branches / functions) | 72.51% / 52.70% / 67.47% |
| Node.js 22 GitHub Actions coverage (lines / branches / functions) | 79.00% / 58.87% / 74.41% |
| `npm run build` | Pass |
| `npm audit --omit=dev` | 0 known production dependency vulnerabilities |
| Supabase migrations | Pass twice on isolated PostgreSQL 15.19 with local auth/storage stubs |
| Responsive browser spot check | Pass at 390px for home, about, editor, pricing; no horizontal overflow |

Coverage remains below the requested 90%. Both runs include the full instrumented codebase; no production modules were excluded to inflate the percentage. The required Node.js 22 CI result is the release-relevant baseline. Tracking: [#16](https://github.com/ridhamgupta020-ai/Blogging-Platform/issues/16).

## Regression Coverage

- Stored article payloads inserted directly into the SQLite fixture are sanitized on API read and server-rendered article output.
- Supabase article mapping sanitizes content returned from direct database writes.
- Supported article formatting remains, while scripts, event handlers, and unsafe link schemes are removed.
- CSP response no longer allows inline scripts.
- Razorpay order/payment verification accepts a valid hex HMAC, rejects invalid signatures, and handles plan repricing using the original transaction amount.
- Supabase Storage upload uses a unique object under the user's folder, validates image bytes, and rejects invalid files.
- Migration dry-run works without Supabase credentials and reports omitted record classes; `--apply` fails without explicit approval and rejects a symlink backup resolving to the source file.
- Existing authentication, Google OAuth PKCE, article ownership, comments, likes, contact form, newsletter, and frontend build tests pass.

## Isolated PostgreSQL Validation

Created a local PostgreSQL 15.19 cluster with test-only `auth` and `storage` schemas/roles. Applied all repository migrations twice, then asserted:

- `anon` and `authenticated` cannot directly insert/update articles.
- `service_role` retains article insert/update privileges.
- Public article reads remain granted and blog RLS is enabled.
- Contact messages remain unreadable to client roles and insertable by `service_role`.

No production connection or existing user data was used. This does not verify a live Supabase project's actual migration history, dashboard settings, or Storage service.

## Browser and External-Integration Limits

The browser check used the static frontend server, so API requests on the pricing page returned expected 404s; it validates layout/labels only, not payment or backend flows. No Lighthouse score, screen-reader test, live OAuth/email recovery, Razorpay account, production deployment, or live Storage transaction was performed.

The Supabase Preview check for PR #18 was skipped because preview-branch creation is disabled in the project integration. The owner chose to keep it disabled and use isolated local PostgreSQL as the CI substitute; no setting or paid feature was changed. The decision is recorded in [#20](https://github.com/ridhamgupta020-ai/Blogging-Platform/issues/20). The final Node.js 22 GitHub Actions run (49004733209) passed lint, all 20 tests, coverage, and build. PR #18 was merged at 17:35 UTC; this report does not imply the Supabase preview ran.
