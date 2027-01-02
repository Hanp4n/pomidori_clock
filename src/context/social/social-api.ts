import { supabase } from '@/db/supabase'
import type { RemoteRequest } from '@/db/schema.postgres'
import type { CoStudyClockPatch, CoStudySessionView, CoStudyTimes, FriendView, SocialRequestView } from './SocialContext'
import { coStudySettingsPatch, type FriendTimer } from './social-status'

const db = () => supabase.schema('pomidori_clock')

type DirectoryRow = { id: string; username: string }

async function usernamesById(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const { data, error } = await db().from('UserDirectory').select('id, username').in('id', ids)
  if (error) throw new Error(`Could not load users: ${error.message}`)
  return new Map(((data ?? []) as DirectoryRow[]).map(row => [row.id, row.username]))
}

/** Friends with live timer status, pending incoming requests, and my co-study rooms. */
export async function fetchSocial(me: string): Promise<{
  friends: FriendView[]
  requests: SocialRequestView[]
  sessions: CoStudySessionView[]
}> {
  const [
    { data: edges, error: edgesError },
    { data: requestRows, error: requestsError },
    { data: sessionRows, error: sessionsError },
  ] = await Promise.all([
    db().from('Friend').select('friend_id').eq('user_id', me),
    db().from('Request').select('id, sender_id, type, created_at').eq('receiver_id', me).order('created_at', { ascending: false }),
    // RLS already limits this to rooms I created, joined or was invited to.
    db().from('CoStudySession').select('*'),
  ])
  if (edgesError) throw new Error(`Could not load friends: ${edgesError.message}`)
  if (requestsError) throw new Error(`Could not load requests: ${requestsError.message}`)
  if (sessionsError) throw new Error(`Could not load co-study sessions: ${sessionsError.message}`)

  const friendIds: string[] = ((edges ?? []) as { friend_id: string }[]).map(edge => edge.friend_id)
  const requests = (requestRows ?? []) as Pick<RemoteRequest, 'id' | 'sender_id' | 'type' | 'created_at'>[]
  const sessions = (sessionRows ?? []) as CoStudySessionView[]
  const names = await usernamesById([
    ...new Set([
      ...friendIds,
      ...requests.map(request => request.sender_id),
      ...sessions.map(session => session.created_by),
      ...sessions.flatMap(session => session.participant_ids),
    ]),
  ])

  const timers = new Map<string, FriendTimer>()
  const taskTitles = new Map<string, string>()
  if (friendIds.length > 0) {
    const [{ data: states, error: statesError }, { data: tasks, error: tasksError }] = await Promise.all([
      db().from('TimerState').select('user_id, mode, remaining, running, saved_at').in('user_id', friendIds),
      db().from('FriendActiveTask').select('user_id, title').in('user_id', friendIds),
    ])
    if (statesError) throw new Error(`Could not load friend status: ${statesError.message}`)
    if (tasksError) throw new Error(`Could not load friend tasks: ${tasksError.message}`)

    for (const state of (states ?? []) as { user_id: string; mode: FriendTimer['mode']; remaining: number; running: boolean; saved_at: string }[]) {
      timers.set(state.user_id, {
        mode: state.mode,
        remaining: state.remaining,
        running: state.running,
        savedAt: new Date(state.saved_at).getTime(),
      })
    }
    for (const task of (tasks ?? []) as { user_id: string; title: string }[]) {
      taskTitles.set(task.user_id, task.title)
    }
  }

  return {
    friends: friendIds.map(id => ({
      id,
      username: names.get(id) ?? 'Unknown',
      timer: timers.get(id) ?? null,
      taskTitle: taskTitles.get(id) ?? null,
    })),
    requests: requests.map(request => ({
      id: request.id,
      senderId: request.sender_id,
      senderName: names.get(request.sender_id) ?? 'Unknown',
      type: request.type,
      createdAt: request.created_at,
    })),
    sessions: sessions.map(session => ({
      ...session,
      creatorName: names.get(session.created_by) ?? 'Unknown',
      participantNames: session.participant_ids.map(id => names.get(id) ?? 'Unknown'),
    })),
  }
}

export async function findUserByUsername(username: string): Promise<DirectoryRow | null> {
  const { data, error } = await db().from('UserDirectory').select('id, username').eq('username', username.trim()).maybeSingle()
  if (error) throw new Error(`Lookup failed: ${error.message}`)
  return data as DirectoryRow | null
}

