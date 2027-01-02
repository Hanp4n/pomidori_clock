-- migration 12: named pomodoro presets stored on the synced config row.
ALTER TABLE "PomodoroConfig" ADD COLUMN "presets" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "PomodoroConfig" ADD COLUMN "active_preset_id" TEXT;
