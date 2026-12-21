import { useState } from 'react'
import { RotateCw } from 'lucide-react'
import { usePomodoroConfig } from '@/context/pomodoro-config/PomodoroConfigHook'
import { useTasks } from '@/context/task/TaskHook'
import type { LocalPomodoroConfig, LocalTask } from '@/db/schema.sqlite'
import type { TimerMode } from './timer-snapshot'

type ConfigRow = Pick<
  LocalPomodoroConfig,
  'focus_time' | 'short_break_time' | 'long_break_time' | 'long_break_count'
>

const DEFAULT_CONFIG: ConfigRow = {
  focus_time: 52,
  short_break_time: 17,
  long_break_time: 20,
  long_break_count: 4,
}

const computeMetrics = (
  tasks: Pick<LocalTask, 'n_pomodoros' | 'completed_pomodoros' | 'is_completed'>[],
  config: ConfigRow,
  timer?: { mode: TimerMode; remaining: number },
) => {
  // Remaining pomodoros of unfinished tasks; drops as pomodoros/tasks get completed.
  const sessions = tasks
    .filter(t => t.is_completed !== 1)
    .reduce((sum, t) => sum + Math.max(0, t.n_pomodoros - t.completed_pomodoros), 0)

  // Every pomodoro is followed by a break; every long_break_count-th break is a long one.
  const longBreaks = config.long_break_count > 0 ? Math.floor(sessions / config.long_break_count) : 0
  const shortBreaks = sessions - longBreaks
  const totalMinutes =
    sessions * config.focus_time +
    shortBreaks * config.short_break_time +
    longBreaks * config.long_break_time

  // An in-progress timer session only owes its time left, not its full length.
  const startedMinutes = timer
    ? Math.max(0, config[timer.mode] * 60 - timer.remaining) / 60
    : 0

  // Projected from the current clock, so every render (task edit, timer start,
  // pause, skip, config change) shows a correct finish hour without a refresh.
  // shortcut: recomputed only on render, so it drifts while the app sits idle —
  // the Refresh button covers that until a 1-minute tick is ever needed.
  const end = new Date(Date.now() + (totalMinutes - startedMinutes) * 60_000)
  const pad = (n: number) => String(n).padStart(2, '0')

  return {
    sessions,
    finishHour: `${pad(end.getHours())}:${pad(end.getMinutes())}`,
    totalMinutes,
  }
}

const formatLength = (totalMinutes: number) =>
  totalMinutes >= 60 ? `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m` : `${totalMinutes}m`

const MetricsStrip = ({ mode, remaining }: { mode?: TimerMode; remaining?: number } = {}) => {
  const { config: liveConfig } = usePomodoroConfig()
  const { filteredTasks } = useTasks()
  // Re-render on demand; computeMetrics re-reads Date.now() at render.
  const [, setRefreshTick] = useState(0)

  // Provider state, so settings edits and synced configs land without a reload.
  const config = liveConfig ?? DEFAULT_CONFIG

  const { sessions, finishHour, totalMinutes } = computeMetrics(
    filteredTasks,
    config,
    mode !== undefined && remaining !== undefined ? { mode, remaining } : undefined,
  )
  const unfinished = filteredTasks.filter(t => t.is_completed !== 1)

  const stats: { label: string; value: string; sub: string }[] = [
    { label: 'Sessions left', value: filteredTasks.length > 0 ? String(sessions) : '...', sub: filteredTasks.length > 0 ? `${unfinished.length} unfinished tasks` : 'No tasks' },
    { label: 'Finishing hour', value: filteredTasks.length > 0 ? finishHour : '...', sub: filteredTasks.length > 0 ? 'from now' : 'No tasks' },
    { label: 'Total length', value: filteredTasks.length > 0 ?  formatLength(totalMinutes) : '...', sub: filteredTasks.length > 0 ?  'start to finish' : 'No tasks' },
  ]

  return (
    <section aria-label="Today" className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-4 rounded-3xl border border-border bg-card px-6 py-4 shadow-sm">
      <div className="flex items-center gap-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Today</p>
        <button
          type="button"
          onClick={() => setRefreshTick(n => n + 1)}
          aria-label="Refresh timeline"
          title="Refresh"
          className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <RotateCw className="h-3.5 w-3.5" />
        </button>
      </div>
      {stats.map(s => (
        <div key={s.label} className="min-w-28">
          <p className="text-[11px] font-medium text-muted-foreground">{s.label}</p>
          <p className="text-xl font-bold tabular-nums tracking-tight text-foreground">{s.value}</p>
          <p className="text-[11px] text-muted-foreground/80">{s.sub}</p>
        </div>
      ))}
    </section>
  )
}

export default MetricsStrip
