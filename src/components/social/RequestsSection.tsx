import { useState } from 'react'
import { Check, LoaderCircle, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSocial } from '@/context/social/SocialHook'

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err))

const RequestsSection = ({ compact = false }: { compact?: boolean }) => {
  const { requests, ready, acceptRequest, declineRequest, declineAllRequests } = useSocial()
  const [busy, setBusy] = useState<{ id: string; action: 'accept' | 'decline' | 'all' } | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (id: string, action: 'accept' | 'decline' | 'all', execute: () => Promise<void>) => {
    setBusy({ id, action })
    setError(null)
    try {
      await execute()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(null)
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
            className="text-muted-foreground hover:text-destructive"
            onClick={() => {
              if (!window.confirm('Decline all pending requests?')) return
              void run('all', 'all', declineAllRequests)
            }}
            disabled={busy !== null}
          >
            {busy?.action === 'all' ? 'Declining…' : 'Decline all'}
          </Button>
        )}
      </div>

      {!ready ? (
        <div className="space-y-2" aria-hidden="true">
          <div className="h-12 animate-pulse rounded-2xl bg-muted" />
          {!compact && <div className="h-12 animate-pulse rounded-2xl bg-muted" />}
        </div>
      ) : requests.length === 0 ? (
        <p className="text-sm text-muted-foreground">No pending requests.</p>
      ) : (
        <ul role="list" className="flex flex-col gap-1.5">
          {requests.map(request => {
            const rowBusy = busy?.id === request.id
            return (
              <li
                key={request.id}
                aria-busy={rowBusy}
                className={`flex items-center gap-2 rounded-2xl border border-border/60 px-3 py-2 ${rowBusy ? 'opacity-70' : ''}`}
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-[11px] font-bold text-secondary-foreground">
                  {(request.senderName[0] ?? '?').toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{request.senderName}</p>
                  <p className="text-xs text-muted-foreground">{request.type === 'friend' ? 'Friend request' : 'Co-study invite'}</p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  className="shrink-0"
                  aria-label={`Accept request from ${request.senderName}`}
                  disabled={busy !== null}
                  onClick={() => run(request.id, 'accept', () => acceptRequest(request.id))}
                >
                  {busy?.id === request.id && busy.action === 'accept'
                    ? <LoaderCircle className="animate-spin" />
                    : <Check />}
                  Accept
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                  aria-label={`Decline request from ${request.senderName}`}
                  disabled={busy !== null}
                  onClick={() => run(request.id, 'decline', () => declineRequest(request.id))}
                >
                  {busy?.id === request.id && busy.action === 'decline'
                    ? <LoaderCircle className="animate-spin" />
                    : <X />}
                  Decline
                </Button>
              </li>
            )
          })}
        </ul>
      )}

      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

export default RequestsSection
