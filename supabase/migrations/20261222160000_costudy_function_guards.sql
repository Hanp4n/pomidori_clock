-- Turn silent no-ops into explicit errors.
--
-- A SQL function that updates zero rows still returns successfully, so a
-- Leave click that matched nothing looked like "nothing happened" with no
-- message. Each transition now raises when there is no signed-in user or when
-- the membership predicate matched no row.
--
-- The WHERE clauses are unchanged: they remain the security boundary of these
-- SECURITY DEFINER functions (the caller only ever writes their own membership).
--
-- Apply by pasting into the SQL Editor. `create or replace` keeps the existing
-- signatures, owners and grants.

create or replace function pomidori_clock.accept_co_study(p_session_id uuid)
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
      invited_ids = array_remove(invited_ids, auth.uid()),
      updated_at = now()
  where id = p_session_id
    and auth.uid() = any(invited_ids)
    and cardinality(participant_ids) > 0;

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'Could not join session %: user % is not invited, or the session has ended.', p_session_id, auth.uid();
  end if;
end;
$$;

create or replace function pomidori_clock.decline_co_study(p_session_id uuid)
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
  set invited_ids = array_remove(invited_ids, auth.uid()),
      updated_at = now()
  where id = p_session_id
    and auth.uid() = any(invited_ids);

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'Could not decline session %: user % is not invited.', p_session_id, auth.uid();
  end if;
end;
$$;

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
      updated_at = now()
  where id = p_session_id
    and auth.uid() = any(participant_ids);

  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'Could not leave session %: user % is not a participant.', p_session_id, auth.uid();
  end if;
end;
$$;
