# Draftly 2.0 Architecture

## Migration strategy

Draftly 2.0 uses an incremental strangler migration. The existing Express application remains deployable while features move behind stable service boundaries. A full Next.js cutover is deferred until authentication, editor, payments, SSR metadata, and public routes have parity tests. This avoids running two incompatible session systems or exposing Supabase credentials to the browser.

## Current runtime

```text
Browser (HTML/CSS/ES modules)
  -> same-origin /api client
  -> Express security/session boundary
  -> Supabase Auth
  -> Supabase Postgres + Storage (production content)
  -> SQLite (sessions, identity mapping, payments; local content fallback)
```

Public home, Explore, and article routes are rendered with complete metadata by Express. Vercel serves the static frontend and proxies API/auth/public-render routes to Render.

## Source-of-truth rules

- Supabase Auth owns credentials and verified identities.
- When configured, Supabase Postgres owns profiles, articles, comments, likes, bookmarks, categories, tags, and newsletter subscriptions.
- SQLite owns server sessions, the Supabase/local identity mapping, memberships, payments, webhook idempotency records, and local-development content.
- Published content always comes from the same configured content store for dashboard and public APIs.
- Article HTML is sanitized on write and again on read/render.

## Security boundaries

- Browser code never receives service-role keys or provider secrets.
- Protected API operations require the server session and resource ownership checks.
- Supabase tables use RLS as defense in depth; direct article writes are revoked.
- Bookmarks are private to `auth.uid()` and enforce a composite key to prevent duplicates.
- Payment activation requires server-side signature verification and idempotent order processing.

## Next migration phases

1. Extract route handlers into domain services without changing API contracts.
2. Add revisions, notifications, follows, views, and moderation using additive migrations.
3. Introduce a component-based frontend only after Playwright parity coverage exists.
4. Reconcile and back up production records before any database cutover.
