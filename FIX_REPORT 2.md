# Draftly Fix Report

## PR #13: `fix/draftly-v16`

- Contact messages are sanitized with `sanitize-html` using no allowed tags or attributes. Script elements and their contents are removed while safe text is retained. The sanitizer configuration was already correct; the failing assertion was outdated.
- Updated the contact API integration coverage for ordinary text, script payload removal, and HTML/event-handler stripping.
- Confirmed `.github/workflows/ci 2.yml` was identical to `.github/workflows/ci.yml` and removed the duplicate workflow, preventing duplicate CI runs.
- Removed the confirmed numbered duplicate reports and source/test copies, all tracked generated `dist/` output, and `.DS_Store`. Added `.DS_Store` to `.gitignore`; generated `dist/` output was already ignored.

## Verification

- On Node.js 22.24.0: `npm ci`, `npm run lint`, `npm test` (13 passed), `npm run test:coverage` (13 passed), and `npm run build` all passed.
- All migrations applied twice to a fresh, isolated PostgreSQL 15.19 instance using local Supabase-compatible schema stubs. Assertions confirmed RLS on `contact_messages`, no client-role read grants, service-role insert access, and the blog-owner update policy.
- No live Supabase project, credentials, paid services, or existing database records were accessed or changed.

## Supabase Preview

The PR's Supabase Preview check is skipped with this check summary: “This git branch is not associated with any Supabase Branch. You can open a PR to create a new branch.” No Supabase branch was created and no integration, paid service, or security setting was changed.

After commit `cdd3864`, the single GitHub Actions `verify` job passed all five workflow steps, and the Vercel preview deployment succeeded.
