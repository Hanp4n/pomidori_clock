import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useSocial } from '@/context/social/SocialHook'
import { restoredRemaining, type TimerMode } from '@/components/dashboard/timer-snapshot'
import NewCoStudyDialog from './NewCoStudyDialog'
import CoStudySettingsPopover from './CoStudySettingsPopover'

const phaseLabel = (mode: TimerMode) =>
  mode === 'focus_time' ? 'Focus' : mode === 'short_break_time' ? 'Short break' : 'Long break'

const formatTime = (seconds: number) => {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** Co-study entry point on the Social page; the shared clock itself lives on the Pomodoro view. */
const CoStudyRoomCard = ({ onOpenTimer }: { onOpenTimer?: () => void } = {}) => {
  const { coStudySession, leftCoStudySessions, leaveCoStudy, rejoinCoStudy } = useSocial()
  const [leaving, setLeaving] = useState(false)
  const [joiningId, setJoiningId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [, setTick] = useState(0)

  const running = coStudySession?.running ?? false
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setTick(n => n + 1), 1000)
    return () => clearInterval(id)
  }, [running])

  const rejoin = async (id: string) => {
    setJoiningId(id)
    setError(null)
    try {
      await rejoinCoStudy(id)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setJoiningId(null)
    }
  }

  if (!coStudySession) {
    return (
      <div className="rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
        <h2 className="text-sm font-semibold text-foreground">Co-study</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Share one timer with friends and focus together.
        </p>
        <div className="mt-3">
          <NewCoStudyDialog />
        </div>
        {leftCoStudySessions.length > 0 && (
          <div className="mt-4 border-t border-border pt-3">
            <h3 className="text-xs font-semibold text-foreground">Rooms you left</h3>
            <ul className="mt-2 flex flex-col gap-1.5">
              {leftCoStudySessions.map(session => (
                <li key={session.id} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate text-xs text-muted-foreground">
                    {session.participantNames.join(', ') || session.creatorName}
                  </span>
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={joiningId !== null}
                    onClick={() => { void rejoin(session.id) }}
                  >
                    {joiningId === session.id ? 'Joining…' : 'Rejoin'}
                  </Button>
                </li>
              ))}
            </ul>
            {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
          </div>
        )}
      </div>
    )
  }

  const remaining = restoredRemaining({
    remaining: coStudySession.remaining,
    running: coStudySession.running,
    savedAt: Date.parse(coStudySession.saved_at),
  })

  const leave = async () => {
    setLeaving(true)
    setError(null)
    try {
      await leaveCoStudy()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLeaving(false)
    }
  }

  const names = coStudySession.participantNames.join(', ')

  return (
    <div className="rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">Co-study session</h2>
          <p className="mt-1 truncate text-xs text-muted-foreground">
            {names || `${coStudySession.participant_ids.length} ${coStudySession.participant_ids.length === 1 ? 'participant' : 'participants'}`}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <CoStudySettingsPopover />
          <Button variant="outline" size="sm" onClick={() => { void leave() }} disabled={leaving}>
            {leaving ? 'Leaving…' : 'Leave'}
          </Button>
        </div>
      </div>
      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-2xl font-bold tabular-nums tracking-tight text-foreground">
          {formatTime(remaining)}
        </span>
        <span className="text-xs text-muted-foreground">
          {phaseLabel(coStudySession.mode)}{coStudySession.running ? '' : ' · paused'}
        </span>
      </div>
      {onOpenTimer && (
        <Button variant="primary" size="sm" className="mt-3 w-full" onClick={onOpenTimer}>
          Open timer
        </Button>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
    </div>
  )
}

export default CoStudyRoomCard
