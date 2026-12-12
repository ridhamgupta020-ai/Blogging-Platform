# SQLite to Supabase PostgreSQL Migration

## Safety Status

No production migration was executed. Do not remove the Render SQLite disk, disable SQLite writes, or switch production traffic solely because Supabase content APIs are enabled. The current migration script is a partial content transfer, not a complete application-data cutover.

## Current Data Ownership

| Data | Current production store | Existing transfer |
|---|---|---|
| Verified credentials | Supabase Auth | Not copied by script |
| App user mapping | SQLite `users` | Upserted to Supabase `profiles` when an ID is mapped |
| Articles/categories | Supabase Postgres in production; SQLite in local mode | SQLite-to-Supabase upserts exist |
| Comments/likes/newsletter | Supabase Postgres in production; SQLite in local mode | Upserts exist |
| Contact messages | SQLite `contact_messages` | Not migrated, although a Supabase target table exists |
| Membership plans/features | SQLite catalog/config | Not migrated; may be reseeded and reconciled |
| Membership assignments | SQLite `user_memberships` | No target schema or transfer |
| Payment transactions/webhook events/audit logs | SQLite | No target schema or transfer |
| Profile/article images | Supabase Storage in production; local files in local mode | Local file transfer/reference reconciliation is not implemented |
| Sessions | SQLite, including Supabase access/refresh tokens | Intentionally do not copy; require reauthentication or keep existing session store |
| Browser-local drafts | Each user's browser storage | Separate user-confirmed import flow; not in the database migration |

The script maps rows for profiles, categories, articles, comments, likes, and newsletter subscribers. It does not migrate local avatar paths, local upload objects, contact messages, membership/payment/audit records, or browser data.

## Safe Dry Run

The dry run reads the configured SQLite database, needs no Supabase credentials, and prints source counts plus uncovered data categories:

```sh
npm run migrate:supabase:dry-run
```

Set `DATABASE_PATH` to an isolated, reviewed SQLite copy. A missing source file is reported as blocked; no target database is contacted.

## Apply Preconditions

The apply path now refuses to run unless:

1. A data owner has explicitly approved the migration (`MIGRATION_APPROVED=true`).
2. `MIGRATION_BACKUP_PATH` points to a separate SQLite backup.
3. The backup passes SQLite `integrity_check` and row counts match all required source tables.
4. Supabase credentials are configured securely.

After the full destination schema and omitted data paths are implemented and tested, the command shape is:

```sh
MIGRATION_APPROVED=true \
MIGRATION_BACKUP_PATH=/secure/backups/blogging-platform.sqlite \
npm run migrate:supabase
```

These checks do **not** make the current transfer complete; do not run it against production. Create a consistent SQLite backup with SQLite's backup API/CLI rather than copying a live database file while WAL writes may be pending.

## Required Completion Plan

1. Reconcile every SQLite user with the correct confirmed Supabase Auth identity; do not rely on UUID shape alone.
2. Define target schema and ownership/access rules for contacts, memberships, payments, webhook events, and audit records. Treat payment state as immutable historical data.
3. Transfer local images to Supabase Storage, validate file signatures and object ownership, and update every avatar/article reference before cutover.
4. Decide how account sessions are invalidated/re-established without copying access or refresh tokens.
5. Test idempotent migration, row counts, foreign keys, content, timestamps, media, role permissions, and cross-user access on an isolated staging Supabase project.
6. Require explicit production-owner approval and a verified pre-migration backup. Keep SQLite and a rollback path until post-cutover reconciliation is signed off.

## Validation Performed

Repository migrations, including the new article-write privilege migration, were applied twice to isolated PostgreSQL 15.19 with test-only Supabase-compatible `auth` and `storage` stubs. Key RLS/grant assertions passed. This does not verify production schema history, existing rows, Auth identities, or Storage objects.
