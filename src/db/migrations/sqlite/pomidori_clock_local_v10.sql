-- migration 10: give TaskCategory the same sync shape as every other table,
-- and add a per-table pull cursor.
--
-- TaskCategory was the only syncable table without user_id / updated_at,
-- which forced table-specific branches in the sync loop and made tombstones
-- unorderable against remote rows. Both columns are nullable because SQLite
-- cannot add NOT NULL columns to a populated table; every writer sets them.

ALTER TABLE "TaskCategory" ADD COLUMN "user_id" TEXT;
ALTER TABLE "TaskCategory" ADD COLUMN "updated_at" TEXT;

UPDATE "TaskCategory"
SET "user_id" = (SELECT "user_id" FROM "Task" WHERE "Task"."id" = "TaskCategory"."task_id")
WHERE "user_id" IS NULL;

UPDATE "TaskCategory" SET "updated_at" = "created_at" WHERE "updated_at" IS NULL;

CREATE INDEX IF NOT EXISTS "idx_taskcategory_user_unsynced" ON "TaskCategory" ("user_id", "is_synced");

-- Pull cursor: the newest remote updated_at already applied locally, per table.
-- Lets pull ask "what changed since" instead of re-downloading every row forever.
CREATE TABLE IF NOT EXISTS "SyncCursor" (
  "table_name" TEXT PRIMARY KEY,
  "last_pulled_at" TEXT NOT NULL
);
