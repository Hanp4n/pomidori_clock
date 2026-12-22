import { supabase } from '@/db/supabase'
import type { RemoteRequest } from '@/db/schema.postgres'
import type { FriendView, SocialRequestView } from './SocialContext'
import type { FriendTimer } from './social-status'

const db = () => supabase.schema('pomidori_clock')

type DirectoryRow = { id: string; username: string }

async function usernamesById(ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const { data, error } = await db().from('UserDirectory').select('id, username').in('id', ids)
  if (error) throw new Error(`Could not load users: ${error.message}`)
  return new Map(((data ?? []) as DirectoryRow[]).map(row => [row.id, row.username]))
}

/** Friends with their live timer status, plus pending incoming requests. */
export async function fetchSocial(me: string): Promise<{ friends: FriendView[]; requests: SocialRequestView[] }> {
  const [{ data: edges, error: edgesError }, { data: requestRows, error: requestsError }] = await Promise.all([
    db().from('Friend').select('friend_id').eq('user_id', me),
    db().from('Request').select('id, sender_id, type, created_at').eq('receiver_id', me).order('created_at', { ascending: false }),
  ])
  if (edgesError) throw new Error(`Could not load friends: ${edgesError.message}`)
  if (requestsError) throw new Error(`Could not load requests: ${requestsError.message}`)

  const friendIds: string[] = ((edges ?? []) as { friend_id: string }[]).map(edge => edge.friend_id)
  const requests = (requestRows ?? []) as Pick<RemoteRequest, 'id' | 'sender_id' | 'type' | 'created_at'>[]
  const names = await usernamesById([...new Set([...friendIds, ...requests.map(request => request.sender_id)])])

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
