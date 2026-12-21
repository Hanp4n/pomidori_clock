import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  format,
  isAfter,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from 'date-fns'

export type MetricsPeriodMode = 'weekly' | 'monthly'
export type MetricsUnit = 'minutes' | 'hours'

export const UNCATEGORIZED_ID = '__uncategorized__'
const UNCATEGORIZED_COLOR = '#64748b'

export type MetricSession = {
  task_id: string | null
  duration: number
  completed: number | boolean
  ended_at: string | null
}

export type MetricCategory = {
  id: string
  name: string
  color: string
  seconds: number
  percent: number
}

export type MetricDay = {
  date: Date
  key: string
  label: string
  totalSeconds: number
  categorySeconds: Record<string, number>
}

export type MetricsSummary = {
  focusSeconds: number
  completedPomodoros: number
  activeDays: number
  averageSeconds: number
  categories: MetricCategory[]
  days: MetricDay[]
}

export type MetricsPeriod = {
  mode: MetricsPeriodMode
  anchor: Date
  start: Date
  end: Date
  queryEnd: Date
  days: Date[]
  label: string
}

export type MetricTags = Record<string, { id: string; name: string; color: string }[]>

const dayKey = (date: Date) => format(date, 'yyyy-MM-dd')

export function getMetricsPeriod(mode: MetricsPeriodMode, anchor: Date): MetricsPeriod {
  const normalizedAnchor = startOfDay(anchor)
  const start = mode === 'weekly'
    ? startOfWeek(normalizedAnchor, { weekStartsOn: 1 })
    : startOfMonth(normalizedAnchor)
  const end = startOfDay(mode === 'weekly' ? addDays(start, 6) : endOfMonth(start))
  const days = eachDayOfInterval({ start, end })

  const label = mode === 'weekly'
    ? start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()
      ? `${format(start, 'MMM d')}–${format(end, 'd, yyyy')}`
      : `${format(start, 'MMM d')} – ${format(end, 'MMM d, yyyy')}`
    : format(start, 'MMMM yyyy')

  return {
    mode,
    anchor: normalizedAnchor,
    start,
    end,
    // The query bound is exclusive, so the period's final local day is included.
    queryEnd: addDays(end, 1),
    days,
    label,
  }
}

export function stepMetricsPeriod(mode: MetricsPeriodMode, anchor: Date, direction: -1 | 1): Date {
  return mode === 'weekly' ? addDays(anchor, direction * 7) : addMonths(anchor, direction)
}

export function canStepMetricsForward(
  mode: MetricsPeriodMode,
  anchor: Date,
  today: Date = new Date(),
): boolean {
  const nextStart = getMetricsPeriod(mode, stepMetricsPeriod(mode, anchor, 1)).start
  return !isAfter(nextStart, startOfDay(today))
}

export function aggregateMetrics(
  sessions: MetricSession[],
  taskTags: MetricTags,
  days: Date[],
): MetricsSummary {
  const categoryTotals = new Map<string, { name: string; color: string; seconds: number }>()
  const dayByKey = new Map(days.map(date => [dayKey(date), {
    date,
    key: dayKey(date),
    label: format(date, days.length === 7 ? 'EEE' : 'd'),
    totalSeconds: 0,
    categorySeconds: {} as Record<string, number>,
  }]))
  const orderedDays = [...dayByKey.values()]
  let focusSeconds = 0
  let completedPomodoros = 0

  for (const session of sessions) {
    if (!session.ended_at || !Number.isFinite(session.duration)) continue
    const endedAt = new Date(session.ended_at)
    const day = dayByKey.get(dayKey(endedAt))
    if (!day) continue

    const duration = Math.max(0, session.duration)
    if (session.completed) completedPomodoros += 1
    focusSeconds += duration
    day.totalSeconds += duration

    const tags = session.task_id ? taskTags[session.task_id] ?? [] : []
    const targets = tags.length > 0
      ? tags
      : [{ id: UNCATEGORIZED_ID, name: 'Uncategorized', color: UNCATEGORIZED_COLOR }]
    const share = duration / targets.length

    for (const target of targets) {
      const current = categoryTotals.get(target.id)
      categoryTotals.set(target.id, {
        name: target.name,
        color: target.color || (target.id === UNCATEGORIZED_ID ? UNCATEGORIZED_COLOR : '#64748b'),
        seconds: (current?.seconds ?? 0) + share,
      })
      day.categorySeconds[target.id] = (day.categorySeconds[target.id] ?? 0) + share
    }
  }

  const categories = [...categoryTotals.entries()]
    .filter(([, category]) => category.seconds > 0)
    .sort(([, a], [, b]) => b.seconds - a.seconds)
    .map(([id, category]) => ({
      id,
      ...category,
      percent: focusSeconds > 0 ? (category.seconds / focusSeconds) * 100 : 0,
    }))

  const activeDays = orderedDays.filter(day => day.totalSeconds > 0).length

  return {
    focusSeconds,
    completedPomodoros,
    activeDays,
    averageSeconds: activeDays > 0 ? focusSeconds / activeDays : 0,
    categories,
    days: orderedDays,
  }
}

export function formatMetricAmount(seconds: number, unit: MetricsUnit): string {
  return unit === 'hours'
    ? `${(seconds / 3600).toFixed(1)} h`
    : `${Math.round(seconds / 60)} min`
}

export type StackedRect = {
  categoryId: string
  color: string
  x: number
  y: number
  width: number
  height: number
}

export type StackedBar = {
  key: string
  label: string
  rects: StackedRect[]
}

export type StackedBarLayout = {
  bars: StackedBar[]
  cellWidth: number
  barWidth: number
  maxSeconds: number
}

// Bar geometry for the PDF chart: one cell per day, bars stacked bottom-up and
// scaled against the busiest day.
export function buildStackedBars(
  days: MetricDay[],
  categories: MetricCategory[],
  chartWidth: number,
  chartHeight: number,
): StackedBarLayout {
  const maxSeconds = Math.max(1, ...days.map(day => day.totalSeconds))
  const cellWidth = chartWidth / Math.max(1, days.length)
  const barWidth = Math.max(3, cellWidth * 0.6)

  const bars: StackedBar[] = days.map((day, index) => {
    const x = index * cellWidth + (cellWidth - barWidth) / 2
    const rects: StackedRect[] = []
    let y = chartHeight

    for (const category of categories) {
      const seconds = day.categorySeconds[category.id] ?? 0
      if (seconds <= 0) continue
      const height = (seconds / maxSeconds) * chartHeight
      y -= height
      rects.push({ categoryId: category.id, color: category.color, x, y, width: barWidth, height })
    }

    return { key: day.key, label: day.label, rects }
  })

  return { bars, cellWidth, barWidth, maxSeconds }
}

export function formatMetricPercent(percent: number): string {
  return `${Math.round(percent)}%`
}

// The daily average normally divides by the days that had a focus session.
// Including idle days spreads the same total across the whole period instead,
// which reads as fairer when a week has several empty days.
export function computeDailyAverageSeconds(
  summary: Pick<MetricsSummary, 'focusSeconds' | 'averageSeconds'>,
  totalDays: number,
  includeIdleDays: boolean,
): number {
  if (!includeIdleDays) return summary.averageSeconds
  return summary.focusSeconds / Math.max(1, totalDays)
}
