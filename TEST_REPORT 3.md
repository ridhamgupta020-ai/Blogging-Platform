# Draftly Test Report

## Automated Results

| Check | Result |
|---|---|
| `npm ci` | Pass |
| `npm test` | 2 suites passed, 2 tests passed |
| `npm run build` | Pass |
| `npm run migrate:supabase:dry-run` | Pass: safely blocked because no SQLite database exists in the current checkout |
| `npm audit` | 0 vulnerabilities |
| `npm run test:coverage` | Executed; line coverage 67.47%, branch 52.11%, function 61.06% |

## Security Assertions

- Mutating API requests without a CSRF token return 403.
- Login, logout and protected routes are exercised.
- Cross-user article workflows are exercised.
- Sanitized article content and invalid payload behavior are exercised.

## Blocked/Remaining

- Meaningful 80% backend coverage is not yet established.
- Playwright end-to-end tests are not included.
- Live PostgreSQL migration validation is blocked by missing database credentials and user approval.
- Live Supabase Storage migration cannot be verified without target credentials.
