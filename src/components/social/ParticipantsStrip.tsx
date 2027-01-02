import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useSocial } from '@/context/social/SocialHook'
import CoStudySettingsPopover from './CoStudySettingsPopover'

/** Co-Study badge, participant avatars and Leave, shown inside the timer card. */
const ParticipantsStrip = () => {
  const { coStudySession, leaveCoStudy } = useSocial()
  if (!coStudySession) return null

  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-muted/60 px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <Badge variant="secondary">Co-Study</Badge>
        <div className="flex -space-x-1.5" aria-label={`${coStudySession.participant_ids.length} participants`}>
          {coStudySession.participant_ids.map((id, index) => {
            const name = coStudySession.participantNames[index] ?? 'Unknown'
            return (
              <span
                key={id}
                title={name}
                className="flex size-6 items-center justify-center rounded-full border-2 border-card bg-primary text-[10px] font-bold text-primary-foreground"
              >
                {(name[0] ?? '?').toUpperCase()}
              </span>
            )
          })}
        </div>
        <span className="truncate text-xs text-muted-foreground">
          {coStudySession.participant_ids.length} {coStudySession.participant_ids.length === 1 ? 'participant' : 'participants'}
        </span>
      </div>
      <div className="flex items-center gap-1">
        <CoStudySettingsPopover />
        <Button variant="ghost" size="xs" onClick={() => { void leaveCoStudy() }}>
          Leave
        </Button>
      </div>
    </div>
  )
}

export default ParticipantsStrip
