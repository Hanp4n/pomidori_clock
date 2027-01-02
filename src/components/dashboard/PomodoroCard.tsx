import { useEffect, useState, useRef, useCallback, forwardRef, useImperativeHandle, type Dispatch, type SetStateAction } from 'react'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Apple, Bed, Lightbulb, Pause, Play, RotateCw, SkipForward } from 'lucide-react'
import { useAuth } from '@/context/auth/AuthHook'
import { sendNativeNotification } from '@/lib/notifications'
import { useDb } from '@/context/db/DbHook'
import { notifyLocalChange } from '@/context/sync/sync-bus'
import { useSync } from '@/context/sync/SyncHook'
import { useTasks } from '@/context/task/TaskHook'
import { usePomodoroConfig } from '@/context/pomodoro-config/PomodoroConfigHook'
import { useSocial } from '@/context/social/SocialHook'
import { nextRoomPhase } from '@/context/social/social-status'
import type { CoStudySessionView } from '@/context/social/SocialContext'
import ParticipantsStrip from '@/components/social/ParticipantsStrip'
import type { LocalPomodoroConfig, LocalTask } from '@/db/schema.sqlite'
import { modeDurationChanged, phaseExpired, phaseFinishedMessage, readTimerSnapshot, remainingUntil, restoredRemaining, writeTimerSnapshot, type TimerMode, type TimerSnapshot } from './timer-snapshot'
import finishedSound from '@/assets/audio/finished_pomodoro2.mp3'

const DEFAULT_TIMES: Record<TimerMode, number> = {
  focus_time: 45 * 60,
  short_break_time: 5 * 60,
  long_break_time: 15 * 60,
}

const CANVAS = 280
const CENTER = CANVAS / 2
const DECORATIVE_R = 130
const PROGRESS_R = 115
const PROGRESS_STROKE = 4

const MODE_ICONS: Record<TimerMode, typeof Lightbulb> = {
  focus_time: Lightbulb,
  short_break_time: Apple,
  long_break_time: Bed,
}

interface PomodoroCardProps {
  running: boolean
  setRunning: Dispatch<SetStateAction<boolean>>
  mode: TimerMode
  setMode: Dispatch<SetStateAction<TimerMode>>
  remaining: number
  setRemaining: Dispatch<SetStateAction<number>>
  selectedTaskId: string | null
  setSelectedTaskId: Dispatch<SetStateAction<string | null>>
}

export interface PomodoroCardHandle {
  pauseTimer: () => void
  selectTask: (id: string) => void
}

