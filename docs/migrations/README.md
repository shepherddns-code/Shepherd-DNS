# ShepherdDNS — Database Migrations

## How migrations work

Migrations are numbered SQL files in this directory.
They must be run in order. Each migration is idempotent (safe to re-run).

## Running migrations

For a new Supabase project, you can run `docs/supabase_setup.sql` once. It contains `docs/schema.sql`, `docs/rls.sql`, `docs/seed.sql` and migrations `001`–`012` in order.

Or run each file below in the Supabase SQL Editor, AFTER `docs/schema.sql`, `docs/rls.sql` and `docs/seed.sql`, in order:
1. `001_initial_schema.sql` — creates `schema_migrations` and marks 001–003 applied
2. `004_tenant_dns_config.sql` — per-tenant DNS config and log retention columns
3. `005_dedupe_unique_keys.sql` — unique keys for `dns_queries` and `parent_review_queue` (removes existing duplicates first)
4. `006_tenant_settings.sql` — per-family AI settings columns on `tenants`
5. `007_reward_expiry.sql` — Reward Mode expiry and rule-restore columns on `modes`
6. `008_time_limits.sql` — daily time limits and daily usage tables with RLS
7. `009_time_limit_people.sql` — family-member target type for shared daily limits
8. `010_pending_review_queue_unique.sql` — pending-only review queue unique key so resolved titles can be suggested again
9. `011_internet_pauses.sql` — temporary internet pauses for a device or family member with RLS
10. `012_grants.sql` — table privileges for the Supabase API roles (`anon`, `authenticated`, `service_role`)

Future migrations follow as `012_...`, `013_...`, etc.

## Migration tracking table

The `schema_migrations` table records which migrations have been applied.
It is created by the first migration.

## Adding a new migration

1. Create `NNN_description.sql` where NNN is the next number
2. Start with the idempotency guard:
   ```sql
   DO $$ BEGIN
     IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = 'NNN') THEN
       -- your changes here
       INSERT INTO schema_migrations (version, description) VALUES ('NNN', 'description');
     END IF;
   END $$;
   ```
3. Test on a staging Supabase project first
4. Apply to production via the SQL editor
