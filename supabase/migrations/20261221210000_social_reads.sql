-- Phase 0 — social reads + realtime publication.
-- Blocks the entire Friends feature: without these, the friends list renders
-- empty (TimerState/User/Task RLS all restrict to auth.uid()) and no social
-- event ever arrives live (Friend and Request are absent from the
-- supabase_realtime publication).
--
-- Apply by pasting into the SQL Editor. Every statement is idempotent, so
-- re-pasting is safe and a future `supabase db push` won't break on it.

-- ------------------------------------------------------------
-- 1. Friend status — let friends READ each other's TimerState.
--    The existing "own" policy is FOR ALL, so INSERT/UPDATE/DELETE still
--    require auth.uid() = user_id: writes stay private.
--    The subquery runs under Friend's own RLS, so a user only ever sees their
--    own edges — exactly enough to answer "are we friends?". No policy
--    recursion either: Friend's policy references only auth.uid().
-- ------------------------------------------------------------
drop policy if exists "friends can read" on pomidori_clock."TimerState";

create policy "friends can read" on pomidori_clock."TimerState"
  for select to authenticated
  using (exists (
    select 1 from pomidori_clock."Friend" f
    where (f.user_id = auth.uid() and f.friend_id = "TimerState".user_id)
       or (f.friend_id = auth.uid() and f.user_id = "TimerState".user_id)
  ));

-- ------------------------------------------------------------
-- 2. UserDirectory — nickname lookup (Add friend) + friend display names.
--
--    A view rather than a relaxed RLS policy on "User", because RLS gates
--    whole ROWS and cannot exclude columns: `using (true)` would let any
--    signed-in account harvest every email address. Column-level grants don't
--    work either — AuthProvider's fetchSignedUser() explicitly selects email,
--    so revoking that column breaks login.
--
--    The view runs with the owner's rights (force_rls is off), which is what
--    lets it return OTHER users' rows at all, while exposing only three
--    harmless columns. email is simply not in the list, so it can never be
--    selected. Granted to `authenticated` only — anonymous gets nothing.
--
--    NOTE: the Supabase linter flags this as security_definer_view. That is
--    intentional and must not be "fixed" by setting security_invoker = true:
--    the view would then collapse to the caller's own row (User RLS is
--    auth.uid() = id) and the nickname lookup would stop working. The exposure
--    is bounded by the column list above, not by RLS.
-- ------------------------------------------------------------
create or replace view pomidori_clock."UserDirectory" as
  select id, username, created_at
  from pomidori_clock."User";

-- Default privileges in this schema grant NEW objects to anon as well; the
-- views run as their owner, so anon must lose access or it could read every
-- username without signing in.
revoke all on pomidori_clock."UserDirectory" from anon;
grant select on pomidori_clock."UserDirectory" to authenticated;

-- ------------------------------------------------------------
-- 3. FriendActiveTask — the task-name line under a friend's status pill.
--
--    Exposes ONLY the title of a friend's CURRENTLY ACTIVE task (the one
--    referenced by their TimerState). Task descriptions and the rest of their
--    task list stay unreachable. Same owner-rights reasoning as above.
-- ------------------------------------------------------------
create or replace view pomidori_clock."FriendActiveTask" as
  select t.id, ts.user_id, t.title
  from pomidori_clock."TimerState" ts
  join pomidori_clock."Task" t on t.id = ts.task_id
  where exists (
    select 1 from pomidori_clock."Friend" f
    where (f.user_id = auth.uid() and f.friend_id = ts.user_id)
       or (f.friend_id = auth.uid() and f.user_id = ts.user_id)
  );

revoke all on pomidori_clock."FriendActiveTask" from anon;
grant select on pomidori_clock."FriendActiveTask" to authenticated;

-- ------------------------------------------------------------
-- 4. Realtime publication — without this, friend requests, unfriend events
--    and co-study invites produce NO live events at all and silently degrade
--    to the 5-minute pull.
--    Guarded because `alter publication ... add table` errors when the table
--    is already a member, which would abort a re-run.
-- ------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'pomidori_clock'
      and tablename = 'Friend'
  ) then
    alter publication supabase_realtime add table pomidori_clock."Friend";
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'pomidori_clock'
      and tablename = 'Request'
  ) then
    alter publication supabase_realtime add table pomidori_clock."Request";
  end if;
end $$;
