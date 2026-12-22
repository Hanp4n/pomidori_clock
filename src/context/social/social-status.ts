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
