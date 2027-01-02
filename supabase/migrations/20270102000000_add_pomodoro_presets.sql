-- Presets live on each user's singleton config row so they travel through the
-- existing PomodoroConfig sync without a new table, policies or realtime slot.
-- Apply this before releasing clients that read or write these columns.
alter table if exists "pomidori_clock"."PomodoroConfig"
  add column if not exists "presets" text not null default '[]',
  add column if not exists "active_preset_id" text;
