# Draftly

A responsive editorial blogging platform built from the existing HTML, CSS, and vanilla JavaScript site. Production article content and media use Supabase; SQLite stores account mappings, sessions, memberships, payments, and local-development data.

## Current release-readiness status

This branch prepares an additive Supabase schema and an idempotent, guarded importer for SQLite-owned application records. It does **not** switch application reads/writes to Supabase or authorize a production cutover. SQLite remains the source for app sessions, memberships, payments, and audit records. Do not remove the SQLite disk or run a production data/schema migration without explicit approval and a verified backup.

The importer dry-run is read-only and can inventory the local SQLite database without Supabase credentials:

```sh
npm run migrate:supabase:dry-run
```

The local database used during this work contained no user-generated records; this is not evidence about production data. The migration and 90% coverage issues remain open until their full acceptance criteria are verified. See `DATABASE_MIGRATION.md`, `TEST_REPORT.md`, and `PRODUCTION_READINESS_REPORT.md`.
## Demo video

[![Watch the Draftly demo on YouTube](https://img.youtube.com/vi/TXyxLvZlJio/hqdefault.jpg)](https://www.youtube.com/watch?v=TXyxLvZlJio)

▶️ [Watch the demo on YouTube](https://www.youtube.com/watch?v=TXyxLvZlJio)

## Requirements

- Node.js 22.x
- npm

## Install and run

```sh
npm install
cp .env.example .env
```

Set `SESSION_SECRET` in `.env` to a random value of at least 32 characters. For example:

```sh
openssl rand -hex 32
```

Never commit `.env`; it is ignored by Git. In Render, add `NODE_ENV=production`
and a stable `SESSION_SECRET` generated with the command above. Render supplies
`PORT` automatically. The application uses SQLite for account mappings, sessions,
membership records and local-mode content. Attach a Render persistent disk
mounted at `/var/data`, then set `DATABASE_PATH=/var/data/blogging-platform.sqlite`
and `UPLOADS_PATH=/var/data/uploads`. Production content and images use
Supabase Postgres and Storage when Supabase is configured. Without the disk,
SQLite records and local-mode uploads are on ephemeral instance storage and can
be lost. The SQLite session store supports one app instance; do not scale this
service across instances with separate local disks.

For a Render Web Service use build command `npm ci` and start command `npm start`.
The production server trusts one proxy hop and uses `Secure`, `HttpOnly`, `SameSite=Lax`
session cookies. The server refuses to start if
`SESSION_SECRET` is missing or shorter than 32 characters.

## Vercel frontend and Render backend

The repository root is the project root for both services. Render settings are:

- Root Directory: `.`
- Build Command: `npm ci`
- Start Command: `npm start`
- Node.js: `22` (also pinned by `.node-version` and `engines`)
- Health Check Path: `/api/health`

`render.yaml` provides those settings and a `/var/data` persistent disk for SQLite sessions, account mappings, memberships, payments, and local uploads. Production content APIs use Supabase Postgres and article/profile images use Supabase Storage. Render assigns `PORT`; the server binds `0.0.0.0`.

Set these Render environment values privately: `NODE_ENV=production`, `DATABASE_PATH=/var/data/blogging-platform.sqlite`, `UPLOADS_PATH=/var/data/uploads`, `SESSION_SECRET` (stable random value at least 32 characters), `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `PUBLIC_APP_URL` (the Vercel origin), `BACKEND_PUBLIC_URL` (the Render origin), and `FRONTEND_ORIGIN` (the Vercel origin). Keep `FRONTEND_API_PROXY=true` enabled so OAuth callbacks and API requests go through the Vercel same-origin rewrites and use same-site cookies. Render supplies `PORT`. Do not set secrets in `render.yaml` or commit `.env`.

For Vercel, use Framework Preset **Other**, Root Directory `.`, Install Command `npm ci`, Build Command `npm run build`, and Output Directory `dist`. `scripts/build-frontend.js` copies the frontend structure to `dist/`; on Vercel, the runtime uses same-origin API paths and `vercel.json` proxies `/api`, `/auth`, and `/uploads` to Render. `FRONTEND_API_URL` is only relevant to non-proxied builds. No Supabase keys are included in frontend output.

The Render service must allow the Vercel origin in `FRONTEND_ORIGIN`. `render.yaml` sets `BACKEND_PUBLIC_URL` to `https://blogging-platform-zkur.onrender.com`; keep it aligned with the service's public origin. Google OAuth and Supabase email redirects use `BACKEND_PUBLIC_URL/auth/callback`; after verification/reset the backend redirects to the Vercel frontend. Configure Supabase Auth's Site URL as the Vercel origin. For the most reliable cookie behavior, use custom Vercel and Render domains under the same registrable domain (for example `app.example.com` and `api.example.com`).

## Supabase schema setup

The repository includes additive SQL migrations in `supabase/migrations/`. Signup/login/recovery use Supabase Auth; production article, comment, like, newsletter, and profile content uses Supabase Postgres, and uploads use the `blog-images` Storage bucket. The backend exchanges email OTP links and keeps access/refresh tokens in its server-side SQLite session store. It reads `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY` from the server environment; no Supabase secret belongs in frontend files. Direct client writes to articles are revoked so all article writes pass through the backend sanitizer.

Install the CLI on macOS with `brew install supabase/tap/supabase`, then:

```sh
supabase login
supabase link --project-ref tsmkeivqvqnyfcmaqbhb
supabase migration list --linked
supabase db pull --linked
```

Review the pulled schema and migration file before changing production. The repo migration creates tables if missing and does not drop tables or records, but an existing table with a conflicting schema needs a reviewed reconciliation migration first. After confirming compatibility, apply and verify with:

```sh
supabase db push --linked
supabase migration list --linked
```

The project URL is `https://tsmkeivqvqnyfcmaqbhb.supabase.co`. The CLI prompts for the database password during linking; enter it only in that prompt and do not put it in source, a command argument, or committed files. If it contains reserved characters, the CLI prompt avoids connection-string encoding concerns. Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SESSION_SECRET`, `PUBLIC_APP_URL` (Vercel origin), `BACKEND_PUBLIC_URL` (Render origin), and `FRONTEND_ORIGIN` (Vercel origin) in Render's private environment settings. Keep `SUPABASE_SECRET_KEY` on the backend only. `/api/health` probes whether the Supabase `profiles` relation is queryable after migration.

Do not run `supabase db push --linked` against production as part of this branch. First validate migrations in the isolated PostgreSQL CI job, review the target project's migration history and schema, obtain explicit owner approval, and verify a restorable backup. The SQLite importer also requires `MIGRATION_APPROVED=true` and an independently verified backup; its dry-run never writes to Supabase.

In Supabase Auth settings, enable email confirmations and set password minimum length to 12 with lowercase, uppercase, and numeric characters required. Set Site URL to `PUBLIC_APP_URL` and add `${BACKEND_PUBLIC_URL}/auth/callback*` to the allowed redirect URLs. Customize both the Confirm signup and Reset Password email templates so their link uses the supplied redirect and token hash, for example:

```html
<a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}">Continue</a>
```

The signup redirect includes `type=signup`; the password recovery redirect includes `type=recovery`. The backend callback verifies the one-time token and creates the server session. Without those template and URL settings, confirmation/recovery links will not complete.

To enable Google sign-in, open **Authentication → Sign In / Providers → Google** in the Supabase dashboard, enable Google, and enter the Google OAuth client ID and client secret there. Do not add the client secret to this repository or frontend environment. In Google Cloud Console, allow the Supabase project's callback URL (`https://<project-ref>.supabase.co/auth/v1/callback`) as an authorized redirect URI. In Supabase's URL configuration, allow `${BACKEND_PUBLIC_URL}/auth/callback` as a redirect URL. The app starts the PKCE flow on the backend, keeps the short-lived verifier in an HTTP-only cookie, and creates the same server-side session used by email login. No additional application environment variables are required.

Then start the site:

```sh
npm start
```

Open [http://localhost:3000](http://localhost:3000). For development with automatic server restarts, run `npm run dev`.

The SQLite database is stored at `Backend/data/blogging-platform.sqlite`; uploaded profile and cover images are stored in `Backend/uploads/`. Both directories are ignored by Git. Back up the database and uploads together. SQLite is appropriate for a single-instance, small deployment; use a managed database and shared session store before running multiple server instances.

The existing application pages are in `Frontend/pages/`, and their shared CSS, JavaScript, and images are in `Frontend/css/`, `Frontend/js/`, and `Frontend/images/`. Frontend API requests use same-origin `/api` endpoints. The Express entry point remains `server.js`; API endpoint registrations are in `Backend/routes/api.js`, database initialization is in `Backend/config/database.js`, and the membership data model is in the SQLite schema created at startup.

## Membership and annual billing

The platform includes four annual membership plans: Free, Premium, Pro, and Ultra VIP. All paid plans are valid for 365 days and are activated only after a verified payment. The backend exposes `GET /api/membership/plans`, `GET /api/membership/me`, `POST /api/membership/checkout`, and `POST /api/membership/verify` so frontend pricing pages can display prices and unlock access after payment confirmation. Razorpay keys are configured via `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`, while `ADMIN_EMAILS` allows a trusted admin to update plan pricing from the backend.

Paid checkout requires `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`; without them, checkout returns an explicit unavailable response and no membership is activated. Payment signatures are verified before paid access is granted. Razorpay webhooks additionally require `RAZORPAY_WEBHOOK_SECRET`. Existing page URLs (such as `/index.html` and `/login.html`) and `/api` endpoints remain unchanged.
The existing backend uses parameterized SQLite statements directly rather than an ORM/model layer. Its API handlers remain colocated with route registrations to avoid a behavior-changing rewrite during this filesystem reorganization; the requested `Backend/controllers/` and `Backend/models/` directories are ready for a future incremental extraction.

## Features

- Supabase email registration and verification, login, logout, forgot-password and recovery, with 12+ character upper/lowercase/numeric password rules.
- Persistent server-side SQLite sessions with HTTP-only same-site cookies; Supabase tokens remain server-side. Protected authoring/dashboard/profile routes require a verified Supabase session.
- Duplicate registrations preserve existing accounts and offer a sign-in link. Password reset uses Supabase Auth email delivery and never reveals an existing password.
- Article drafts and publishing with descriptions, categories, tags, sanitized rich text, cover-image upload, inline-image upload, preview, and edit mode.
- Owner-scoped edit, publish/unpublish, and delete actions.
- Public article reading, author profiles, related articles, likes, and comments with author-only edit/delete.
- Database-backed search, category/tag filters, newest/oldest/title sorting, pagination, and empty states.
- Profile name/email editing, profile-image upload, password change, and published-article listing.
- Persisted newsletter subscriptions with validation and duplicate prevention. No email is sent because no email service is configured.
- A one-time, user-confirmed import of old browser-only articles and drafts after signing in. Legacy plaintext credentials are not imported.
- Premium Lemon, Charcoal, and Electric Lavender styling across the existing pages.

## Data and security notes

- Supabase Auth is the source of truth for verified credentials. In production, Supabase Postgres stores articles, comments, likes, newsletter subscribers, and profiles; SQLite stores app-user mappings, memberships, payments, audit records, and server-side sessions. Authentication does not trust localStorage.
- Existing localStorage article/draft content can be imported from the sign-in flow. The old localStorage password is discarded; users must register again because it cannot be migrated safely.
- Uploaded images are limited to JPG, PNG, and WebP files up to 5 MB and checked against their file signatures.
- Article HTML is sanitized before storage and again when read from Supabase or rendered, including older records. Profile and comment text is rendered as text.
- Configure HTTPS and a strong `SESSION_SECRET` before deployment. Session cookies are marked `Secure` when `NODE_ENV=production`.
- The app is designed for a trusted single-instance deployment, not as a hardened public multi-tenant SaaS. Add operational monitoring, backups, email verification/recovery, and a production database/session service before broad public use.

## Tests

```sh
npm test
```

The API integration test covers registration and validation, duplicate accounts, persistent sessions, draft/publish/read flows, search filters, content sanitization, likes, comments, newsletter subscriptions, legacy imports, owner authorization, and logout.

## Mobile experience and public-page SEO

The checked-in frontend is static HTML/CSS/JavaScript served from Vercel, with an Express API and the article database on Render. Rather than migrate the existing app to Next.js (which would require replacing the current UI and deployment model), Vercel rewrites the public home, Explore Blogs, and `/blog/:slug` routes to Express. Express returns complete HTML for public articles and the filtered Explore listing, including metadata and structured data; the home page is the existing full HTML page with server-injected SEO metadata. Existing interactive article pages and API features continue to use the current JavaScript and endpoints.

SQLite adds a unique slug column and backfills existing articles at startup. Supabase-backed content already has slugs; updates retain an article’s slug. New links use `/blog/<slug>`, while old `/blog.html?id=<id>` links redirect to the clean URL. Only published articles are rendered publicly or added to `/sitemap.xml`. The static build adds canonical/social tags, manifest links, and the custom 404 document.

Deployment settings to verify:

- Keep the Render service origin in `vercel.json` rewrites aligned with `BACKEND_PUBLIC_URL` in Render. If the backend hostname changes, update both.
- Set Render `PUBLIC_APP_URL` to the preferred public Vercel/custom-domain origin (no path or trailing slash); this is used for canonical URLs, sitemap URLs, Open Graph URLs, and JSON-LD.
- Keep Vercel `FRONTEND_API_URL` pointed at the same Render backend. Include the preferred frontend origin in Render `FRONTEND_ORIGIN`.
- In Vercel Domains, choose one preferred hostname and configure the other hostname (including `www`, if used) to redirect to it. Vercel and Render should both serve HTTPS; Render also redirects forwarded HTTP requests in production.
- The SQLite slug backfill is automatic and additive. Supabase production content requires the existing blog schema/migrations to be applied before deployment.

For responsive checks, run the app and use Chrome DevTools **Device Toolbar** at 360, 390, and 430 px, then tablet and desktop widths. Check navigation open/close, editor fields and sticky save/publish controls with the on-screen keyboard, dashboard actions, and the Explore search/empty states. Run Lighthouse in mobile mode for Performance, Accessibility, Best Practices, and SEO. For article schema, test a deployed public article URL with Google’s Rich Results Test and inspect `/robots.txt` and `/sitemap.xml`.

## Main pages

- `Frontend/pages/index.html` — landing page and subscription form
- `Frontend/pages/blogs.html` — searchable public article list
- `Frontend/pages/blog.html?id=<id>` — article, likes, comments, and related articles
- `Frontend/pages/editor.html` — protected article authoring and editing
- `Frontend/pages/dashboard.html` — protected article management and account statistics
- `Frontend/pages/profile.html` — public author profile or private account settings
- `Frontend/pages/login.html` and `Frontend/pages/signup.html` — account flows
- `Frontend/pages/legal.html` — privacy, service, and affiliate disclosures

## Vercel frontend API configuration

Set `FRONTEND_API_URL` in Vercel as a build-time environment variable:

1. Open the Vercel project.
2. Open **Settings -> Environment Variables**.
3. Add `FRONTEND_API_URL`.
4. Set the value to the Render backend origin only, including scheme but excluding `/api` and any path:

```text
https://blogging-platform-zkur.onrender.com
```

The Vercel build also has this validated public backend origin as a default, so a missing project variable no longer causes the reported failure. Set the variable explicitly for Production and Preview if you want environment-specific API origins; explicit environment values always override the default. Do not add a trailing slash or an endpoint such as `/api/blogs`. The build script normalizes a trailing slash and writes the origin to `dist/runtime-config.json`. Vercel builds require HTTPS; `http://localhost:3000` is accepted only for local builds and is rejected when `VERCEL=1`.

Use these Vercel project settings:

- Root Directory: `.`
- Install Command: `npm ci`
- Build Command: `npm run build`
- Output Directory: `dist`
- Node.js: 22.x

For local frontend builds:

```sh
FRONTEND_API_URL=http://localhost:3000 npm run build
```

## Render CORS and authentication configuration

Set these private Render environment variables:

- `NODE_ENV=production`
- `SESSION_SECRET=<stable random value of at least 32 characters>`
- `PUBLIC_APP_URL=https://your-vercel-domain`
- `BACKEND_PUBLIC_URL=https://your-render-service.onrender.com`
- `FRONTEND_ORIGIN=https://your-vercel-domain`
- the Supabase URL, publishable key and secret key

`FRONTEND_ORIGIN` may contain multiple comma-separated origins. The backend also allows `PUBLIC_APP_URL`. Production session cookies require HTTPS and use `Secure; HttpOnly; SameSite=None` for credentialed cross-origin browser requests. Use same-site custom domains for improved cookie reliability.

Never put `SESSION_SECRET`, Supabase secret keys or database credentials in Vercel environment variables or frontend build configuration.

## Quality and migration commands

```sh
npm ci
npm run dev
npm test
npm run test:coverage
npm run lint
npm run build
npm run migrate:supabase:dry-run
```

`npm run test:coverage` currently enforces a regression floor of 82% lines, 60% branches, and 80% functions. This is below the requested 90% target; see `TEST_REPORT.md` and issue #16.

Only run the apply migration after approval and a verified backup:

```sh
npm run migrate:supabase
```

Security, audit, fix, test, migration and deployment details are maintained in:

- `AUDIT_REPORT.md`
- `ISSUE_REPORT.md`
- `FIX_REPORT.md`
- `SECURITY_REPORT.md`
- `TEST_REPORT.md`
- `PERFORMANCE_REPORT.md`
- `DATABASE_MIGRATION.md`
- `DEPLOYMENT_GUIDE.md`
- `PRODUCTION_READINESS_REPORT.md`
- `CHANGELOG.md`
