import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '@/db/supabase'
import { useAuth } from '@/context/auth/AuthHook'
import { useIsOnline } from '@/context/connectivity/ConnectivityHook'
import { toast } from '@/hooks/use-toast'
import { sendNativeNotification } from '@/lib/notifications'
import { SocialContext, type FriendView, type SocialRequestView } from './SocialContext'
import {
  acceptFriendRequest,
  deleteAllRequests,
  deleteFriend,
  deleteRequest,
  fetchSocial,
  findUserByUsername,
  lookupUsername,
  sendFriendRequest as insertFriendRequest,
} from './social-api'

const notify = (title: string, description: string) => {
  toast({ title, description })
  if (!document.hasFocus()) sendNativeNotification(`${title} — ${description}`)
}

export function SocialProvider({ children }: { children: React.ReactNode }) {
  const { user, status } = useAuth()
  const isOnline = useIsOnline()
  const me = user?.id ?? null
  const enabled = !!me && isOnline && status === 'authenticated'

  const [friends, setFriends] = useState<FriendView[]>([])
  const [requests, setRequests] = useState<SocialRequestView[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const friendsRef = useRef<FriendView[]>([])
  const requestsRef = useRef<SocialRequestView[]>([])
  // Set right before our own unfriend so the DELETE echo doesn't notify us.
  const lastRemovedRef = useRef<{ friendId: string; at: number } | null>(null)
  useEffect(() => { friendsRef.current = friends }, [friends])
  useEffect(() => { requestsRef.current = requests }, [requests])

  const refresh = useCallback(async () => {
    if (!enabled || !me) return
    try {
      const data = await fetchSocial(me)
      setFriends(data.friends)
      setRequests(data.requests)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setReady(true)
    }
  }, [enabled, me])

  useEffect(() => {
    if (!enabled || !me) return
    const load = async () => { await refresh() }
    void load()

    let channel = supabase.channel('social-changes')
    channel = channel
      .on('postgres_changes', { event: '*', schema: 'pomidori_clock', table: 'Request', filter: `receiver_id=eq.${me}` }, payload => {
        if (payload.eventType === 'INSERT') {
          const row = payload.new as { sender_id: string; type: 'friend' | 'co_study' }
          void lookupUsername(row.sender_id)
            .catch(() => 'Someone')
            .then(name => notify(
              row.type === 'friend' ? 'New friend request' : 'Co-study invite',
              row.type === 'friend' ? `${name} wants to be your friend.` : `${name} invited you to a co-study session.`,
            ))
        }
        void refresh()
      })
      .on('postgres_changes', { event: '*', schema: 'pomidori_clock', table: 'Friend', filter: `user_id=eq.${me}` }, payload => {
        if (payload.eventType === 'DELETE') {
          const removedId = (payload.old as { friend_id?: string }).friend_id
          const recent = lastRemovedRef.current
          const wasMine = !!recent && removedId === recent.friendId && Date.now() - recent.at < 10_000
          if (removedId && !wasMine) {
            const name = friendsRef.current.find(friend => friend.id === removedId)?.username ?? 'Someone'
            notify('Friend removed', `${name} removed you from their friends.`)
          }
        }
        void refresh()
      })
      .on('postgres_changes', { event: '*', schema: 'pomidori_clock', table: 'TimerState' }, payload => {
        const row = (payload.eventType === 'DELETE' ? payload.old : payload.new) as { user_id?: string }
        if (row.user_id && friendsRef.current.some(friend => friend.id === row.user_id)) void refresh()
      })
      .subscribe()

    return () => { void supabase.removeChannel(channel) }
  }, [enabled, me, refresh])

  const sendFriendRequest = useCallback(async (username: string) => {
    if (!me) throw new Error('Sign in first.')
    const target = await findUserByUsername(username)
    if (!target) throw new Error(`No account named "${username.trim()}".`)
    if (target.id === me) throw new Error('That is your own nickname.')
    if (friendsRef.current.some(friend => friend.id === target.id)) throw new Error(`You are already friends with ${target.username}.`)
    await insertFriendRequest(me, target.id)
    void refresh()
  }, [me, refresh])

  const acceptRequest = useCallback(async (id: string) => {
    if (!me) return
    const request = requestsRef.current.find(item => item.id === id)
    if (!request) return
    await acceptFriendRequest(me, id, request.senderId)
    void refresh()
  }, [me, refresh])

  const declineRequest = useCallback(async (id: string) => {
    await deleteRequest(id)
    void refresh()
  }, [refresh])

  const declineAllRequests = useCallback(async () => {
    if (!me) return
    await deleteAllRequests(me)
    void refresh()
  }, [me, refresh])

  const removeFriend = useCallback(async (friendId: string) => {
    if (!me) return
    lastRemovedRef.current = { friendId, at: Date.now() }
    await deleteFriend(me, friendId)
    void refresh()
  }, [me, refresh])

  return (
    <SocialContext.Provider value={{
      friends: enabled ? friends : [],
      requests: enabled ? requests : [],
      ready: enabled && ready,
      error,
      refresh,
      sendFriendRequest,
      acceptRequest,
      declineRequest,
      declineAllRequests,
      removeFriend,
    }}>
      {children}
    </SocialContext.Provider>
  )
}
