import { describe, expect, it } from 'vitest'
import {
  aggregateMetrics,
  buildStackedBars,
  canStepMetricsForward,
  computeDailyAverageSeconds,
  formatMetricAmount,
  getMetricsPeriod,
  stepMetricsPeriod,
  type MetricDay,
} from './metrics'

const iso = (year: number, month: number, day: number, hour = 12) =>
  new Date(year, month, day, hour).toISOString()

describe('getMetricsPeriod', () => {
  it('uses Monday through Sunday for weekly periods', () => {
    const period = getMetricsPeriod('weekly', new Date(2026, 5, 17, 15))

    expect(period.start).toEqual(new Date(2026, 5, 15))
    expect(period.end).toEqual(new Date(2026, 5, 21))
    expect(period.days).toHaveLength(7)
    expect(period.label).toBe('Jun 15–21, 2026')
  })

  it('uses the calendar month for monthly periods', () => {
    const period = getMetricsPeriod('monthly', new Date(2026, 5, 17, 15))

    expect(period.start).toEqual(new Date(2026, 5, 1))
    expect(period.end).toEqual(new Date(2026, 5, 30))
    expect(period.days).toHaveLength(30)
    expect(period.label).toBe('June 2026')
  })

  it('keeps the selected date when stepping periods', () => {
    const anchor = new Date(2026, 5, 17)

    expect(stepMetricsPeriod('weekly', anchor, 1)).toEqual(new Date(2026, 5, 24))
    expect(stepMetricsPeriod('monthly', anchor, -1)).toEqual(new Date(2026, 4, 17))
    expect(canStepMetricsForward('monthly', new Date(2026, 4, 17), new Date(2026, 5, 17))).toBe(true)
    expect(canStepMetricsForward('monthly', new Date(2026, 5, 17), new Date(2026, 5, 17))).toBe(false)
  })
})

describe('aggregateMetrics', () => {
  const tags = {
    taskA: [
      { id: 'catA', name: 'Deep work', color: '#123456' },
      { id: 'catB', name: 'Admin', color: '#654321' },
    ],
    taskB: [],
  }

  it('splits a multi-category task evenly and keeps uncategorized time', () => {
    const period = getMetricsPeriod('weekly', new Date(2026, 5, 17, 15))
    const summary = aggregateMetrics([
      { task_id: 'taskA', duration: 600, completed: 1, ended_at: iso(2026, 5, 15) },
      { task_id: 'taskB', duration: 1200, completed: 0, ended_at: iso(2026, 5, 16) },
      { task_id: 'missing', duration: 300, completed: 0, ended_at: iso(2026, 5, 16, 13) },
    ], tags, period.days)

    expect(summary.focusSeconds).toBe(2100)
    expect(summary.completedPomodoros).toBe(1)
    expect(summary.activeDays).toBe(2)
    expect(summary.averageSeconds).toBe(1050)
    expect(summary.categories.map(category => category.id)).toEqual(['__uncategorized__', 'catA', 'catB'])
    expect(summary.categories[0].seconds).toBe(1500)
    expect(summary.categories[1].seconds).toBe(300)
    expect(summary.categories[1].percent).toBeCloseTo(14.2857, 3)
    expect(summary.days[0].categorySeconds.catA).toBe(300)
    expect(summary.days[1].totalSeconds).toBe(1500)
  })

  it('ignores sessions outside the selected period', () => {
    const period = getMetricsPeriod('weekly', new Date(2026, 5, 17, 15))
    const summary = aggregateMetrics([
      { task_id: null, duration: 600, completed: 1, ended_at: iso(2026, 5, 14) },
    ], tags, period.days)

    expect(summary.focusSeconds).toBe(0)
    expect(summary.completedPomodoros).toBe(0)
    expect(summary.activeDays).toBe(0)
    expect(summary.categories).toEqual([])
  })

  it('formats both display units', () => {
    expect(formatMetricAmount(1656 * 60, 'minutes')).toBe('1656 min')
    expect(formatMetricAmount(1656 * 60, 'hours')).toBe('27.6 h')
  })
})

describe('buildStackedBars', () => {
  const categories = [
    { id: 'catA', name: 'Deep work', color: '#123456', seconds: 600, percent: 60 },
    { id: 'catB', name: 'Admin', color: '#654321', seconds: 400, percent: 40 },
  ]

  const day = (key: string, catA: number, catB: number): MetricDay => ({
    date: new Date(2026, 5, 15),
    key,
    label: key,
    totalSeconds: catA + catB,
    categorySeconds: { catA, catB },
  })

  it('stacks each category bottom-up and scales to the busiest day', () => {
    const layout = buildStackedBars(
      [day('Mon', 600, 0), day('Tue', 100, 300)],
      categories,
      420,
      140,
    )

    expect(layout.maxSeconds).toBe(600)
    expect(layout.cellWidth).toBe(210)
    expect(layout.barWidth).toBe(126)
    expect(layout.bars).toHaveLength(2)

    const [monday, tuesday] = layout.bars
    // Only catA on Monday, and it fills the full height because it is the max.
    expect(monday.rects).toHaveLength(1)
    expect(monday.rects[0].categoryId).toBe('catA')
    expect(monday.rects[0].y).toBe(0)
    expect(monday.rects[0].height).toBe(140)

    // Tuesday totals 400 of a 600 max, so its stack tops out at 2/3 height.
    expect(tuesday.rects).toHaveLength(2)
    expect(tuesday.rects[0].y + tuesday.rects[0].height).toBeCloseTo(140, 5)
    expect(tuesday.rects[1].y).toBeCloseTo(140 - (400 / 600) * 140, 5)
    expect(tuesday.rects[0].x).toBeCloseTo(210 + (210 - 126) / 2, 5)
  })

  it('avoids zero-width bars and never divides by zero on an empty period', () => {
    const layout = buildStackedBars([], categories, 420, 140)

    expect(layout.bars).toEqual([])
    expect(layout.maxSeconds).toBe(1)
    expect(layout.barWidth).toBeGreaterThanOrEqual(3)
  })
})

describe('computeDailyAverageSeconds', () => {
  // 1400s over 2 active days of a 7-day week.
  const summary = { focusSeconds: 1400, averageSeconds: 700 }

  it('uses the active-day average by default', () => {
    expect(computeDailyAverageSeconds(summary, 7, false)).toBe(700)
  })

  it('spreads the total over every day when idle days count', () => {
    expect(computeDailyAverageSeconds(summary, 7, true)).toBe(200)
  })

  it('never divides by zero for an empty period', () => {
    expect(computeDailyAverageSeconds({ focusSeconds: 0, averageSeconds: 0 }, 0, true)).toBe(0)
  })
})
