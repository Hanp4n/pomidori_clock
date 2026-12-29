import { useState, useRef } from 'react'
import AppNavbar from '@/components/dashboard/AppNavbar'
import PomodoroCard, { type PomodoroCardHandle } from '@/components/dashboard/PomodoroCard'
import TasksPanel from '@/components/dashboard/TasksPanel'
import MetricsStrip from '@/components/dashboard/MetricsStrip'
import MetricsView from '@/components/metrics/MetricsView'
import SocialView from '@/components/social/SocialView'
import type { AppSection } from '@/components/dashboard/AppNavbar'
import type { TimerMode } from '@/components/dashboard/timer-snapshot'

const DEFAULT_TIMES: Record<TimerMode, number> = {
  focus_time: 45 * 60,
  short_break_time: 5 * 60,
  long_break_time: 15 * 60,
}

const Dashboard = () => {
  const [running, setRunning] = useState(false)
  const [mode, setMode] = useState<TimerMode>('focus_time')
  const [remaining, setRemaining] = useState(DEFAULT_TIMES.focus_time)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [section, setSection] = useState<AppSection>('pomodoro')
  const pomodoroRef = useRef<PomodoroCardHandle>(null)

  return (
    <div className="dot-grid flex h-dvh flex-col overflow-y-auto overflow-x-hidden">
      <AppNavbar
        running={running}
        pauseTimer={() => pomodoroRef.current?.pauseTimer()}
        active={section}
        onNavigate={setSection}
      />
      <main className={`mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-6 pb-24 sm:px-6 lg:pb-50 ${section === 'pomodoro' ? 'justify-center' : 'justify-start'}`}>
        {/* Keep the timer mounted while Metrics is visible so a running pomodoro keeps ticking. */}
        <div className={section === 'pomodoro' ? 'contents' : 'hidden'}>
          <div className="grid min-h-0 gap-4 lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
            <PomodoroCard ref={pomodoroRef} running={running} setRunning={setRunning} mode={mode} setMode={setMode} remaining={remaining} setRemaining={setRemaining} selectedTaskId={selectedTaskId} setSelectedTaskId={setSelectedTaskId} />
            <div className="relative min-w-0">
              <TasksPanel selectedTaskId={selectedTaskId} selectTask={(id) => pomodoroRef.current?.selectTask(id)} />
            </div>
          </div>
          <MetricsStrip mode={mode} remaining={remaining} selectedTaskId={selectedTaskId} />
        </div>

        <div className={section === 'metrics' ? 'contents' : 'hidden'}>
          <MetricsView onBackToTimer={() => setSection('pomodoro')} />
        </div>

        <div className={section === 'social' ? 'contents' : 'hidden'}>
          <SocialView onOpenTimer={() => setSection('pomodoro')} />
        </div>
      </main>
    </div>
  )
}

export default Dashboard
