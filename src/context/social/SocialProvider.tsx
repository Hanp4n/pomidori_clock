import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '@/db/supabase'
import { useAuth } from '@/context/auth/AuthHook'
import { useIsOnline } from '@/context/connectivity/ConnectivityHook'
import { toast } from '@/hooks/use-toast'
import { sendNativeNotification } from '@/lib/notifications'
import { SocialContext, type CoStudyClockPatch, type CoStudySessionView, type CoStudyTimes, type FriendView, type SocialRequestView } from './SocialContext'
import { leftCoStudySessions } from './social-status'
import {
  acceptCoStudyInvite,
  acceptFriendRequest,
  createCoStudySession,
  declineCoStudyInvite,
  deleteAllRequests,
  deleteFriend,
  deleteRequest,
  fetchSocial,
  findUserByUsername,
  leaveCoStudySession,
  lookupUsername,
  rejoinCoStudySession,
  sendFriendRequest as insertFriendRequest,
  updateCoStudyClock as updateCoStudyClockApi,
  updateCoStudySettings as updateCoStudySettingsApi,
} from './social-api'

const notify = (title: string, description: string) => {
  toast({ title, description })
  if (!document.hasFocus()) sendNativeNotification(`${title} — ${description}`)
}

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err))

const EMPTY_IDS = new Set<string>()

export function SocialProvider({ children }: { children: React.ReactNode }) {
  const { user, status } = useAuth()
  const isOnline = useIsOnline()
  const me = user?.id ?? null
  const enabled = !!me && isOnline && status === 'authenticated'

  const [friends, setFriends] = useState<FriendView[]>([])
  const [friendRequests, setFriendRequests] = useState<SocialRequestView[]>([])
  const [sessions, setSessions] = useState<CoStudySessionView[]>([])
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set())
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const friendsRef = useRef<FriendView[]>([])
  // Set right before our own unfriend so the DELETE echo doesn't notify us.
  const lastRemovedRef = useRef<{ friendId: string; at: number } | null>(null)
  useEffect(() => { friendsRef.current = friends }, [friends])

  // Friend requests and co-study invites share one list in the UI.
  const requests = useMemo<SocialRequestView[]>(() => {
    const invites = sessions
      .filter(session => me && session.invited_ids.includes(me) && session.participant_ids.length > 0)
      .map(session => ({
        id: session.id,
        senderId: session.created_by,
        senderName: session.creatorName,
        type: 'co_study' as const,
        createdAt: session.created_at,
      }))
    return [...friendRequests, ...invites].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [friendRequests, sessions, me])

  const coStudySession = useMemo(
    () => (me ? sessions.find(session => session.participant_ids.includes(me)) ?? null : null),
    [sessions, me],
  )

  const leftSessions = useMemo(
    () => leftCoStudySessions(sessions, enabled ? me : null),
    [sessions, enabled, me],
  )

  const refresh = useCallback(async () => {
    if (!enabled || !me) return
    try {
      const data = await fetchSocial(me)
      setFriends(data.friends)
      setFriendRequests(data.requests)
      setSessions(data.sessions)
      setError(null)
    } catch (err) {
      setError(errorMessage(err))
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
      .on('postgres_changes', { event: '*', schema: 'pomidori_clock', table: 'CoStudySession' }, payload => {
        // RLS already limits delivered rows to rooms I can see. Toasts only on
        // creation: invites are only sent when the room is created.
        if (payload.eventType === 'INSERT') {
          const row = payload.new as CoStudySessionView
          if (me && row.created_by !== me && row.invited_ids.includes(me)) {
            void lookupUsername(row.created_by)
              .catch(() => 'Someone')
              .then(name => notify('Co-study invite', `${name} invited you to a co-study session.`))
          }
        }
        void refresh()
      })
      .subscribe()

    return () => { void supabase.removeChannel(channel) }
  }, [enabled, me, refresh])

  // Presence: "online" means the app is connected right now, on any device.
  // The user id is the presence key, so several devices collapse into one
  // entry and a user is online while at least one of them is connected.
  useEffect(() => {
    if (!enabled || !me) return
    const channel = supabase.channel('online-users', { config: { presence: { key: me } } })
    channel.on('presence', { event: 'sync' }, () => {
      setOnlineIds(new Set(Object.keys(channel.presenceState())))
    })
    channel.subscribe(status => {
      if (status === 'SUBSCRIBED') void channel.track({ online_at: new Date().toISOString() })
    })
    return () => { void supabase.removeChannel(channel) }
  }, [enabled, me])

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
    const request = requests.find(item => item.id === id)
    if (!request) return
    if (request.type === 'co_study') {
      await acceptCoStudyInvite(id)
    } else {
      await acceptFriendRequest(me, id, request.senderId)
    }
    void refresh()
  }, [me, requests, refresh])

  const declineRequest = useCallback(async (id: string) => {
    if (!me) return
    const request = requests.find(item => item.id === id)
    if (request?.type === 'co_study') {
      await declineCoStudyInvite(id)
    } else {
      await deleteRequest(id)
    }
    void refresh()
  }, [me, requests, refresh])

  const declineAllRequests = useCallback(async () => {
    if (!me) return
    await deleteAllRequests(me)
    const invites = sessions.filter(session => session.invited_ids.includes(me))
    for (const session of invites) await declineCoStudyInvite(session.id)
    void refresh()
  }, [me, sessions, refresh])

  const removeFriend = useCallback(async (friendId: string) => {
    if (!me) return
    lastRemovedRef.current = { friendId, at: Date.now() }
    await deleteFriend(me, friendId)
    void refresh()
  }, [me, refresh])

  const startCoStudy = useCallback(async (friendIds: string[], times: CoStudyTimes) => {
    if (!me) throw new Error('Sign in first.')
    await createCoStudySession(me, friendIds, times)
    toast({ title: 'Co-study started', description: 'Requests sent. The shared timer is running.' })
    void refresh()
  }, [me, refresh])

  const leaveCoStudy = useCallback(async () => {
    if (!me || !coStudySession) return
    await leaveCoStudySession(coStudySession.id)
    void refresh()
  }, [me, coStudySession, refresh])

  const rejoinCoStudy = useCallback(async (id: string) => {
    await rejoinCoStudySession(id)
    void refresh()
  }, [refresh])

  const updateCoStudyClock = useCallback(async (patch: CoStudyClockPatch) => {
    if (!coStudySession) return
    await updateCoStudyClockApi(coStudySession.id, patch)
  }, [coStudySession])

  const updateCoStudySettings = useCallback(async (times: CoStudyTimes) => {
    if (!coStudySession) return
    await updateCoStudySettingsApi(coStudySession.id, coStudySession, times)
  }, [coStudySession])

  return (
    <SocialContext.Provider value={{
      friends: enabled ? friends : [],
      requests: enabled ? requests : [],
      onlineIds: enabled ? onlineIds : EMPTY_IDS,
      ready: enabled && ready,
      error,
      refresh,
      sendFriendRequest,
      acceptRequest,
      declineRequest,
      declineAllRequests,
      removeFriend,
      coStudySession: enabled ? coStudySession : null,
      leftCoStudySessions: leftSessions,
      startCoStudy,
      leaveCoStudy,
      rejoinCoStudy,
      updateCoStudyClock,
      updateCoStudySettings,
    }}>
      {children}
    </SocialContext.Provider>
  )
}
