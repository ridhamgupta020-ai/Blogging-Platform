# Draftly Security Report

**Scope:** Static code review, targeted integration tests, isolated PostgreSQL migration validation, and dependency audit. No live production endpoint, account, database, or credential was accessed.

## Findings

### High — Stored XSS through direct Supabase article writes — Fixed in branch; deployment pending

Authenticated Supabase users previously had direct insert/update/delete grants on `public.blogs`. That let a user bypass the Express write sanitizer. Article content is rendered as HTML in server and browser views, so a stored payload could execute for readers.

**Remediation:** New migration revokes article write grants from `anon` and `authenticated`, explicitly preserves `service_role` writes, and retains public reads. Shared sanitization now applies at Supabase mapping, SQLite API read, and server-render boundaries to protect existing rows.

**Verification:** Regression tests cover script tags, event handlers, malicious links, and safe formatted content. The new and existing migrations ran twice in isolated PostgreSQL 15.19; client writes were denied and backend writes/public reads retained.

**Deployment status:** The migration has not been applied to production. Until an approved migration deploys, the production database may retain its previous grants.

### Medium — Inline-script CSP exception — Fixed in branch

The previous `script-src` allowed `'unsafe-inline'` to support inline page scripts and editor event handlers. These were moved to same-origin JavaScript and CSP now omits that exception. A response-header integration assertion and repository scan verify the change.

### Medium — Razorpay signature parsing — Fixed in branch

The prior verification compared the raw HMAC bytes to the UTF-8 representation of the hexadecimal signature. This rejected genuine Razorpay signatures. The verifier now validates and hex-decodes the signature before constant-time comparison; the mocked checkout test verifies a valid payment and invalid-signature rejection.

## Existing Controls Reviewed

- Secure, HTTP-only server sessions; session contents are stored server-side in SQLite.
- CSRF token enforcement for state-changing API routes.
- Credentialed same-origin proxy configuration in `vercel.json` and `render.yaml`.
- Supabase RLS and route-level ownership checks.
- Image MIME allowlisting, size limits, and magic-byte validation; Supabase Storage uses user-prefixed object paths and non-upserting unique names.
- Article/comment sanitization, plain-text comment rendering, parameterized SQLite queries, and constant-time payment signature comparison.
- Password recovery destroys the app session after password update; logout also destroys the local session.

## Residual Risks and Limits

- `style-src` retains `'unsafe-inline'`; no executable script allowance remains. Tightening inline styles needs a separate compatibility review because UI code uses dynamic styles.
- SQLite is the shared session and payment store. Render configuration is single-instance; scaling to multiple instances requires a shared session/data design.
- The migration script transfers only a subset of SQLite data. No production cutover is safe until the remaining records/assets and identity mappings have an approved, tested plan.
- Dashboard configuration, key rotation, Supabase Auth templates/providers, storage bucket state, Razorpay live webhook setup, and backup/PITR were not remotely inspected.
- `npm audit --omit=dev` reported zero known production dependency vulnerabilities; this is not a guarantee against unknown vulnerabilities.