const PomodoroCard = forwardRef<PomodoroCardHandle, PomodoroCardProps>(({ running, setRunning, mode, setMode, remaining, setRemaining, selectedTaskId, setSelectedTaskId }, ref) => {
  const { localUserId } = useAuth()
  const { tasks, filteredTasks, incrementTaskPomodoros } = useTasks()
  const db = useDb()
  const { config } = usePomodoroConfig()
  const { coStudySession, updateCoStudyClock } = useSocial()
  const { remoteChanges, setRemoteChanges, notifyRemoteChange } = useSync()

  const [totalSeconds, setTotalSeconds] = useState(DEFAULT_TIMES.focus_time)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const sessionStartRef = useRef<string | null>(null)
  const focusStreakRef = useRef(0)
  const modeRef = useRef(mode)
  useEffect(() => { modeRef.current = mode }, [mode])
  const lastAppliedConfig = useRef<LocalPomodoroConfig | null>(null)
  const didRestoreRef = useRef(false)
  const [endAt, setEndAt] = useState<number | null>(null)
  const finishSessionRef = useRef<(chosen?: TimerMode, completed?: boolean) => void>(() => {})

  const selectedTask: LocalTask | undefined =
    tasks.find(t => t.id === selectedTaskId && t.is_completed !== 1)
  const activeSelectedTaskId = selectedTask?.id ?? null

  // Applies a timer snapshot to the clock — used both for restoring an
  // interrupted session on startup and for applying another device's
  // transition (start/pause/skip) pulled in by the sync pipeline. When a
  // co-study room is passed, the room's durations replace the personal config
  // and the personal resume snapshot is left untouched.
  const applyRestoredSnapshot = useCallback((saved: TimerSnapshot, room: CoStudySessionView | null = null) => {
    if (!config && !room) return
    const duration = room
      ? { focus_time: room.focus_time, short_break_time: room.short_break_time, long_break_time: room.long_break_time }[saved.mode]
      : config ? config[saved.mode] * 60 : DEFAULT_TIMES[saved.mode]
    const remainingNow = restoredRemaining(saved)
    setEndAt(saved.running
      ? new Date(saved.savedAt).getTime() + saved.remaining * 1000
      : null)
    setMode(saved.mode)
    setTotalSeconds(duration)
    setRemaining(remainingNow)
    // The shared clock has no task of its own: each participant keeps theirs.
    if (!room) setSelectedTaskId(saved.taskId)
    if (saved.running) {
      sessionStartRef.current = new Date(saved.savedAt).toISOString()
      setRunning(true)
    } else {
      // also covers a pause that happened on another device
      if (intervalRef.current) clearInterval(intervalRef.current)
      sessionStartRef.current = null
      setRunning(false)
    }
    // Keep the localStorage mirror in step so a restart resumes from synced
    // state — but never mirror the shared clock into the personal one.
    if (!room) writeTimerSnapshot(localUserId, { mode: saved.mode, remaining: remainingNow, running: saved.running, taskId: saved.taskId })
  }, [config, localUserId, setRunning, setMode, setRemaining, setSelectedTaskId])

  // Mirrors each snapshot into the synced TimerState row (id = userId:
  // exactly one per user). The push debounce + realtime channel take it
  // from there; countdowns are derived locally from saved_at on each device.
  const savePersonalTimerState = useCallback((snap: Omit<TimerSnapshot, 'savedAt'>) => {
    if (!db || !localUserId) return
    const nowIso = new Date().toISOString()
    db.execute(
      `INSERT INTO "TimerState" ("id", "user_id", "mode", "remaining", "running", "saved_at", "task_id", "created_at", "updated_at", "is_synced")
       VALUES ($1, $1, $2, $3, $4, $5, $6, $5, $5, 0)
       ON CONFLICT("id") DO UPDATE SET
         "mode" = $2, "remaining" = $3, "running" = $4, "saved_at" = $5, "task_id" = $6, "updated_at" = $5, "is_synced" = 0`,
      [localUserId, snap.mode, snap.remaining, snap.running ? 1 : 0, nowIso, snap.taskId],
    ).then(() => notifyLocalChange('TimerState')).catch(console.error)
  }, [db, localUserId])

  // Single write point: the shared room while in one, the personal TimerState
  // otherwise. The personal row is deliberately NOT written while in a room,
  // so the paused personal timer survives the visit.
  const persistTimer = useCallback((snap: Omit<TimerSnapshot, 'savedAt'> & { focusStreak?: number }) => {
    if (coStudySession) {
      updateCoStudyClock({
        mode: snap.mode,
        remaining: snap.remaining,
        running: snap.running,
        ...(snap.focusStreak !== undefined ? { focus_streak: snap.focusStreak } : {}),
      }).catch(console.error)
      return
    }
    writeTimerSnapshot(localUserId, snap)
    savePersonalTimerState(snap)
  }, [coStudySession, updateCoStudyClock, localUserId, savePersonalTimerState])

  // Config changes (saved here or synced from another device) reset the displayed
  // clock to the *current mode's* duration — never hardcode focus_time, and never
  // clobber a session in progress.
  useEffect(() => {
    if (!config || config === lastAppliedConfig.current) return
    const previousConfig = lastAppliedConfig.current
    lastAppliedConfig.current = config

    // While in a co-study room the shared clock owns the display; the personal
    // timer is restored when the room is left.
    if (coStudySession) return

    // Once, on first config load: resume a timer interrupted by reload/close.
    // The snapshot's wall-clock timestamp covers time the app was shut.
    if (!running && !didRestoreRef.current) {
      didRestoreRef.current = true
      const saved = readTimerSnapshot(localUserId)
      if (saved) {
        // Restoring persisted state on mount is the whole point here — same
        // exemption as ConnectivityProvider's status restore.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        applyRestoredSnapshot(saved)
        return
      }
    }

    // Sync re-fetches the config row as a new object on every launch. Only a
    // real edit to this mode's duration should reset a paused clock — never
    // an identity-only refresh, which used to clobber the restored time.
    const currentMode = modeRef.current
    if (!running && modeDurationChanged(previousConfig, config, currentMode)) {
      setTotalSeconds(config[currentMode] * 60)
      setRemaining(config[currentMode] * 60)
    }
  }, [config, running, localUserId, setRunning, setRemaining, applyRestoredSnapshot, coStudySession])

  // Focus sessions completed since the last long break — read once at startup,
  // then kept in memory so finishing/skipping never waits on a DB round trip.
  useEffect(() => {
    if (!db || !localUserId) return
    db.select<{ n: number }[]>(
      `SELECT COUNT(*) AS n FROM PomodoroSession
       WHERE user_id=$1 AND type='focus'
         AND started_at > COALESCE((SELECT MAX(started_at) FROM PomodoroSession
                                    WHERE user_id=$1 AND type='long_break'), '')`,
      [localUserId],
    ).then(rows => { focusStreakRef.current = rows[0]?.n ?? 0 }).catch(console.error)
  }, [db, localUserId])

  // Another device moved the timer: the pull already landed the newer row in
  // SQLite, so applying it is just reading it back through the same snapshot
  // path as a startup restore.
  // ponytail: if both devices run timers simultaneously both will expire and
  // each logs its own PomodoroSession — fine for single-user use; needs leader
  // election if that ever matters.
  useEffect(() => {
    const rc = remoteChanges.find(c => c.table === 'TimerState') ?? null
    if (!rc || rc.remoteSynced || !db || !config || !localUserId) return
    // A room owns the clock; its own subscription applies changes instead.
    if (coStudySession) return

    const applyRemoteTimer = async () => {
      setRemoteChanges(notifyRemoteChange('TimerState', true))
      const rows = await db.select<Array<{
        mode: TimerMode
        remaining: number
        running: 1 | 0
        saved_at: string
        task_id: string | null
      }>>(
        'SELECT mode, remaining, running, saved_at, task_id FROM TimerState WHERE user_id = $1 LIMIT 1',
        [localUserId],
      ).catch(err => { console.error('Failed reading TimerState:', err); return [] })
      const s = rows[0]
      if (!s) return
      applyRestoredSnapshot({
        mode: s.mode,
        remaining: s.remaining,
        running: !!s.running,
        savedAt: Date.parse(s.saved_at),
        taskId: s.task_id,
      })
    }

    applyRemoteTimer()
  }, [remoteChanges, db, config, localUserId, notifyRemoteChange, setRemoteChanges, applyRestoredSnapshot, coStudySession])

  // Background writer only — fire-and-forget, never blocks the mode transition.
  const logSession = useCallback((type: 'focus' | 'short_break' | 'long_break', startedAt: string, completed = false) => {
    if (!db || !localUserId) return
    const endedAt = new Date().toISOString()
    const duration = Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 1000))
    db.execute(
      `INSERT INTO "PomodoroSession" ("id", "user_id", "task_id", "type", "duration", "started_at", "ended_at", "completed", "updated_at", "is_synced")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $7, 0)`,
      [crypto.randomUUID(), localUserId, activeSelectedTaskId, type, duration, startedAt, endedAt, completed ? 1 : 0],
    ).then(() => {
      notifyLocalChange('PomodoroSession')
      if (type === 'focus' && activeSelectedTaskId) incrementTaskPomodoros(activeSelectedTaskId)
    }).catch(console.error)
  }, [db, localUserId, activeSelectedTaskId, incrementTaskPomodoros])

  // Marks a finished phase so both the local tick and a shared-clock transition
  // can notice the expiry without ringing/notifying twice.
  const completedPhaseKeyRef = useRef<string | null>(null)
  const announcePhaseFinished = useCallback((finishedMode: TimerMode, phaseKey: string) => {
    if (completedPhaseKeyRef.current === phaseKey) return false
    completedPhaseKeyRef.current = phaseKey
    new Audio(finishedSound).play()
    sendNativeNotification(phaseFinishedMessage(finishedMode))
    return true
  }, [])

  // The shared clock is the source of truth while in a room: every change it
  // pushes is applied exactly like a cross-device restore, with room durations.
  // Keyed on updated_at so an unchanged row never re-applies.
  const lastRoomKeyRef = useRef('')
  useEffect(() => {
    if (!coStudySession) { lastRoomKeyRef.current = ''; return }
    const key = `${coStudySession.updated_at}|${coStudySession.mode}|${coStudySession.remaining}|${coStudySession.running}|${coStudySession.saved_at}`
    if (lastRoomKeyRef.current === key) return
    lastRoomKeyRef.current = key
    // Another participant can advance the shared clock before our 250ms tick
    // sees 0: finish the elapsed phase locally (log, sound, notification) first.
    if (phaseExpired(running, endAt)) {
      const phaseKey = `${mode}|${endAt}`
      if (announcePhaseFinished(mode, phaseKey) && sessionStartRef.current) {
        const startedAt = sessionStartRef.current
        sessionStartRef.current = null
        logSession(mode === 'focus_time' ? 'focus' : mode === 'short_break_time' ? 'short_break' : 'long_break', startedAt, true)
      }
    }
    applyRestoredSnapshot({
      mode: coStudySession.mode,
      remaining: coStudySession.remaining,
      running: coStudySession.running,
      savedAt: Date.parse(coStudySession.saved_at),
      taskId: activeSelectedTaskId,
    }, coStudySession)
  }, [coStudySession, applyRestoredSnapshot, activeSelectedTaskId, running, endAt, mode, announcePhaseFinished, logSession])

  // Entering a room freezes the personal timer where it is (once); leaving
  // restores that same paused position. While in a room the personal
  // TimerState row is not written at all.
  const prevRoomRef = useRef<string | null>(null)
  useEffect(() => {
    const roomId = coStudySession?.id ?? null
    const prev = prevRoomRef.current
    if (roomId === prev) return
    prevRoomRef.current = roomId

    if (roomId) {
      // Only a running personal timer needs freezing; otherwise its snapshot
      // on disk is already correct and must not be overwritten.
      if (!prev && running) {
        if (intervalRef.current) clearInterval(intervalRef.current)
        setRunning(false)
        setEndAt(null)
        const paused = { mode, remaining, running: false, taskId: activeSelectedTaskId }
        writeTimerSnapshot(localUserId, paused)
        savePersonalTimerState(paused)
      }
    } else if (prev) {
      const saved = readTimerSnapshot(localUserId)
      if (saved) applyRestoredSnapshot(saved)
    }
  }, [coStudySession, running, mode, remaining, activeSelectedTaskId, localUserId, setRunning, savePersonalTimerState, applyRestoredSnapshot])

  // Closes the current session and switches modes. Fully synchronous: the session
  // is closed before any async work starts, so rapid skips/expiries can't
  // double-log or queue stale transitions behind IPC round trips.
  const finishSession = useCallback((chosen?: TimerMode, completed = false) => {
    if (!config && !coStudySession) return
    if (sessionStartRef.current) {
      logSession(mode === 'focus_time' ? 'focus' : mode === 'short_break_time' ? 'short_break' : 'long_break', sessionStartRef.current, completed)
      sessionStartRef.current = null
    }

    const longBreakCount = coStudySession ? coStudySession.long_break_count : config?.long_break_count ?? 4
    let next: TimerMode
    let nextStreak: number | undefined

    if (coStudySession) {
      if (chosen) {
        next = chosen
        nextStreak = next === 'long_break_time' ? 0 : coStudySession.focus_streak ?? 0
      } else {
        // Deterministic from the shared row: every client derives the same
        // next phase, so simultaneous transitions converge on the same values.
        const phase = nextRoomPhase({ mode, focusStreak: coStudySession.focus_streak ?? 0, longBreakCount })
        next = phase.mode
        nextStreak = phase.focusStreak
      }
    } else {
      if (chosen) {
        next = chosen
      } else if (mode !== 'focus_time') {
        next = 'focus_time'
      } else {
        focusStreakRef.current += 1
        next = focusStreakRef.current % longBreakCount === 0 ? 'long_break_time' : 'short_break_time'
      }
      if (next === 'long_break_time') focusStreakRef.current = 0
    }

    const duration = coStudySession
      ? { focus_time: coStudySession.focus_time, short_break_time: coStudySession.short_break_time, long_break_time: coStudySession.long_break_time }[next]
      : config ? config[next] * 60 : DEFAULT_TIMES[next]

    // A shared room always continues: auto-start keeps every client's next
    // state identical. Personal timers follow the user's auto flags.
    const shouldAutoStart = coStudySession
      ? true
      : (next !== 'focus_time' && config?.break_auto === 1) ||
        (next === 'focus_time' && config?.focus_auto === 1)

    setMode(next)
    setTotalSeconds(duration)
    setRemaining(duration)
    setRunning(shouldAutoStart)
    setEndAt(shouldAutoStart ? Date.now() + duration * 1000 : null)
    // Re-arm the anchor for the auto-started phase: without it the next expiry
    // sees a null ref and silently freezes at 00:00 until a remote echo lands.
    if (shouldAutoStart) sessionStartRef.current = new Date().toISOString()
    persistTimer({ mode: next, remaining: duration, running: shouldAutoStart, taskId: activeSelectedTaskId, focusStreak: nextStreak })
  }, [config, coStudySession, mode, logSession, setRunning, setMode, setRemaining, activeSelectedTaskId, persistTimer])

  // Keep the expiry effect's reference to finishSession current across renders.
  useEffect(() => { finishSessionRef.current = finishSession }, [finishSession])

  // Tick. Remaining is derived from a wall-clock anchor (endAt), so a
  // paused/frozen interval self-heals on the next tick — no state to drift
  // while backgrounded, and resuming a cached Android activity is exact.
  useEffect(() => {
    if (!running || endAt === null) {
      if (intervalRef.current) clearInterval(intervalRef.current)
      return
    }
    intervalRef.current = setInterval(() => {
      setRemaining(remainingUntil(endAt))
    }, 250)
    return () => { if (intervalRef.current) clearInterval(intervalRef.current) }
  }, [running, endAt, setRemaining])

  // Session expiry — runs once per commit where remaining hits 0 while running
  useEffect(() => {
    if (!running || remaining !== 0) return
    if (intervalRef.current) clearInterval(intervalRef.current)
    if (!announcePhaseFinished(mode, `${mode}|${endAt}`)) return
    finishSessionRef.current(undefined, true)
  }, [remaining, running, mode, endAt, announcePhaseFinished])

  const durationFor = (m: TimerMode) =>
    coStudySession
      ? { focus_time: coStudySession.focus_time, short_break_time: coStudySession.short_break_time, long_break_time: coStudySession.long_break_time }[m]
      : config ? config[m] * 60 : DEFAULT_TIMES[m]

  const handleModeChange = (next: string) => {
    if (!config && !coStudySession) return;
    if (intervalRef.current) clearInterval(intervalRef.current)
    const m = next as TimerMode
    if (sessionStartRef.current) {
      finishSession(m) // logs the interrupted session, jumps to the clicked tab
    } else {
      setMode(m)
      setTotalSeconds(durationFor(m))
      setRemaining(durationFor(m))
      persistTimer({ mode: m, remaining: durationFor(m), running: false, taskId: activeSelectedTaskId })
    }
  }

  const handleToggle = async () => {
    if (!running) {
      sessionStartRef.current = new Date().toISOString()
      setEndAt(Date.now() + remaining * 1000)
      setRunning(true)
      persistTimer({ mode, remaining, running: true, taskId: activeSelectedTaskId })
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current)
      setRunning(false)
      persistTimer({ mode, remaining, running: false, taskId: activeSelectedTaskId })
    }
  }

  const handleRestart = () => {
    const full = durationFor(mode)
    const now = Date.now()
    // Keep the partial run before resetting so restarts don't erase focus time.
    if (sessionStartRef.current) {
      logSession(mode === 'focus_time' ? 'focus' : mode === 'short_break_time' ? 'short_break' : 'long_break', sessionStartRef.current)
      sessionStartRef.current = null
    }
    sessionStartRef.current = new Date(now).toISOString()
    setTotalSeconds(full)
    setRemaining(full)
    setEndAt(now + full * 1000)
    setRunning(true)
    persistTimer({ mode, remaining: full, running: true, taskId: activeSelectedTaskId })
  }

  const handleSkip = () => {
    if (intervalRef.current) clearInterval(intervalRef.current)
    finishSession()
  }

  const handleTaskChange = (nextId: string) => {
    const id = nextId || null
    // The task is personal even in a room: switching it must not reset the
    // shared clock for everyone.
    if (coStudySession) {
      setSelectedTaskId(id)
      return
    }
    const full = config ? config[mode] * 60 : remaining
    const wasRunning = running
    const restart = config ? config.restart_on_task_switch === 1 : true
    const hasProgress = wasRunning || !!sessionStartRef.current || remaining < full
    if (hasProgress && restart) {
      if (!window.confirm('Switching tasks will reset the current timer. Continue?')) return
      if (intervalRef.current) clearInterval(intervalRef.current)
      if (sessionStartRef.current) {
        logSession(mode === 'focus_time' ? 'focus' : mode === 'short_break_time' ? 'short_break' : 'long_break', sessionStartRef.current)
        sessionStartRef.current = null
      }
      setTotalSeconds(full)
      setRemaining(full)
      if (wasRunning && restart) {
        sessionStartRef.current = new Date().toISOString()
        setRunning(true)
        setEndAt(Date.now() + full * 1000)
      } else {
        setRunning(false)
        setEndAt(null)
      }
    }
    setSelectedTaskId(id)
    if (restart) persistTimer({ mode, remaining: full, running: wasRunning && restart, taskId: id })
  }

  const formatTime = (s: number) => {
    const m = Math.floor(s / 60)
    const sec = s % 60
    return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
  }

  // Red progress ring — shows time left, depletes clockwise from the top
  useImperativeHandle(ref, () => ({
    pauseTimer: () => {
      if (!running) return
      if (intervalRef.current) clearInterval(intervalRef.current)
      setRunning(false)
      setEndAt(null)
      persistTimer({ mode, remaining, running: false, taskId: activeSelectedTaskId })
    },
    selectTask: (id: string) => handleTaskChange(id),
  }), [running, mode, remaining, activeSelectedTaskId, setRunning, persistTimer, handleTaskChange])

  const fraction = totalSeconds > 0 ? Math.max(0, Math.min(0.9999, remaining / totalSeconds)) : 0
  const end = -Math.PI / 2 - 2 * Math.PI * fraction
  const progressArc =
    `M ${CENTER} ${CENTER - PROGRESS_R}` +
    `A ${PROGRESS_R} ${PROGRESS_R} 0 ${fraction > 0.5 ? 1 : 0} 0` +
    ` ${CENTER + PROGRESS_R * Math.cos(end)} ${CENTER + PROGRESS_R * Math.sin(end)}`

  return (
    <section aria-label="Pomodoro timer" className="flex w-full flex-col self-start rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-6">
      <ParticipantsStrip />
      {/* Mode tabs */}
      <div className="mb-5 flex justify-center">
        <Tabs value={mode} onValueChange={handleModeChange}>
          <TabsList>
            {(Object.keys(MODE_ICONS) as TimerMode[]).map(m => {
              const Icon = MODE_ICONS[m]
              return (
                <TabsTrigger key={m} value={m}>
                  <Icon data-icon="inline-start" />
                  {m === 'focus_time' ? 'Focus' : m === 'short_break_time' ? 'Short' : 'Long'}
                </TabsTrigger>
              )
            })}
          </TabsList>
        </Tabs>
      </div>

      

      {/* Timer ring */}
      <div className="mb-4 flex justify-center">
        <div className="relative w-full max-w-[280px]">
          <svg viewBox={`0 0 ${CANVAS} ${CANVAS}`} className="w-full h-auto">
            <defs>
              <linearGradient id="ring-gradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--secondary)" />
                <stop offset="100%" stopColor="var(--muted-foreground)" />
              </linearGradient>
            </defs>
            {/* Decorative outer halo */}
            <circle
              cx={CENTER}
              cy={CENTER}
              r={DECORATIVE_R}
              fill="none"
              stroke="url(#ring-gradient)"
              strokeWidth={4}
              className="motion-reduce:hidden"
              style={{
                transformOrigin: `${CENTER}px ${CENTER}px`,
                animation: running ? 'rotate-gradient 8s linear infinite' : undefined,
              }}
            />
            {/* Progress ring — shows time left */}
            <path
              d={progressArc}
              fill="none"
              stroke="var(--primary)"
              strokeWidth={PROGRESS_STROKE}
              strokeLinecap="round"
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center">
            <span
              className={`text-5xl font-bold tracking-tight tabular-nums text-foreground transition-colors ${running ? '' : 'text-muted-foreground/70'}`}
              aria-label={`${formatTime(remaining)} remaining`}
            >
              {formatTime(remaining)}
            </span>
          </div>
        </div>
      </div>
      {/* Selected task — chosen before focusing */}
      <div className="mb-7 flex flex-col items-center">
        {/* <label
          htmlFor="pomodoro-task"
          className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground"
        >
          Working on
        </label> */}
        <Select value={activeSelectedTaskId ?? ''} onValueChange={handleTaskChange}>
          <SelectTrigger id="pomodoro-task" className="h-8 w-full max-w-[260px]">
            <SelectValue placeholder="Select a task" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">None</SelectItem>
            {filteredTasks.filter(t => t.is_completed !== 1).map(t => (
              <SelectItem key={t.id} value={t.id}>{t.title}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Controls — fixed slots keep Start/Pause centered in both states */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className="flex justify-end">
          <Button
            variant="ghost"
            onClick={handleRestart}
            className="rounded-xl"
            title="Restart this session from the beginning"
            aria-label="Restart this session from the beginning"
          >
            <RotateCw data-icon="inline-start" />
            <span className="hidden sm:inline">Restart</span>
          </Button>
        </div>
        <Button
          onClick={handleToggle}
          size="lg"
          variant="primary"
          className="w-28 rounded-xl"
        >
          {running ? (
            <>
              <Pause data-icon="inline-start" />
              Pause
            </>
          ) : (
            <>
              <Play data-icon="inline-start" />
              Start
            </>
          )}
        </Button>
        <div className="flex justify-start">
          <Button
            variant="ghost"
            onClick={handleSkip}
            className="rounded-xl"
            title="End this session and move on"
            aria-label="End this session and move on"
          >
            <SkipForward data-icon="inline-start" />
            <span className="hidden sm:inline">Skip</span>
          </Button>
        </div>
      </div>
    </section>
  )
})

export default PomodoroCard
