# Draftly UI Audit Report

Date: 2026-12-16

The local HTML, CSS, client JavaScript, Express routes, SQLite queries, and Supabase adapter were reviewed. No production writes or migrations were performed.

| Area | Status | Evidence |
| --- | --- | --- |
| Shared palette and contrast | PASSED | The final shared token layer defines explicit light surfaces, ink, muted ink, brand colors, inputs, and focus states. |
| Navigation | PARTIALLY COMPLETED | Shared mobile controls, auth states, and keyboard focus styles exist. Manual browser testing remains outstanding. |
| Explore consistency | PASSED (code path) | `/blogs` and `/api/blogs` filter published status. Supabase and dashboard use the same configured content store. No fake data was added. |
| Features claims | PASSED | Unsupported monetization is Planned; unavailable campaign sending is disclosed; emoji headings were replaced with SVGs. |
| Contact | PASSED (implementation) | Success follows a successful API response; the server validates, sanitizes, rate-limits, and persists. Live storage was not exercised. |
| Payments | PARTIALLY COMPLETED | Existing verification and duplicate-order protection were preserved. No transaction was executed. |
| Live Lighthouse/axe | BLOCKED | No browser automation stack or deployed test credentials were available. |

Verified fixes include removal of CSP-incompatible editor markup, active formatting state, upload validation, draft-loss protection, and semantic contact feedback.

The shared stylesheet still contains legacy declarations before the final token layer. A future refactor should remove those rules with screenshot regression coverage.
