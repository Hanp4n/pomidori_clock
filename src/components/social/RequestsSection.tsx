import { useState } from 'react'
import { IconCheck, IconX } from '@tabler/icons-react'
import { Button } from '@/components/ui/button'
import { useSocial } from '@/context/social/SocialHook'

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err))

const RequestsSection = ({ compact = false }: { compact?: boolean }) => {
  const { requests, acceptRequest, declineRequest, declineAllRequests } = useSocial()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (id: string, action: () => Promise<void>) => {
    setBusyId(id)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className={compact ? 'flex flex-col gap-2' : 'flex flex-col gap-3 rounded-3xl border border-border bg-card p-4 shadow-sm sm:p-5'}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-foreground">Requests</h2>
        {requests.length > 0 && (
          <Button
            variant="ghost"
            size="xs"
            onClick={() => run('all', declineAllRequests)}
            disabled={busyId !== null}
          >
            Remove all
          </Button>
        )}
      </div>

      {requests.length === 0 ? (
        <p className="text-sm text-muted-foreground">No pending requests.</p>
      ) : (
        <ul role="list" className="flex flex-col gap-1.5">
          {requests.map(request => (
            <li key={request.id} className="flex items-center gap-2 rounded-2xl border border-border/60 px-3 py-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-[11px] font-bold text-secondary-foreground">
                {(request.senderName[0] ?? '?').toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{request.senderName}</p>
                <p className="text-xs text-muted-foreground">{request.type === 'friend' ? 'Friend request' : 'Co-study invite'}</p>
              </div>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Accept request from ${request.senderName}`}
                disabled={busyId !== null}
                onClick={() => run(request.id, () => acceptRequest(request.id))}
              >
                <IconCheck />
              </Button>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Decline request from ${request.senderName}`}
                disabled={busyId !== null}
                onClick={() => run(request.id, () => declineRequest(request.id))}
              >
                <IconX />
              </Button>
            </li>
          ))}
        </ul>
      )}

      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

export default RequestsSection
