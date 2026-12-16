# Draftly 2.0 Application Audit

## Existing product

Draftly is an editorial publishing platform with authenticated drafting/publishing, public SEO article pages, Explore search and taxonomy filters, creator profiles, comments, likes, newsletters, annual memberships, and Razorpay checkout.

## Frontend

The application has 19 HTML documents and shared vanilla JavaScript/CSS. Primary workflows are home, Explore, reader, editor, dashboard, profile, authentication/recovery, pricing, newsletter, company/legal, contact, and 404. API access is centralized in `Frontend/js/api.js`; shared auth/navigation behavior lives in `platform.js`.

Risk: the shared stylesheet contains layered legacy rules and later specificity overrides. Replacing it safely requires visual regression coverage. The editor uses `contenteditable` and deprecated `execCommand`; Tiptap parity must cover sanitization, autosave, legacy HTML, and mobile behavior before cutover.

## Backend and data

Express registers public SSR/SEO routes in `server.js` and JSON/auth/content/payment routes in `Backend/routes/api.js`. SQLite initializes additive local tables. Supabase migrations define profiles, categories, blogs, comments, likes, subscribers, RLS, storage policies, aggregate RPCs, and restricted direct writes.

Production is deliberately hybrid: Supabase stores content/auth/media while SQLite stores sessions, identity mapping, memberships, payments, and audit records. Removing SQLite now would lose required operational state.

## Security controls found

- Supabase email and Google OAuth with server-held tokens.
- HTTP-only server sessions, CSRF protection, strict CORS, Helmet/CSP, and rate limits.
- Parameterized SQLite queries and server-side input normalization.
- HTML allowlist sanitization on write/read/render.
- File signature/type/size validation and owner-folder Storage policies.
- Razorpay signature/webhook verification and payment idempotency.
- Supabase RLS plus revoked direct client article writes.

## Verified gaps

- No private bookmarks, follows, notifications, revisions, view analytics, reports, or full admin domain existed at audit time.
- No Playwright dependency or screenshot regression suite exists.
- Coverage thresholds are below the requested 90% target.
- SQLite session/payment persistence prevents safe horizontal scaling.
- The production migration still needs full identity, contact, payment, membership, audit, and media reconciliation.

## Decision

Keep the existing app operational and add Draftly 2.0 capabilities vertically with additive schemas and tests. Do not introduce a parallel Next.js authentication/session implementation until parity tests exist.
