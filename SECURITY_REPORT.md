# Draftly Security Report

## Controls

- Supabase Publishable Key and Secret Key are server-only environment variables.
- Session cookies are HttpOnly and `Secure` in production.
- Mutating `/api` requests require a matching CSRF token.
- Helmet, CSP, frame ancestors, object-src, referrer policy and origin allowlisting are enabled.
- Article content is sanitized with `sanitize-html` on write.
- Uploads are memory-buffered, MIME-restricted and signature-validated.
- Article, comment and profile ownership checks remain in backend route/service paths.
- Supabase RLS policies and backend authorization are both present for the target PostgreSQL schema.
- Password reset and authentication flows use Supabase Auth.

## Dependency Result

`npm audit` reported 0 known vulnerabilities after `npm ci`.

## Remaining Risks

- CSP includes `script-src 'unsafe-inline'` until inline scripts are removed or replaced with nonces.
- The existing frontend uses `innerHTML` in several modules. Backend sanitization is the primary protection, and a content-security review should accompany future editor changes.
- Cross-origin authentication depends on deployment domains. Same-site custom domains are preferred.
- Supabase service-secret authorization must remain server-side; RLS alone is not a backend authorization boundary.
- Live infrastructure security, secrets rotation and Supabase dashboard policies require a production-owner review.
