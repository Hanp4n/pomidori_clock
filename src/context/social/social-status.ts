import { restoredRemaining, type TimerMode } from '@/components/dashboard/timer-snapshot'

export type FriendTimer = {
  mode: TimerMode
  remaining: number
  running: boolean
  savedAt: number
}

/**
 * A friend is "active" only if their saved timer is running AND wall-clock
 * math leaves time on it. A stale `running = true` row (app closed mid-run)
 * must not keep the green dot lit forever.
 */
export function isFriendActive(timer: FriendTimer | null | undefined, nowMs = Date.now()): boolean {
  if (!timer || !timer.running) return false
  return restoredRemaining(timer, nowMs) > 0
}

export function modeLabel(mode: TimerMode): 'Focus' | 'Break' {
  return mode === 'focus_time' ? 'Focus' : 'Break'
}

/** A co-study room is live while at least one participant is still in it. */
export function isSessionLive(session: { participant_ids: string[] }): boolean {
  return session.participant_ids.length > 0
}

/** Live rooms I was in and left, newest first. Dead rooms cannot be rejoined. */
export function leftCoStudySessions<T extends {
  participant_ids: string[]
  former_participant_ids?: string[]
  created_at: string
}>(sessions: T[], me: string | null): T[] {
  if (!me) return []
  return sessions
    .filter(session =>
      isSessionLive(session)
      && (session.former_participant_ids ?? []).includes(me)
      && !session.participant_ids.includes(me))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
}

/**
 * Next phase of a shared clock, derived only from the room row so every
 * participant computes the same result when a phase expires concurrently.
 */
/**
 * Row patch for editing room durations. Changing the current phase's duration
 * restarts that phase from the new length; other edits leave the clock alone.
 */
export function coStudySettingsPatch(
  session: { mode: TimerMode; focus_time: number; short_break_time: number; long_break_time: number },
  times: { focus_time: number; short_break_time: number; long_break_time: number; long_break_count: number },
  now: string,
) {
  const resetClock = times[session.mode] !== session[session.mode]
  return {
    ...times,
    ...(resetClock ? { remaining: times[session.mode], saved_at: now } : {}),
    updated_at: now,
  }
}

export function nextRoomPhase(input: { mode: TimerMode; focusStreak: number; longBreakCount: number }): {
  mode: TimerMode
  focusStreak: number
} {
  if (input.mode !== 'focus_time') {
    return { mode: 'focus_time', focusStreak: input.focusStreak }
  }

  const focusStreak = input.focusStreak + 1
  const mode: TimerMode = focusStreak % input.longBreakCount === 0 ? 'long_break_time' : 'short_break_time'
  return { mode, focusStreak: mode === 'long_break_time' ? 0 : focusStreak }
}
