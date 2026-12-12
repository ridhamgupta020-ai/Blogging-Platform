# Changelog

## Final production-readiness branch

- Added repeatable PostgreSQL 15 CI validation that applies the Supabase migrations twice and checks grants, RLS, constraints, and row visibility without using a live Supabase project.
- Added an additive Supabase destination schema and a guarded SQLite importer for profiles, content, memberships, payments, audit records, contact messages, legacy imports, and media references.
- Required verified Auth identities, a separate integrity-checked SQLite backup, explicit approval for apply mode, deterministic mappings, and destination reconciliation; intentionally exclude existing session tokens.
- Made dry-run inventory tolerate absent optional legacy tables while rejecting missing required source tables.
- Added importer regression coverage and a coverage regression floor (82% lines, 60% branches, 80% functions). The requested 90% target remains open.
- Removed stale numbered report snapshots; confirmed generated `dist/` output and `.DS_Store` are already ignored and untracked.
- Updated readiness, migration, security, test, performance, and deployment reports with verified results and limitations.

## Production Readiness Update

- Enabled Helmet security headers and a Content Security Policy.
- Added CSRF token issuance and enforcement for mutating API requests.
- Updated the frontend API client to attach CSRF tokens.
- Added a CSRF rejection integration assertion.
- Standardized session cookies as HttpOnly and `SameSite=Lax`.
- Added a repeatable, dry-run-capable SQLite-to-Supabase migration script.
- Added migration, audit, security, test, fix and deployment reports.
- Added Node watch mode, test coverage, ESLint and Prettier commands.
- Added `npm ci`, test, lint and build GitHub Actions configuration.
