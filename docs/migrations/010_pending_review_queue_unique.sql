-- Migration 010: Review queue unique key applies to pending items only
--
-- Migration 005 added UNIQUE (tenant_id, review_type, title) across all statuses.
-- That blocked a suggestion from being created again after a parent approved,
-- rejected or ignored the old one. Replace it with a partial unique index on
-- pending rows only. Resolved items stay in history; a new pending item with the
-- same title is allowed.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = '010') THEN

    ALTER TABLE parent_review_queue DROP CONSTRAINT IF EXISTS uq_parent_review_queue_entry;
    DROP INDEX IF EXISTS uq_parent_review_queue_entry;

    -- Keep one pending row per (tenant, type, title) before adding the new key.
    DELETE FROM parent_review_queue a
    USING parent_review_queue b
    WHERE a.status = 'pending'
      AND b.status = 'pending'
      AND a.tenant_id = b.tenant_id
      AND a.review_type = b.review_type
      AND a.title = b.title
      AND a.ctid < b.ctid;

    CREATE UNIQUE INDEX IF NOT EXISTS uq_parent_review_queue_pending
      ON parent_review_queue (tenant_id, review_type, title)
      WHERE status = 'pending';

    INSERT INTO schema_migrations (version, description)
      VALUES ('010', 'Review queue unique key applies to pending items only');

  END IF;
END $$;
