# Draftly Test Report

## Local Verification

Environment: Node.js 22.24.0, npm 11.6.2, PostgreSQL 15.19.

| Check | Result |
|---|---|
| `npm ci` | Pass; 231 packages installed, 0 vulnerabilities reported |
| `npm run lint` | Pass |
| `npm test` | Pass; 13 tests, 0 failures |
| `npm run test:coverage` | Pass; 13 tests, 0 failures |
| Coverage | 76.53% lines, 58.29% branches, 72.76% functions |
| `npm run build` | Pass |
| Supabase migrations | Pass on a fresh isolated PostgreSQL 15.19 database; all migrations also replayed successfully |

The migration check provided local stand-ins for Supabase's `auth` and `storage` schemas. It asserted contact-message RLS and grants (no client-role reads, service-role inserts) and the blog-owner update policy. It did not connect to a Supabase project or modify live data.

Contact-form regression coverage verifies that a normal message is preserved, `<script>` content is removed, and disallowed HTML plus event-handler attributes do not persist.

## GitHub Checks and Limitations

- The two failed `verify` runs came from duplicate, identical CI workflow files. The redundant workflow has been removed; the remaining workflow runs the same five npm checks.
- After commit `cdd3864`, the sole GitHub Actions `verify` job passed `npm ci`, lint, tests, coverage, and build. The Vercel preview deployment also succeeded.
- Supabase Preview is skipped: “This git branch is not associated with any Supabase Branch. You can open a PR to create a new branch.” No Supabase branch was created, and no paid service or security bypass was enabled.
- Isolated PostgreSQL validation checks SQL compatibility and selected security properties, but is not a substitute for a live Supabase preview deployment.
