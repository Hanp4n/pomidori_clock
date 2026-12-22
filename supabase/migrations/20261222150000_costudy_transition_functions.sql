-- Fix: membership transitions must not depend on the caller still being able
-- to READ the row afterwards.
--
-- An UPDATE requires SELECT access to the NEW row as well as the old one
-- (PostgreSQL docs, "Policies Applied by Command Type": for UPDATE the SELECT
-- policy filters the existing row AND checks the new row). Every "leaving"
-- transition makes the caller invisible in the new row:
--   * leave   -> caller is no longer a participant
--   * decline -> caller is no longer invited
-- so the direct UPDATE was rejected with
--   new row violates row-level security policy for table "CoStudySession"
-- even though the UPDATE policies themselves allowed it. Accepting worked
-- only because the new row still lists the caller as a participant.
--
-- Transitions now go through SECURITY DEFINER functions that validate
-- membership explicitly (the WHERE clause is the security boundary: the
-- functions run as the owner, so RLS does not apply inside them).
-- The accept/decline/leave UPDATE policies are dropped. "participants control"
-- stays for shared-clock updates: those keep the caller a participant, so the
-- SELECT new-row check still passes.
--
-- Apply by pasting into the SQL Editor. Idempotent.

drop policy if exists "invited can accept" on pomidori_clock."CoStudySession";
drop policy if exists "participant can leave" on pomidori_clock."CoStudySession";
drop policy if exists "invited can decline" on pomidori_clock."CoStudySession";

create or replace function pomidori_clock.accept_co_study(p_session_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update pomidori_clock."CoStudySession"
  set participant_ids = case
        when auth.uid() = any(participant_ids) then participant_ids
        else participant_ids || auth.uid()
      end,
      invited_ids = array_remove(invited_ids, auth.uid()),
      updated_at = now()
  where id = p_session_id
    and auth.uid() = any(invited_ids)
    and cardinality(participant_ids) > 0;
$$;

create or replace function pomidori_clock.decline_co_study(p_session_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update pomidori_clock."CoStudySession"
  set invited_ids = array_remove(invited_ids, auth.uid()),
      updated_at = now()
  where id = p_session_id
    and auth.uid() = any(invited_ids);
$$;

create or replace function pomidori_clock.leave_co_study(p_session_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update pomidori_clock."CoStudySession"
  set participant_ids = array_remove(participant_ids, auth.uid()),
      updated_at = now()
  where id = p_session_id
    and auth.uid() = any(participant_ids);
$$;

-- Functions are executable by PUBLIC by default; only signed-in users need them.
revoke execute on function pomidori_clock.accept_co_study(uuid) from public, anon;
revoke execute on function pomidori_clock.decline_co_study(uuid) from public, anon;
revoke execute on function pomidori_clock.leave_co_study(uuid) from public, anon;
grant execute on function pomidori_clock.accept_co_study(uuid) to authenticated;
grant execute on function pomidori_clock.decline_co_study(uuid) to authenticated;
grant execute on function pomidori_clock.leave_co_study(uuid) to authenticated;
