export type TimerMode = 'focus_time' | 'short_break_time' | 'long_break_time'

export type TimerSnapshot = {
  mode: TimerMode
  remaining: number
  running: boolean
  savedAt: number
  taskId: string | null
}

const MODES: TimerMode[] = ['focus_time', 'short_break_time', 'long_break_time']

const storageKey = (userId: string | null) => `pomidori:timer:${userId ?? 'anonymous'}`

// Written only on transitions (start/pause/skip/mode change) — wall-clock math
// in restoredRemaining() accounts for the time in between, including app-closed time.
export function writeTimerSnapshot(userId: string | null, snap: Omit<TimerSnapshot, 'savedAt'>): void {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify({ ...snap, savedAt: Date.now() }))
  } catch { /* storage unavailable — resume silently won't happen */ }
}

export function readTimerSnapshot(userId: string | null): TimerSnapshot | null {
  try {
    const raw = localStorage.getItem(storageKey(userId))
    if (!raw) return null
    const s = JSON.parse(raw)
    if (
      !MODES.includes(s.mode) ||
      typeof s.remaining !== 'number' || !Number.isFinite(s.remaining) || s.remaining < 0 ||
      typeof s.running !== 'boolean' ||
      typeof s.savedAt !== 'number' || !Number.isFinite(s.savedAt)
    ) return null
    return s as TimerSnapshot
  } catch { return null }
}

export function pauseTimerSnapshot(userId: string | null): void {
  const snapshot = readTimerSnapshot(userId)
  if (!snapshot || !snapshot.running) return

  writeTimerSnapshot(userId, {
    mode: snapshot.mode,
    remaining: restoredRemaining(snapshot),
    running: false,
    taskId: snapshot.taskId,
  })
}

/** Remaining seconds after real time has passed since the snapshot was written. */
export function restoredRemaining(
  s: Pick<TimerSnapshot, 'remaining' | 'running' | 'savedAt'>,
  nowMs = Date.now(),
): number {
  const elapsed = s.running ? Math.max(0, Math.floor((nowMs - s.savedAt) / 1000)) : 0
  return Math.max(0, s.remaining - elapsed)
}

/**
 * Remaining seconds for a live countdown anchored at `endAt`. Uses the same
 * rounding as restoredRemaining, so re-applying a snapshot can never make the
 * display jump by a second and bounce back on the next tick.
 */
export function remainingUntil(endAt: number, nowMs = Date.now()): number {
  return Math.max(0, Math.ceil((endAt - nowMs) / 1000))
}

/** Native-notification body shown when a focus or break phase completes. */
export function phaseFinishedMessage(mode: TimerMode): string {
  if (mode === 'focus_time') return 'Focus session finished!'
  return mode === 'short_break_time' ? 'Short break is over!' : 'Long break is over!'
}

/** True when a running phase's wall-clock end has already passed. */
export function phaseExpired(running: boolean, endAt: number | null, nowMs = Date.now()): boolean {
  return running && endAt !== null && nowMs >= endAt
}

/**
 * True only when the current mode's configured duration actually changed.
 * Config refreshes (sync, reconnect) return a new row object with the same
 * values and must not reset a restored/paused clock.
 */
export function modeDurationChanged(
  previous: Record<TimerMode, number> | null,
  next: Record<TimerMode, number>,
  mode: TimerMode,
): boolean {
  return !previous || previous[mode] !== next[mode]
}
