import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useSocial } from '@/context/social/SocialHook'

/** Minimal room indicator for the Social page. The shared clock itself lives on the Pomodoro view. */
const CoStudyRoomCard = () => {
  const { coStudySession, leaveCoStudy } = useSocial()
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!coStudySession) return null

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

  return (
    <div className="rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">Co-study session</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {coStudySession.participant_ids.length} {coStudySession.participant_ids.length === 1 ? 'participant' : 'participants'}
            {' · '}Focus {Math.round(coStudySession.focus_time / 60)} min
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => { void leave() }} disabled={leaving}>
          {leaving ? 'Leaving…' : 'Leave'}
        </Button>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
    </div>
  )
}

export default CoStudyRoomCard
