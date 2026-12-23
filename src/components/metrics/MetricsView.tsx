import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, FileDown } from 'lucide-react'
import { save } from '@tauri-apps/plugin-dialog'
import { writeFile } from '@tauri-apps/plugin-fs'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts'
import { startOfDay } from 'date-fns'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useAuth } from '@/context/auth/AuthHook'
import { useDb } from '@/context/db/DbHook'
import { onLocalChange } from '@/context/sync/sync-bus'
import { useSync } from '@/context/sync/SyncHook'
import { useTasks } from '@/context/task/TaskHook'
import {
  aggregateMetrics,
  canStepMetricsForward,
  computeDailyAverageSeconds,
  formatMetricAmount,
  formatMetricPercent,
  getMetricsPeriod,
  stepMetricsPeriod,
  type MetricCategory,
  type MetricSession,
  type MetricsPeriodMode,
  type MetricsUnit,
} from './metrics'

const UNIT_BUTTON_CLASS = 'h-7 rounded-lg px-2.5 text-xs font-medium aria-pressed:bg-background aria-pressed:text-foreground'

const MetricsTooltip = ({
  active,
  payload,
  label,
  categories,
  unit,
}: Partial<TooltipContentProps<number, string>> & {
  categories: MetricCategory[]
  unit: MetricsUnit
}) => {
  if (!active || !payload?.length) return null

  const categoryById = new Map(categories.map(category => [category.id, category]))
  const total = payload.reduce((sum, entry) => sum + (Number(entry.value) || 0), 0)

  return (
    <div className="min-w-36 rounded-xl border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg">
      <p className="font-semibold">{String(label ?? '')}</p>
      <p className="mt-0.5 text-muted-foreground">{formatMetricAmount(total, unit)}</p>
      <div className="mt-2 space-y-1">
        {payload.map(entry => {
          const value = Number(entry.value) || 0
          if (value <= 0) return null
          const category = categoryById.get(String(entry.dataKey))
          return (
            <div key={String(entry.dataKey)} className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-1.5">
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ backgroundColor: category?.color ?? entry.color }} />
                <span className="truncate">{category?.name ?? 'Focus time'}</span>
              </span>
              <span className="tabular-nums text-muted-foreground">{formatMetricAmount(value, unit)}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

const MetricsView = () => {
  const db = useDb()
  const { user, localUserId } = useAuth()
  const { taskTags } = useTasks()
  const { remoteChanges, setRemoteChanges, notifyRemoteChange } = useSync()

  const [mode, setMode] = useState<MetricsPeriodMode>('weekly')
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()))
  const [unit, setUnit] = useState<MetricsUnit>('minutes')
  const [sessions, setSessions] = useState<MetricSession[]>([])
  const [error, setError] = useState<string | null>(null)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [includeInterrupted, setIncludeInterrupted] = useState(true)
  const [includeIdleDays, setIncludeIdleDays] = useState(false)
  const [exporting, setExporting] = useState(false)

  const today = startOfDay(new Date())
  const period = useMemo(() => getMetricsPeriod(mode, anchor), [mode, anchor])
  const startISO = period.start.toISOString()
  const queryEndISO = period.queryEnd.toISOString()

  const fetchSessions = useCallback(async () => {
    if (!db || !user) {
      setSessions([])
      return
    }

    try {
      const rows = await db.select<MetricSession[]>(
        `SELECT "task_id", "duration", "completed", "ended_at"
         FROM "PomodoroSession"
         WHERE "user_id" = $1
           AND "deleted_at" IS NULL
           AND "type" = 'focus'
           AND "ended_at" IS NOT NULL
           AND datetime("ended_at") >= datetime($2)
           AND datetime("ended_at") < datetime($3)`,
        [localUserId, startISO, queryEndISO],
      )
      setSessions(rows)
      setError(null)
    } catch (err) {
      console.error('Failed to load focus history:', err)
      setError('Focus history could not be loaded.')
    }
  }, [db, user, localUserId, startISO, queryEndISO])

  useEffect(() => {
    const load = async () => {
      await fetchSessions()
    }
    load()
  }, [fetchSessions])

  // Local timer writes happen outside the sync provider for guests, so watch
  // the local bus too instead of only refreshing after an authenticated pull.
  useEffect(() => {
    const unsubscribe = onLocalChange(table => {
      if (table === 'PomodoroSession' || table === 'Task' || table === 'Category' || table === 'TaskCategory') {
        void fetchSessions()
      }
    })
    return () => { unsubscribe() }
  }, [fetchSessions])

  useEffect(() => {
    if (!remoteChanges.some(change => change.table === 'PomodoroSession' && !change.remoteSynced)) return
    void (async () => {
      await fetchSessions()
      setRemoteChanges(notifyRemoteChange('PomodoroSession', true))
    })()
  }, [remoteChanges, fetchSessions, notifyRemoteChange, setRemoteChanges])

  // Skips, mode changes and task switches are exceptions: they only count
  // when the box is checked.
  const visibleSessions = useMemo(
    () => (includeInterrupted ? sessions : sessions.filter(session => session.completed)),
    [sessions, includeInterrupted],
  )

  const summary = useMemo(
    () => aggregateMetrics(visibleSessions, taskTags, period.days),
    [visibleSessions, taskTags, period.days],
  )

  const chartData = summary.days.map(day => ({
    ...day.categorySeconds,
    label: day.label,
    total: day.totalSeconds,
  }))

  const averageSeconds = computeDailyAverageSeconds(summary, period.days.length, includeIdleDays)
  const averageSuffix = includeIdleDays ? '/ day' : '/ active day'
  const averageValue = summary.activeDays > 0
    ? `~${formatMetricAmount(averageSeconds, unit)} ${averageSuffix}`
    : `${formatMetricAmount(0, unit)} ${averageSuffix}`

  const stats = [
    { label: 'Focus time', value: formatMetricAmount(summary.focusSeconds, unit) },
    { label: 'Completed Pomodoros', value: String(summary.completedPomodoros) },
    { label: 'Daily average', value: averageValue },
  ]

  const step = (direction: -1 | 1) => setAnchor(current => stepMetricsPeriod(mode, current, direction))

  const exportPdf = async () => {
    setExporting(true)
    setError(null)
    try {
      // Loaded on demand: react-pdf is far too heavy for the initial bundle.
      const [{ pdf }, { default: MetricsReport }] = await Promise.all([
        import('@react-pdf/renderer'),
        import('./MetricsReport'),
      ])

      const blob = await pdf(
        <MetricsReport
          periodLabel={period.label}
          summary={summary}
          unit={unit}
          includeInterrupted={includeInterrupted}
          dailyAverage={averageValue}
          generatedBy={user?.username ?? user?.email ?? 'Guest'}
        />,
      ).toBlob()

      const path = await save({
        title: 'Save focus report',
        defaultPath: `pomidori-focus-${period.label.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase()}.pdf`,
        filters: [{ name: 'PDF document', extensions: ['pdf'] }],
      })
      if (!path) return

      await writeFile(path, new Uint8Array(await blob.arrayBuffer()))
    } catch (err) {
      console.error('Failed to export the PDF report:', err)
      setError('The PDF report could not be exported.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <section aria-label="Metrics" className="flex min-h-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-border bg-card px-4 py-3 shadow-sm sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Metrics period" className="flex rounded-xl bg-muted p-1">
            {(['weekly', 'monthly'] as const).map(option => (
              <button
                key={option}
                type="button"
                aria-pressed={mode === option}
                onClick={() => setMode(option)}
                className={`h-7 rounded-lg px-3 text-xs font-medium transition-colors ${mode === option ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
              >
                {option === 'weekly' ? 'Weekly' : 'Monthly'}
              </button>
            ))}
          </div>

          <div role="group" aria-label="Time unit" className="flex rounded-xl bg-muted p-1">
            {(['minutes', 'hours'] as const).map(option => (
              <button
                key={option}
                type="button"
                aria-pressed={unit === option}
                onClick={() => setUnit(option)}
                className={UNIT_BUTTON_CLASS}
              >
                {option === 'minutes' ? 'Min' : 'Hours'}
              </button>
            ))}
          </div>

          <label
            title="Sessions that were skipped, restarted, switched task or changed mode"
            className="flex cursor-pointer items-center gap-1.5 pl-1 text-xs text-muted-foreground select-none"
          >
            <Checkbox
              checked={includeInterrupted}
              onCheckedChange={checked => setIncludeInterrupted(checked === true)}
              aria-label="Include interrupted sessions"
            />
            Include interrupted
          </label>

          <label
            title="Divide the daily average by every day in the period, including days with no focus session"
            className="flex cursor-pointer items-center gap-1.5 pl-1 text-xs text-muted-foreground select-none"
          >
            <Checkbox
              checked={includeIdleDays}
              onCheckedChange={checked => setIncludeIdleDays(checked === true)}
              aria-label="Count days with no focus session in the daily average"
            />
            Include idle days
          </label>
        </div>

        <div className="flex w-full flex-wrap items-center gap-1 sm:w-auto">
          <div className="flex min-w-0 flex-1 items-center gap-1 sm:flex-none">
            <Button variant="ghost" size="icon-sm" onClick={() => step(-1)} aria-label={`Previous ${mode === 'weekly' ? 'week' : 'month'}`}>
              <ChevronLeft />
            </Button>

            <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="min-w-0 flex-1 shrink justify-start gap-2 sm:w-52 sm:flex-none" aria-label={`Choose period, currently ${period.label}`}>
                  <CalendarDays />
                  <span className="truncate">{period.label}</span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={anchor}
                  onSelect={date => {
                    if (!date) return
                    setAnchor(startOfDay(date))
                    setCalendarOpen(false)
                  }}
                  captionLayout="dropdown"
                  startMonth={new Date(2024, 0, 1)}
                  endMonth={today}
                  disabled={{ after: today }}
                />
              </PopoverContent>
            </Popover>

            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => step(1)}
              disabled={!canStepMetricsForward(mode, anchor, today)}
              aria-label={`Next ${mode === 'weekly' ? 'week' : 'month'}`}
            >
              <ChevronRight />
            </Button>
          </div>

          <Button
            variant="outline"
            size="sm"
            className="ml-1 gap-2"
            onClick={() => { void exportPdf() }}
            disabled={exporting}
          >
            <FileDown />
            {exporting ? 'Exporting…' : 'Export PDF'}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {stats.map(stat => (
          <div key={stat.label} className="rounded-3xl border border-border bg-card px-5 py-4 shadow-sm">
            <p className="text-sm text-muted-foreground">{stat.label}</p>
            <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-foreground">{stat.value}</p>
          </div>
        ))}
      </div>

      {error && (
        <p role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="grid min-h-0 gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-foreground">Focus by day</h2>
            <p className="text-xs text-muted-foreground">{period.label}</p>
          </div>

          {summary.focusSeconds === 0 ? (
            <div className="flex h-72 items-center justify-center px-4 text-center text-sm text-muted-foreground sm:h-80">
              No focus sessions in this period.
            </div>
          ) : (
            <div
              role="img"
              aria-label={`Stacked focus time by day for ${period.label}. ${formatMetricAmount(summary.focusSeconds, unit)} total.`}
              className="h-72 sm:h-80"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 4, bottom: 0, left: -18 }} barCategoryGap="18%">
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: 'currentColor', fontSize: 11 }}
                    interval={mode === 'weekly' ? 0 : 2}
                  />
                  <YAxis hide domain={[0, 'auto']} />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.14)' }}
                    content={<MetricsTooltip categories={summary.categories} unit={unit} />}
                  />
                  {summary.categories.map((category, index) => (
                    <Bar
                      key={category.id}
                      dataKey={category.id}
                      name={category.name}
                      stackId="focus"
                      fill={category.color}
                      isAnimationActive={false}
                      radius={index === summary.categories.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <h2 className="text-base font-semibold text-foreground">Categories</h2>
          {summary.categories.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">No category time in this period.</p>
          ) : (
            <ul role="list" className="mt-4 space-y-5">
              {summary.categories.map(category => (
                <li key={category.id}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-sm font-medium text-foreground">{category.name}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">{formatMetricPercent(category.percent)}</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.max(2, category.percent)}%`, backgroundColor: category.color }}
                    />
                  </div>
                  <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">
                    {formatMetricAmount(category.seconds, unit)} ({formatMetricPercent(category.percent)})
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}

export default MetricsView
