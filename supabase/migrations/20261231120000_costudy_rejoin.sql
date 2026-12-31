-- Let people rejoin a co-study room after they leave it while it is still live.
--
-- A member who leaves is remembered in former_participant_ids so the room stays
-- readable (history list) and rejoin_co_study can put them back while someone
-- is still inside. Empty rooms stay frozen: nobody can rejoin a dead room.
--
-- Apply by pasting into the SQL Editor. Idempotent.

alter table pomidori_clock."CoStudySession"
  add column if not exists former_participant_ids uuid[] not null default '{}';

create index if not exists "CoStudySession_former_participant_ids_idx"
  on pomidori_clock."CoStudySession" using gin (former_participant_ids);

-- Read: anyone in the room, invited, creator, or a former participant.
drop policy if exists "read" on pomidori_clock."CoStudySession";
create policy "read" on pomidori_clock."CoStudySession"
  for select to authenticated
  using (
    auth.uid() = any(participant_ids)
    or auth.uid() = any(invited_ids)
    or auth.uid() = created_by
    or auth.uid() = any(former_participant_ids)
  );

create or replace function pomidori_clock.leave_co_study(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows integer;
begin
  if auth.uid() is null then
    raise exception 'No signed-in user on this request.';
  end if;

  update pomidori_clock."CoStudySession"
  set participant_ids = array_remove(participant_ids, auth.uid()),
      former_participant_ids = case
        when auth.uid() = any(former_participant_ids) then former_participant_ids
        else former_participant_ids || auth.uid()
      end,
      updated_at = now()
  where id = p_session_id
    and auth.uid() = any(participant_ids);

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'Could not leave session %: user % is not a participant.', p_session_id, auth.uid();
  end if;
end;
$$;

create or replace function pomidori_clock.rejoin_co_study(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows integer;
begin
  if auth.uid() is null then
    raise exception 'No signed-in user on this request.';
  end if;

  update pomidori_clock."CoStudySession"
  set participant_ids = case
        when auth.uid() = any(participant_ids) then participant_ids
        else participant_ids || auth.uid()
      end,
      former_participant_ids = array_remove(former_participant_ids, auth.uid()),
      updated_at = now()
  where id = p_session_id
    and auth.uid() = any(former_participant_ids)
    and cardinality(participant_ids) > 0;

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'Could not rejoin session %: user % was not a former participant, or the session has ended.', p_session_id, auth.uid();
  end if;
end;
$$;

revoke execute on function pomidori_clock.rejoin_co_study(uuid) from public, anon;
grant execute on function pomidori_clock.rejoin_co_study(uuid) to authenticated;
grant execute on function pomidori_clock.leave_co_study(uuid) to authenticated;
