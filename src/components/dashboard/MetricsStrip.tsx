import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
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

const MetricsStrip = ({ mode, remaining, selectedTaskId }: { mode?: TimerMode; remaining?: number; selectedTaskId?: string | null } = {}) => {
  const { config: liveConfig } = usePomodoroConfig()
  const { filteredTasks, refreshTasks } = useTasks()
  // The projection depends on the wall clock, so refresh once a minute and
  // whenever the window regains focus; the button forces the same refresh.
  const [, setTick] = useState(0)
  useEffect(() => {
    const refresh = () => setTick(n => n + 1)
    const id = setInterval(refresh, 60_000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(id)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  // Provider state, so settings edits and synced configs land without a reload.
  const config = liveConfig ?? DEFAULT_CONFIG
  // A selected task wins; otherwise the category filter narrows the projection.
  const selectedTask = filteredTasks.find(t => t.id === selectedTaskId && t.is_completed !== 1)
  const scopedTasks = selectedTask ? [selectedTask] : filteredTasks
  const unfinished = scopedTasks.filter(t => t.is_completed !== 1)

  const refreshButton = (
    <Button
      variant="ghost"
      size="icon-sm"
      className="text-muted-foreground hover:text-foreground"
      title="Refresh metrics"
      aria-label="Refresh metrics"
      onClick={() => {
        setTick(n => n + 1)
        void refreshTasks()
      }}
    >
      <RefreshCw />
    </Button>
  )

  if (unfinished.length === 0) {
    return (
      <section aria-label="Today" className="mt-4 rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-2">
          {refreshButton}
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Today</p>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          No active tasks — add one or reopen a task to see your projected finish time.
        </p>
      </section>
    )
  }

  const { sessions, finishHour, totalMinutes } = computeMetrics(
    scopedTasks,
    config,
    mode !== undefined && remaining !== undefined ? { mode, remaining } : undefined,
  )

  const stats: { label: string; value: string; sub: string }[] = [
    {
      label: 'Sessions left',
      value: String(sessions),
      sub: `${unfinished.length} unfinished ${unfinished.length === 1 ? 'task' : 'tasks'}`,
    },
    { label: 'Projected finish', value: finishHour, sub: 'at the current pace' },
    { label: 'Total remaining', value: formatLength(totalMinutes), sub: 'including breaks' },
  ]

  return (
    <section aria-label="Today" className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-4 rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
      {refreshButton}
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Today</p>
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
