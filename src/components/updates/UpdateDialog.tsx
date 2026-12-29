import { Check, CircleArrowUp, Download, LoaderCircle, RefreshCw, RotateCw, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formatBytes, progressPercent, type UpdaterState } from '@/context/updates/update-state'
import { formatReleaseNotes, formatUpdateDate } from '@/lib/release-notes'
import { cn } from '@/lib/utils'

const RELEASES_URL = 'https://github.com/Hanp4n/pomidori_clock/releases/latest'

interface UpdateDialogProps {
  state: UpdaterState
  currentVersion: string | null
  onClose: () => void
  onUpdate: () => void
  onRestart: () => void
  onRetry: () => void
}

const UpdateDialog = ({ state, currentVersion, onClose, onUpdate, onRestart, onRetry }: UpdateDialogProps) => {
  const { status, update, progress, error, dialogOpen } = state
  const busy = status === 'downloading' || status === 'installing'
  const percent = progressPercent(progress)
  const notes = formatReleaseNotes(update?.body)
  const installedVersion = currentVersion ?? update?.currentVersion ?? null

  let title = 'Software update'
  let description = 'Check for a newer version of Pomidori Clock.'
  let icon = <CircleArrowUp className="size-5 text-primary" />
  switch (status) {
    case 'checking':
      title = 'Checking for updates…'
      description = 'Looking for a newer version of Pomidori Clock.'
      icon = <LoaderCircle className="size-5 animate-spin text-muted-foreground motion-reduce:animate-none" />
      break
    case 'available':
      title = 'Update available'
      description = 'A new version of Pomidori Clock is ready to install.'
      break
    case 'downloading':
      title = 'Downloading update…'
      description = `Pomidori Clock v${update?.version ?? ''} is on its way. You can keep working while it downloads.`
      icon = <LoaderCircle className="size-5 animate-spin text-muted-foreground motion-reduce:animate-none" />
      break
    case 'installing':
      title = 'Installing update…'
      description = 'Finishing the installation. If your system asks for permission, approve it — the app will restart when it is done.'
      icon = <LoaderCircle className="size-5 animate-spin text-muted-foreground motion-reduce:animate-none" />
      break
    case 'restarting':
      title = 'Update installed'
      description = `Pomidori Clock v${update?.version ?? ''} is ready. Restart to start using it.`
      icon = <Check className="size-5 text-primary" />
      break
    case 'uptodate':
      title = "You're up to date"
      description = installedVersion
        ? `Pomidori Clock v${installedVersion} is the latest version.`
        : 'Pomidori Clock is up to date.'
      icon = <Check className="size-5 text-primary" />
      break
    case 'error':
      title = update ? 'Update failed' : 'Could not check for updates'
      description = update
        ? `Pomidori Clock v${update.version} could not be installed.`
        : 'Pomidori Clock could not reach the update server.'
      icon = <TriangleAlert className="size-5 text-destructive" />
      break
    default:
      break
  }

  const barWidth = status === 'installing' ? 100 : percent
  const progressLabel =
    status === 'installing'
      ? 'Download complete — installing…'
      : progress
        ? progress.total
          ? `${formatBytes(progress.downloaded)} of ${formatBytes(progress.total)}${percent !== null ? ` — ${percent}%` : ''}`
          : progress.downloaded > 0
            ? `${formatBytes(progress.downloaded)} downloaded`
            : 'Starting download…'
        : 'Starting download…'

  return (
    <Dialog open={dialogOpen} onOpenChange={open => { if (!open) onClose() }}>
      <DialogContent
        className="sm:max-w-lg"
        showCloseButton={!busy}
        onEscapeKeyDown={event => { if (busy) event.preventDefault() }}
        onInteractOutside={event => { if (busy) event.preventDefault() }}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {icon}
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        {update && (status === 'available' || status === 'error') && (
          <div className="flex items-center gap-2 rounded-2xl border border-border bg-card px-3 py-2 text-sm">
            <span className="text-muted-foreground">v{update.currentVersion}</span>
            <span aria-hidden="true" className="text-muted-foreground">→</span>
            <span className="font-semibold">v{update.version}</span>
            {formatUpdateDate(update.date) && (
              <span className="ml-auto text-xs text-muted-foreground">{formatUpdateDate(update.date)}</span>
            )}
          </div>
        )}

        {notes && (status === 'available' || status === 'error') && (
          <div className="max-h-56 overflow-y-auto rounded-2xl border border-border bg-muted/40 p-3 text-sm whitespace-pre-wrap text-muted-foreground">
            {notes}
          </div>
        )}

        {(status === 'downloading' || status === 'installing') && (
          <div className="flex flex-col gap-2">
            <div
              role="progressbar"
              aria-label="Update download progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={barWidth ?? undefined}
              className="h-2 w-full overflow-hidden rounded-full bg-muted"
            >
              <div
                className={cn(
                  'h-full rounded-full bg-primary transition-[width] duration-200',
                  barWidth === null && 'w-full animate-pulse motion-reduce:animate-none',
                )}
                style={barWidth === null ? undefined : { width: `${barWidth}%` }}
              />
            </div>
            <p className="text-xs text-muted-foreground">{progressLabel}</p>
          </div>
        )}

        {status === 'error' && (
          <div className="flex flex-col gap-3">
            {error && (
              <div role="alert" className="rounded-2xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm break-words text-destructive">
                {error}
              </div>
            )}
            <div className="rounded-2xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
              <p>You can also download the installer manually from:</p>
              <p className="mt-1 font-mono break-all text-foreground select-all">{RELEASES_URL}</p>
            </div>
          </div>
        )}

        {!busy && (
          <DialogFooter>
            {status === 'available' && (
              <>
                <Button variant="outline" onClick={onClose}>Later</Button>
                <Button onClick={onUpdate}>
                  <Download data-icon="inline-start" />
                  Download &amp; install
                </Button>
              </>
            )}
            {status === 'checking' && (
              <Button variant="outline" onClick={onClose}>Cancel</Button>
            )}
            {status === 'restarting' && (
              <>
                <Button variant="outline" onClick={onClose}>Restart later</Button>
                <Button onClick={onRestart}>
                  <RotateCw data-icon="inline-start" />
                  Restart now
                </Button>
              </>
            )}
            {status === 'uptodate' && (
              <Button onClick={onClose}>Close</Button>
            )}
            {status === 'error' && (
              <>
                <Button variant="outline" onClick={onClose}>Close</Button>
                <Button onClick={onRetry}>
                  <RefreshCw data-icon="inline-start" />
                  Try again
                </Button>
              </>
            )}
            {status === 'idle' && (
              <>
                <Button variant="outline" onClick={onClose}>Close</Button>
                <Button onClick={onRetry}>Check for updates</Button>
              </>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}

export default UpdateDialog
