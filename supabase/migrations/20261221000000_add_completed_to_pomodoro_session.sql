-- Add the completion bit used by the Metrics screen. Existing rows become
-- false: their completion status was never recorded, so they only count as
-- focus time. Apply this before releasing clients that write the column.
alter table if exists "pomidori_clock"."PomodoroSession"
  add column if not exists "completed" boolean not null default false;
