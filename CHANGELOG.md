# Changelog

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
