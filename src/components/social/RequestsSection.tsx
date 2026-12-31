import { useState } from 'react'
import { Check, ChevronRight, LoaderCircle, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useSocial } from '@/context/social/SocialHook'

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err))

const RequestsSection = ({ compact = false, onDialogOpenChange }: { compact?: boolean; onDialogOpenChange?: (open: boolean) => void }) => {
  const { requests, ready, acceptRequest, declineRequest, declineAllRequests } = useSocial()
  const [busy, setBusy] = useState<{ id: string; action: 'accept' | 'decline' | 'all' } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const selected = requests.find(request => request.id === selectedId) ?? null

  const run = async (id: string, action: 'accept' | 'decline' | 'all', execute: () => Promise<void>) => {
    setBusy({ id, action })
    setError(null)
    try {
      await execute()
      return true
    } catch (err) {
      setError(errorMessage(err))
      return false
    } finally {
      setBusy(null)
    }
  }

  const closeDialog = (open: boolean) => {
    if (open) return
    setSelectedId(null)
    onDialogOpenChange?.(false)
  }

  const openDialog = (id: string) => {
    setError(null)
    setSelectedId(id)
    onDialogOpenChange?.(true)
  }

  const actOnSelected = async (action: 'accept' | 'decline') => {
    if (!selected) return
    const ok = action === 'accept'
      ? await run(selected.id, 'accept', () => acceptRequest(selected.id))
      : await run(selected.id, 'decline', () => declineRequest(selected.id))
    if (ok) closeDialog(false)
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
          {requests.map(request => (
            <li key={request.id}>
              <button
                type="button"
                onClick={() => openDialog(request.id)}
                aria-label={`View request from ${request.senderName}`}
                className="flex w-full items-center gap-2 rounded-2xl border border-border/60 px-3 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-[11px] font-bold text-secondary-foreground">
                  {(request.senderName[0] ?? '?').toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{request.senderName}</p>
                  <p className="text-xs text-muted-foreground">{request.type === 'friend' ? 'Friend request' : 'Co-study invite'}</p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && !selected && <p role="alert" className="text-xs text-destructive">{error}</p>}

      <Dialog open={selected !== null} onOpenChange={closeDialog}>
        {selected && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{selected.type === 'friend' ? 'Friend request' : 'Co-study invite'}</DialogTitle>
              <DialogDescription>
                {selected.type === 'friend'
                  ? 'They want to be your friend.'
                  : 'They want to start a co-study session with you.'}
              </DialogDescription>
            </DialogHeader>
            <p className="text-base font-semibold break-words text-foreground">{selected.senderName}</p>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button
                variant="outline"
                disabled={busy !== null}
                onClick={() => void actOnSelected('decline')}
              >
                {busy?.id === selected.id && busy.action === 'decline'
                  ? <LoaderCircle className="animate-spin" />
                  : <X />}
                Decline
              </Button>
              <Button
                variant="primary"
                disabled={busy !== null}
                onClick={() => void actOnSelected('accept')}
              >
                {busy?.id === selected.id && busy.action === 'accept'
                  ? <LoaderCircle className="animate-spin" />
                  : <Check />}
                Accept
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  )
}

export default RequestsSection
