# Draftly Deployment Guide

## Pre-Deployment

- Use Node.js 22.x and `npm ci`.
- Copy `.env.example` to a secure environment configuration.
- Generate a unique `SESSION_SECRET` of at least 32 characters.
- Configure Supabase URL, publishable key and secret key.
- Set `PUBLIC_APP_URL`, `BACKEND_PUBLIC_URL`, and `FRONTEND_ORIGIN`.
- Add verified redirect URLs in Supabase Auth.
- Prefer a same-site custom domain for frontend and backend.
- Run tests, lint and the frontend build.

## Vercel Frontend

Set `FRONTEND_API_URL` to the HTTPS Render backend origin.

```bash
npm ci
npm run build
```

## Render Backend

Use `npm ci` as build and `npm start` as start command.
Attach persistent storage only while SQLite and local uploads are still in use.

## Health

- `GET /api/health` reports application and Supabase status.
- `/api/csrf` issues a session-bound CSRF token.

## Rollback

1. Stop traffic to the new deployment.
2. Restore the prior Render/Vercel deployment.
3. Restore SQLite backup if it changed.
4. Do not restore Supabase unless a verified backup is available.

## Database Backup

Before migration or schema changes:

- Export the SQLite database and verify file integrity.
- Take a Supabase backup or verify point-in-time recovery is enabled.
- Record row counts and migration script output.
