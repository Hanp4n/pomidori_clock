-- Co-study rooms: one shared clock per session, membership stored as arrays.
-- Remote-only like Friend/Request: a shared room has no single owner, so it is
-- deliberately outside the SQLite sync pipeline.
--
-- Liveness is DERIVED (participant_ids <> '{}'), not stored: the last person
-- out cannot be allowed to write a status column, because their own WITH CHECK
-- would reject the row they are writing. Once the array is empty nobody can
-- write at all and the row is frozen.
--
-- Apply by pasting into the SQL Editor. Idempotent except for the policies,
-- which are dropped first.

create table if not exists pomidori_clock."CoStudySession" (
  id               uuid primary key,
  created_by       uuid not null references pomidori_clock."User"(id) on delete cascade,
  focus_time       integer not null,
  short_break_time integer not null,
  long_break_time  integer not null,
  long_break_count integer not null default 4,
  invited_ids      uuid[] not null default '{}',  -- invited, not yet joined
  participant_ids  uuid[] not null default '{}',  -- in the room (creator starts here)
  mode             pomidori_clock.timer_mode not null default 'focus_time',
  running          boolean not null default false,
  remaining        integer not null default 0,
  saved_at         timestamptz not null default now(),  -- wall-clock anchor
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create index if not exists "CoStudySession_invited_ids_idx" on pomidori_clock."CoStudySession" using gin (invited_ids);
create index if not exists "CoStudySession_participant_ids_idx" on pomidori_clock."CoStudySession" using gin (participant_ids);

alter table pomidori_clock."CoStudySession" enable row level security;

-- ------------------------------------------------------------
-- Policies. Every transition is ONE statement; the checks only
-- constrain where the caller ends up, which is what keeps them
-- composable without SECURITY DEFINER functions.
-- ------------------------------------------------------------

-- Read: anyone in the room, invited, or the creator.
drop policy if exists "read" on pomidori_clock."CoStudySession";
create policy "read" on pomidori_clock."CoStudySession"
  for select to authenticated
  using (auth.uid() = any(participant_ids) or auth.uid() = any(invited_ids) or auth.uid() = created_by);

drop policy if exists "creator inserts" on pomidori_clock."CoStudySession";
create policy "creator inserts" on pomidori_clock."CoStudySession"
  for insert to authenticated
  with check (auth.uid() = created_by);

-- P1: any participant drives the shared clock. The creator starts as a
-- participant, so after leaving they lose control too.
drop policy if exists "participants control" on pomidori_clock."CoStudySession";
create policy "participants control" on pomidori_clock."CoStudySession"
  for update to authenticated
  using (auth.uid() = any(participant_ids))
  with check (auth.uid() = any(participant_ids));

-- P2: accept an invite -- must END UP a participant.
drop policy if exists "invited can accept" on pomidori_clock."CoStudySession";
create policy "invited can accept" on pomidori_clock."CoStudySession"
  for update to authenticated
  using (auth.uid() = any(invited_ids))
  with check (auth.uid() = any(participant_ids));

-- P3: leave -- must END UP not a participant.
drop policy if exists "participant can leave" on pomidori_clock."CoStudySession";
create policy "participant can leave" on pomidori_clock."CoStudySession"
  for update to authenticated
  using (auth.uid() = any(participant_ids))
  with check (auth.uid() <> all(participant_ids));

-- P4: decline an invite -- must END UP not invited.
drop policy if exists "invited can decline" on pomidori_clock."CoStudySession";
create policy "invited can decline" on pomidori_clock."CoStudySession"
  for update to authenticated
  using (auth.uid() = any(invited_ids))
  with check (auth.uid() <> all(invited_ids));

-- ------------------------------------------------------------
-- Realtime: invite, join, leave and every clock tick must reach the
-- other participants. Guarded because add table errors on re-run.
-- ------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'pomidori_clock'
      and tablename = 'CoStudySession'
  ) then
    alter publication supabase_realtime add table pomidori_clock."CoStudySession";
  end if;
end $$;
