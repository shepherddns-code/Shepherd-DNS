-- Migration 005: unique keys for DNS query logs and the parent review queue
--
-- Fixes two gaps found when the SQL was first run on a real Postgres:
--   1. dns_queries stored the same AdGuard log entry more than once when the
--      poller read it again. A unique key lets ingestion skip duplicates.
--   2. parent_review_queue had no unique key on (tenant_id, review_type, title),
--      so the health check's upsert with onConflict failed.
--
-- Existing duplicate rows are removed (the oldest row is kept) before each key
-- is added. Requires PostgreSQL 15+ (NULLS NOT DISTINCT).

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '005') THEN

    -- ── 1. dns_queries: one row per AdGuard log entry ─────────
    DELETE FROM dns_queries a
    USING dns_queries b
    WHERE a.ctid < b.ctid
      AND a.tenant_id = b.tenant_id
      AND a.timestamp = b.timestamp
      AND a.domain   = b.domain
      AND a.action   = b.action
      AND a.client_id IS NOT DISTINCT FROM b.client_id
      AND a.device_id IS NOT DISTINCT FROM b.device_id;

    -- NULLS NOT DISTINCT so rows with no client_id / device_id still conflict.
    ALTER TABLE dns_queries DROP CONSTRAINT IF EXISTS uq_dns_queries_entry;
    ALTER TABLE dns_queries ADD CONSTRAINT uq_dns_queries_entry
      UNIQUE NULLS NOT DISTINCT (tenant_id, timestamp, domain, client_id, device_id, action);

    -- ── 2. parent_review_queue: one item per title per family ─
    DELETE FROM parent_review_queue a
    USING parent_review_queue b
    WHERE a.ctid < b.ctid
      AND a.tenant_id   = b.tenant_id
      AND a.review_type = b.review_type
      AND a.title       = b.title;

    ALTER TABLE parent_review_queue DROP CONSTRAINT IF EXISTS uq_parent_review_queue_entry;
    ALTER TABLE parent_review_queue ADD CONSTRAINT uq_parent_review_queue_entry
      UNIQUE (tenant_id, review_type, title);

    INSERT INTO schema_migrations (version, description)
      VALUES ('005', 'Unique keys for DNS query logs and review queue');

  END IF;
END $$;
