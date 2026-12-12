# Draftly Deployment Guide

## Deployment layout

- **Frontend:** Vercel static build from repository root; `npm run build`; output `dist/`.
- **Backend:** Render Node.js 22 service; `npm ci` / `npm start`; persistent disk for SQLite and uploads.
- **Database/auth/media:** Supabase Auth and Postgres/Storage for configured production content flows. SQLite still owns application sessions, mappings, memberships, payments, audit records, and local-mode data.
- **Routing:** `vercel.json` proxies `/api`, `/auth`, and `/uploads` to Render. Keep rewrites and Render `BACKEND_PUBLIC_URL`, `PUBLIC_APP_URL`, and `FRONTEND_ORIGIN` aligned.

The SQLite session store requires a persistent disk and one backend instance. Do not horizontally scale Render instances with separate local disks.

## Private configuration

Configure sensitive values in the relevant platform's private environment settings only:

- Render: `SESSION_SECRET` (stable random value, 32+ characters), `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `PUBLIC_APP_URL`, `BACKEND_PUBLIC_URL`, `FRONTEND_ORIGIN`, and persistent `DATABASE_PATH`/`UPLOADS_PATH`.
- Razorpay: set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` only when real payment is enabled and verified.
- Vercel: `FRONTEND_API_URL` only for a non-proxied build; do not put Supabase service-role or Razorpay secrets in frontend build variables.

Do not commit secrets, include them in command arguments, or place credentials in `render.yaml`.

## CI migration validation

The GitHub Actions PostgreSQL job starts an isolated PostgreSQL 15 service with test-only `auth`/`storage` schemas and roles, applies every checked-in migration twice, and asserts RLS, grants, constraints, and row visibility. This is intentionally not a live Supabase project and cannot validate dashboard settings, Auth users, Storage policies, or project migration history.

Supabase preview branches remain disabled by owner decision. Do not enable them or a paid service without explicit approval.

## Local release checks

Use the required Node.js 22 runtime:

```sh
npm ci
npm run lint
npm test
npm run test:coverage
npm audit
npm run build
npm run migrate:supabase:dry-run
```

Coverage currently has an 82/60/80 regression floor (lines/branches/functions); the requested 90% target remains unmet. The migration dry-run is read-only and requires no Supabase credentials.

## Production migration gate

No production migration was performed. Do not run `supabase db push --linked` or `npm run migrate:supabase` against production until:

1. The owner explicitly approves the scope and timing.
2. The target schema and existing migration history are reviewed.
3. A separate backup is verified/restorable.
4. The SQLite import preflight, Auth identity mapping, Storage/media checks, and reconciliation pass.
5. A cutover and rollback plan is approved.

The importer requires `MIGRATION_APPROVED=true` plus `MIGRATION_BACKUP_PATH`; it validates integrity, foreign keys, row counts, and per-table checksums and migrates from the static backup. This safeguard does not complete runtime cutover.

## Health and rollback

- Backend health endpoint: `GET /api/health`.
- For application-only regression, restore the previous Vercel/Render deployment without modifying database records.
- Keep SQLite and uploads until a separately reviewed cutover is validated.
- If an approved database operation fails, stop writes and follow the approved backup restore plan. The importer does not automatically delete destination records.

## Tracked deployment findings

| Issue / severity | Affected files | Root cause | Implemented solution | Verification | Remaining risk / status |
|---|---|---|---|---|---|
| #17 — High | `Backend/services/sqlite-supabase-migration.js`, `scripts/migrate-sqlite-to-supabase.js`, `supabase/migrations/20261105000100_sqlite_application_data.sql` | Runtime still depends on SQLite for session, membership, payment, and audit state. | Added guarded migration preparation; no production traffic/read switch is enabled. | Local dry-run and isolated migration tests pass. | No production cutover or rollback rehearsal; open. |
| #20 — Low | `.github/workflows/ci.yml`, `scripts/postgres-test-bootstrap.sql`, `scripts/postgres-migration-check.sql` | Supabase per-PR branch creation remains disabled. | Keep setting unchanged and use isolated PostgreSQL 15 validation in CI. | Local migrations replay twice; RLS/grant/constraint assertions pass. | Remote PR CI and owner acceptance remain pending; open. |
| SEC-DEPLOY-01 — High | `supabase/migrations/20261104000100_restrict_direct_blog_writes.sql` | Security grant migration is not applied to a live project. | Keep rollout approval- and backup-gated. | Isolated grant checks pass; live state not queried. | Production direct-write grants remain unverified; deployment blocker. |

## Verified and unverified

The public backend health endpoint returned HTTP 200 with Supabase reported configured and connected. The Vercel `/blogs` page and homepage loaded; the 390px homepage check found no horizontal overflow. Local lint/tests/coverage/build/audit and isolated PostgreSQL migration replay passed.

Live provider OAuth, email reset, Razorpay payments/webhooks, production Supabase grants/Storage, private platform variables, backup/PITR, production migration, and complete Lighthouse/mobile accessibility checks were not verified.
