import { Document, Line, Page, Rect, StyleSheet, Svg, Text, View } from '@react-pdf/renderer'
import {
  buildStackedBars,
  formatMetricAmount,
  formatMetricPercent,
  type MetricsSummary,
  type MetricsUnit,
} from './metrics'

const CHART_WIDTH = 515
const CHART_HEIGHT = 150

const styles = StyleSheet.create({
  page: {
    padding: 40,
    fontSize: 10,
    color: '#0f172a',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    paddingBottom: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  subtitle: {
    fontSize: 10,
    color: '#64748b',
    marginTop: 2,
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  period: {
    fontSize: 12,
    fontWeight: 'bold',
  },
  meta: {
    fontSize: 9,
    color: '#64748b',
    marginTop: 2,
  },
  statsRow: {
    flexDirection: 'row',
    marginTop: 16,
  },
  statBox: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 8,
    padding: 10,
  },
  statLabel: {
    fontSize: 9,
    color: '#64748b',
  },
  statValue: {
    fontSize: 14,
    fontWeight: 'bold',
    marginTop: 4,
  },
  note: {
    fontSize: 9,
    color: '#64748b',
    marginTop: 10,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    marginTop: 18,
    marginBottom: 6,
  },
  scaleLabel: {
    fontSize: 8,
    color: '#94a3b8',
    textAlign: 'right',
    marginBottom: 2,
  },
  dayLabelRow: {
    flexDirection: 'row',
    marginTop: 4,
  },
  dayLabelCell: {
    flex: 1,
  },
  dayLabel: {
    textAlign: 'center',
    fontSize: 7,
    color: '#64748b',
  },
  catRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  swatch: {
    width: 8,
    height: 8,
    borderRadius: 2,
    marginRight: 6,
  },
  catNameCell: {
    flex: 1,
  },
  catName: {
    fontSize: 10,
  },
  catAmount: {
    width: 75,
    fontSize: 10,
    color: '#475569',
    textAlign: 'right',
  },
  catPercent: {
    width: 45,
    fontSize: 10,
    color: '#64748b',
    textAlign: 'right',
  },
  empty: {
    fontSize: 10,
    color: '#64748b',
    marginTop: 4,
  },
  footer: {
    position: 'absolute',
    bottom: 24,
    left: 40,
    right: 40,
    fontSize: 8,
    color: '#94a3b8',
    textAlign: 'right',
  },
})

type MetricsReportProps = {
  periodLabel: string
  summary: MetricsSummary
  unit: MetricsUnit
  includeInterrupted: boolean
  dailyAverage: string
  generatedBy: string
}

export default function MetricsReport({
  periodLabel,
  summary,
  unit,
  includeInterrupted,
  dailyAverage,
  generatedBy,
}: MetricsReportProps) {
  const { bars, maxSeconds } = buildStackedBars(summary.days, summary.categories, CHART_WIDTH, CHART_HEIGHT)
  const dayCount = summary.days.length
  // Monthly ranges have ~31 cells, so only label every fifth day.
  const showLabel = (index: number) => dayCount <= 7 || index % 5 === 0 || index === dayCount - 1

  const stats = [
    { label: 'Focus time', value: formatMetricAmount(summary.focusSeconds, unit) },
    { label: 'Completed Pomodoros', value: String(summary.completedPomodoros) },
    { label: 'Daily average', value: dailyAverage },
  ]

  return (
    <Document title={`Pomidori Focus Report — ${periodLabel}`} author={generatedBy}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Pomidori Clock</Text>
            <Text style={styles.subtitle}>Focus report</Text>
          </View>
          <View style={styles.headerRight}>
            <Text style={styles.period}>{periodLabel}</Text>
            <Text style={styles.meta}>{generatedBy}</Text>
            <Text style={styles.meta}>{new Date().toLocaleDateString()}</Text>
          </View>
        </View>

        <View style={styles.statsRow}>
          {stats.map((stat, index) => (
            <View
              key={stat.label}
              style={{ ...styles.statBox, marginRight: index === stats.length - 1 ? 0 : 8 }}
            >
              <Text style={styles.statLabel}>{stat.label}</Text>
              <Text style={styles.statValue}>{stat.value}</Text>
            </View>
          ))}
        </View>

        <Text style={styles.note}>
          {includeInterrupted
            ? 'Includes interrupted sessions: skips, restarts, task switches and mode changes.'
            : 'Completed sessions only: interrupted sessions are excluded.'}
        </Text>

        <Text style={styles.sectionTitle}>Focus by day</Text>
        {summary.focusSeconds === 0 ? (
          <Text style={styles.empty}>No focus sessions in this period.</Text>
        ) : (
          <View>
            <Text style={styles.scaleLabel}>{`Max ${formatMetricAmount(maxSeconds, unit)}`}</Text>
            <Svg width={CHART_WIDTH} height={CHART_HEIGHT}>
              {bars.flatMap(bar =>
                bar.rects.map(rect => (
                  <Rect
                    key={`${bar.key}-${rect.categoryId}`}
                    x={rect.x}
                    y={rect.y}
                    width={rect.width}
                    height={rect.height}
                    fill={rect.color}
                  />
                )),
              )}
              <Line
                x1={0}
                y1={CHART_HEIGHT}
                x2={CHART_WIDTH}
                y2={CHART_HEIGHT}
                stroke="#e2e8f0"
                strokeWidth={1}
              />
            </Svg>
            <View style={styles.dayLabelRow}>
              {bars.map((bar, index) => (
                <View key={bar.key} style={styles.dayLabelCell}>
                  <Text style={styles.dayLabel}>{showLabel(index) ? bar.label : ''}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <Text style={styles.sectionTitle}>Categories</Text>
        {summary.categories.length === 0 ? (
          <Text style={styles.empty}>No category time in this period.</Text>
        ) : (
          summary.categories.map(category => (
            <View key={category.id} style={styles.catRow}>
              <View style={{ ...styles.swatch, backgroundColor: category.color }} />
              <View style={styles.catNameCell}>
                <Text style={styles.catName}>{category.name}</Text>
              </View>
              <Text style={styles.catAmount}>{formatMetricAmount(category.seconds, unit)}</Text>
              <Text style={styles.catPercent}>{formatMetricPercent(category.percent)}</Text>
            </View>
          ))
        )}

        <Text
          fixed
          style={styles.footer}
          render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}
        />
      </Page>
    </Document>
  )
}
