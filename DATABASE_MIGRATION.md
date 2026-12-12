# SQLite to Supabase PostgreSQL Migration

## Status

**Preparation only; no production migration or cutover was performed.** The application remains hybrid: Supabase Auth and production article/content APIs coexist with SQLite-owned sessions, account mappings, memberships, payments, and audit records. Keep the SQLite database and uploads until the complete migration is approved, executed, and reconciled.

Issue #17 (High) remains open. The importer provides a guarded, repeatable copy path but does not switch application reads/writes, migrate browser-local drafts, or establish production rollback.

## Data inventory and destination mapping

| Source (SQLite) | Destination | Import behavior / limitation |
|---|---|---|
| `users` | Supabase Auth identity + `profiles` | Requires matching UUID and confirmed email or verified Google identity; password hashes are not transferred. |
| `blogs` | `blogs`, `categories` | Stable IDs, original slug and timestamps preserved; article HTML sanitized and references reconciled. |
| `comments`, `likes` | `comments`, `likes` | Ownership and referenced user/article mappings validated. |
| `newsletter_subscribers` | `newsletter_subscribers` | Deterministic IDs and replay-safe mapping ledger. |
| `contact_messages` | `contact_messages` | Imported when table exists; older sources without this optional table report it as absent/empty. |
| `membership_plans`, `membership_features`, `plan_features` | Matching Supabase tables | Seed and source records are reconciled via stable IDs. |
| `user_memberships` | `user_memberships` | User/plan references required; original state and timestamps retained. |
| `payment_transactions`, `payment_webhook_events` | Matching payment tables | Unique order/event IDs and existing values retained; service-role-only access. |
| `membership_audit_logs` | `membership_audit_logs` | User/plan references checked; service-role-only access. |
| `legacy_imports`, `legacy_import_records` | `legacy_imports` | Existing links mapped; absent optional legacy table is reported. |
| Local profile, cover, and inline images | Supabase Storage `blog-images` | Local/data-URL images are signature checked, uploaded to deterministic paths, downloaded again, and SHA-256 verified. Existing bucket images are downloaded and validated. |
| External HTTPS image URLs | Same URL | Preserved but not copied; counted as a migration gap. |
| `sessions` | None | Session tokens are intentionally excluded; users must reauthenticate after a separately planned cutover. |
| Browser-local drafts | None in this importer | Existing user-confirmed import flow remains separate. |

`sqlite_migration_records` is the source-to-destination mapping ledger. The importer verifies source IDs against ledger entries, checks that mapped destinations exist, and rejects conflicting ownership or identity mappings. Deterministic IDs and upserts make a replay idempotent.

## Safe dry run

Run on the source or a reviewed copy; this mode is read-only and requires no Supabase credentials:

```sh
npm run migrate:supabase:dry-run
```

The inventory reports counts, unmapped users, image integrity categories, excluded session count, and absent optional tables. Missing required source tables stop the run; absent `contact_messages` and `legacy_import_records` are treated as empty and explicitly reported. In the local SQLite snapshot used for this branch, there were no user-generated records; this does not describe or validate production data.

## Apply safeguards

Apply is blocked unless all of the following hold:

1. The owner has explicitly approved the migration (`MIGRATION_APPROVED=true`).
2. `MIGRATION_BACKUP_PATH` points to a separate, verified SQLite backup.
3. Source and backup pass `integrity_check`, `foreign_key_check`, all required table counts, and per-table logical checksums.
4. Supabase service-role credentials are configured only in the trusted backend environment.
5. Auth identities and referenced media pass preflight checks.

The CLI migrates the verified backup snapshot, not the live source. Example command shape for a future approved migration:

```sh
MIGRATION_APPROVED=true \
MIGRATION_BACKUP_PATH=/secure/backups/blogging-platform.sqlite \
npm run migrate:supabase
```

**Do not run this against production without explicit approval and a tested backup/restore procedure.** No apply operation was performed during this work.

## Verification performed

- Fixture tests cover each transferred record class, missing/invalid media, image upload checksum verification, verified identity requirements, replay idempotency, and backup mismatch despite matching row counts.
- Dry-run regression tests cover absent optional tables and rejection of missing required tables.
- Repository Supabase migrations were applied twice to an isolated PostgreSQL 15 test cluster using test-only Auth/Storage stubs.
- SQL assertions verified RLS, client/service-role grants, constraints, and published-versus-draft visibility.
- The actual local read-only dry run completed. It reported no user-generated records; it made no Supabase connection or writes.

Local PostgreSQL does not reproduce Supabase dashboard configuration, Auth identity state, Storage policy behavior, project migration history, or provider-specific operational settings. Supabase PR previews remain disabled by owner decision; isolated PostgreSQL CI is the substitute.

## Rollback and cutover limits

- Preserve the source SQLite database, upload directory, and a separately verified backup.
- This importer does not delete source records, and it has no automated destination rollback. If a copy partially fails, stop and reconcile its mapping ledger; deterministic replay is the supported recovery path.
- Do not switch production traffic or remove SQLite until a separately reviewed cutover plan covers runtime reads/writes, sessions, dual-write/maintenance window, foreign-key reconciliation, media references, and a tested rollback.
- The current application still depends on SQLite for sessions, memberships, payments, and audit data; completing this importer alone cannot retire SQLite.

## Findings

| Issue | Severity | Affected files | Root cause | Implemented solution | Verification | Remaining risk / status |
|---|---|---|---|---|---|---|
| #17 | High | `Backend/services/sqlite-supabase-migration.js`, `scripts/migrate-sqlite-to-supabase.js`, `supabase/migrations/20261105000100_sqlite_application_data.sql` | Prior content-only migration omitted locally persisted financial, membership, contact, audit, and media data. | Added destination schema, guarded idempotent importer, identity checks, media validation, reconciliation, and backup safeguards. | Fixture tests, twice-replayed isolated PostgreSQL migrations, and successful local dry run. | Runtime cutover and live Auth/Storage verification remain undone; keep open. |
