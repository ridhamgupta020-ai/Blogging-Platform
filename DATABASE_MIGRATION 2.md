# SQLite to Supabase PostgreSQL Migration

No production migration was executed.

## Requirements

Set:

- `SUPABASE_URL`
- `SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SECRET_KEY`
- `DATABASE_PATH`

## Dry Run

```bash
npm run migrate:supabase:dry-run
```

The dry run reports counts and unmapped users without writing.

## Apply

Only after explicit approval and a verified backup:

```bash
npm run migrate:supabase
```

The script:

- Stops if any legacy user lacks a valid verified Supabase UUID.
- Uses stable UUIDs for repeatable article/comment/like/subscriber upserts.
- Migrates profiles, categories, articles, comments, likes and newsletter subscribers.
- Does not delete SQLite data.
- Does not change the active application database automatically.

## Validation

Before switching production traffic:

1. Compare source and target row counts.
2. Verify foreign-key relationships and no orphaned articles/comments/likes.
3. Verify article titles, slugs, content, status and timestamps.
4. Verify subscriber email uniqueness and active state.
5. Test login and cross-user access using a staging Supabase project.
