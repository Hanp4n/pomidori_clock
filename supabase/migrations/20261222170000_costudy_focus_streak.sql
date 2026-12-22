-- Shared focus streak for co-study rooms.
--
-- Everyone in a room runs the same clock, so the "is the next break long?"
-- decision must be derivable from the row alone: each participant counts the
-- streak identically instead of relying on their own local history.
--
-- Apply by pasting into the SQL Editor. Idempotent.

alter table pomidori_clock."CoStudySession"
  add column if not exists focus_streak integer not null default 0;
