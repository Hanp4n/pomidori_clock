-- migration 11: remember whether a focus session reached zero on its own.
-- Skips, task switches and mode changes keep completed = 0; only the
-- timer-expiry path writes 1.
ALTER TABLE "PomodoroSession" ADD COLUMN "completed" INTEGER NOT NULL DEFAULT 0 CHECK ("completed" IN (0, 1));

CREATE INDEX IF NOT EXISTS "idx_pomodorosession_user_ended" ON "PomodoroSession" ("user_id", "ended_at");
