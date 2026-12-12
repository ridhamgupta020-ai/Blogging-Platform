# Draftly Deployment Guide

## Deployment Layout

- Vercel serves the static frontend from `dist/`.
- `vercel.json` rewrites `/api`, `/auth`, `/uploads`, public article routes, and SEO routes to the Render Express service.
- Render runs the Node.js 22 backend and holds SQLite app-user mappings, sessions, memberships, payments, audit records, and local-mode data on its persistent disk.
- Supabase Auth handles credentials; production content APIs use Supabase Postgres and article/profile images use the `blog-images` Storage bucket.

The SQLite session store requires a persistent disk and a single backend instance. Do not scale multiple Render instances against independent local disks.

## Vercel

Set Framework Preset **Other**, Root Directory `.`, Install Command `npm ci`, Build Command `npm run build`, and Output Directory `dist`. Vercel builds mark the API as same-origin proxied; verify the rewrites in `vercel.json` remain aligned with the backend hostname.

`FRONTEND_API_URL` may be used for a non-proxied build and must be an HTTPS origin without a path. No Supabase secret or Razorpay secret belongs in Vercel's frontend build environment.

## Render

`render.yaml` pins Node 22, runs `npm ci`/`npm start`, configures a persistent disk, and sets `FRONTEND_API_PROXY=true`. Keep the flag enabled for Vercel same-origin API rewrites, auth callbacks, and same-site session cookies.

Set private environment values in Render:

- `SESSION_SECRET` (stable random value, at least 32 characters)
- `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`
- `PUBLIC_APP_URL`, `BACKEND_PUBLIC_URL`, `FRONTEND_ORIGIN`
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` only when real payment is enabled
- `DATABASE_PATH=/var/data/blogging-platform.sqlite`, `UPLOADS_PATH=/var/data/uploads`

Never put credentials in `render.yaml`, source, shell arguments, or frontend assets. `render.yaml` uses `sync: false` for sensitive configuration.

## Supabase Configuration

Review all SQL migrations and apply them to an isolated staging project first. The article privilege migration revokes direct client writes and preserves backend service-role access. Confirm email templates, Google provider redirects, Storage bucket rules, and current migration history in the dashboard.

Production migration or schema changes require a data-owner approval and verified backup. No production migration is authorized by this guide. See [DATABASE_MIGRATION.md](./DATABASE_MIGRATION.md) for the incomplete SQLite transfer scope.

## Checks Before Release

```sh
npm ci
npm run lint
npm test
npm run test:coverage
npm run build
npm audit --omit=dev
```

Review GitHub Actions checks and the Vercel preview. Test auth, password recovery, account logout, article workflows, file uploads, membership verification/webhook handling, and rollback on a staging environment before promotion. Local tests cannot verify live provider credentials or dashboard configuration.

## Health and Rollback

- `GET /api/health` reports API and Supabase connection status.
- Keep Vercel and Render origins aligned in `vercel.json`, `BACKEND_PUBLIC_URL`, `PUBLIC_APP_URL`, and `FRONTEND_ORIGIN`.
- On application-only failure, restore the previous Vercel/Render deployment without modifying database records.
- For a database change, stop writes, use the reviewed rollback plan, and restore only from a verified backup. Do not delete the source SQLite database or Supabase records as part of rollback.

## Current Verification Boundary

Local builds, tests, dependency audit, and isolated PostgreSQL migrations passed. Live Vercel/Render/Supabase settings, production secrets, provider callbacks, backups/PITR, and Razorpay webhooks were not accessed.

The Supabase Preview check on PR #18 was skipped because the project integration reports that “Creating a new preview branch per PR is disabled.” The owner chose to keep previews disabled; isolated local PostgreSQL migration validation is the intended CI substitute. No preview setting or paid service was enabled. The decision is recorded in [#20](https://github.com/ridhamgupta020-ai/Blogging-Platform/issues/20).