export async function lookupUsername(id: string): Promise<string> {
  const { data } = await db().from('UserDirectory').select('username').eq('id', id).maybeSingle()
  return (data as { username?: string } | null)?.username ?? 'Someone'
}

export async function sendFriendRequest(me: string, receiverId: string): Promise<void> {
  // Request.id has no database default; created_at defaults to now().
  const { error } = await db().from('Request').insert({
    id: crypto.randomUUID(),
    sender_id: me,
    receiver_id: receiverId,
    type: 'friend',
  })
  if (error) {
    if (error.code === '23505') throw new Error('You already have a pending request with this person.')
    throw new Error(error.message)
  }
}

export async function acceptFriendRequest(me: string, requestId: string, senderId: string): Promise<void> {
  // Both directions, idempotent, then drop the request. If this is retried the
  // friendship insert is a no-op and deleting the request succeeds anyway.
  const { error } = await db().from('Friend').upsert(
    [
      { user_id: me, friend_id: senderId },
      { user_id: senderId, friend_id: me },
    ],
    { onConflict: 'user_id,friend_id', ignoreDuplicates: true },
  )
  if (error) throw new Error(error.message)
  await deleteRequest(requestId)
}

export async function deleteRequest(requestId: string): Promise<void> {
  const { error } = await db().from('Request').delete().eq('id', requestId)
  if (error) throw new Error(error.message)
}

export async function deleteAllRequests(receiverId: string): Promise<void> {
  const { error } = await db().from('Request').delete().eq('receiver_id', receiverId)
  if (error) throw new Error(error.message)
}

export async function deleteFriend(me: string, friendId: string): Promise<void> {
  // One statement removes both stored directions. Friend's RLS lets each side
  // delete rows where they appear in either column.
  const { error } = await db()
    .from('Friend')
    .delete()
    .or(`and(user_id.eq.${me},friend_id.eq.${friendId}),and(user_id.eq.${friendId},friend_id.eq.${me})`)
  if (error) throw new Error(error.message)
}

// ---------------------------------------------------------------------------
// Co-study sessions
// ---------------------------------------------------------------------------

export async function createCoStudySession(me: string, invitedIds: string[], times: CoStudyTimes): Promise<void> {
  const now = new Date().toISOString()
  const { error } = await db().from('CoStudySession').insert({
    id: crypto.randomUUID(),
    created_by: me,
    ...times,
    invited_ids: invitedIds,
    participant_ids: [me],
    // The room is live the moment the requests go out; late joiners catch up
    // from saved_at with wall-clock math.
    mode: 'focus_time',
    running: true,
    remaining: times.focus_time,
    saved_at: now,
    created_at: now,
    updated_at: now,
  })
  if (error) throw new Error(error.message)
}

// Membership transitions run server-side: a direct UPDATE would make the
// caller invisible in the new row and fail the SELECT policy's new-row check.
export async function acceptCoStudyInvite(sessionId: string): Promise<void> {
  const { error } = await db().rpc('accept_co_study', { p_session_id: sessionId })
  if (error) throw new Error(error.message)
}

export async function declineCoStudyInvite(sessionId: string): Promise<void> {
  const { error } = await db().rpc('decline_co_study', { p_session_id: sessionId })
  if (error) throw new Error(error.message)
}

export async function leaveCoStudySession(sessionId: string): Promise<void> {
  const { error } = await db().rpc('leave_co_study', { p_session_id: sessionId })
  if (error) throw new Error(error.message)
}

export async function rejoinCoStudySession(sessionId: string): Promise<void> {
  const { error } = await db().rpc('rejoin_co_study', { p_session_id: sessionId })
  if (error) throw new Error(error.message)
}

/** Shared-clock write: any participant may update it (RLS "participants control"). */
export async function updateCoStudyClock(sessionId: string, patch: CoStudyClockPatch): Promise<void> {
  const now = new Date().toISOString()
  const { error } = await db()
    .from('CoStudySession')
    .update({ ...patch, saved_at: now, updated_at: now })
    .eq('id', sessionId)
  if (error) throw new Error(error.message)
}

/** Room duration edit; clock fields only change when the current phase's duration does. */
export async function updateCoStudySettings(sessionId: string, session: CoStudySessionView, times: CoStudyTimes): Promise<void> {
  const { error } = await db()
    .from('CoStudySession')
    .update(coStudySettingsPatch(session, times, new Date().toISOString()))
    .eq('id', sessionId)
  if (error) throw new Error(error.message)
}
