import { useState } from 'react'
import { BookOpen, ChartNoAxesColumn, CircleArrowUp, Cloud, LogOut, Moon, Power, RefreshCw, RotateCw, Settings, Smartphone, Sun, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/hooks/useTheme'
import { useUpdater } from '@/hooks/useUpdater'
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import NotificationsBell from '@/components/notifications/NotificationsBell'
import UpdateDialog from '@/components/updates/UpdateDialog'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/context/auth/AuthHook'
import { useIsOnline } from '@/context/connectivity/ConnectivityHook'
import PomodoroSettingsForm from './PomodoroSettingsForm'
import PomodoroPresetsDialog from './PomodoroPresetsDialog'

export type AppSection = 'pomodoro' | 'metrics' | 'social'

interface AppNavbarProps {
  running?: boolean
  pauseTimer?: () => void
  active?: AppSection
  onNavigate?: (section: AppSection) => void
}

const AppNavbar = ({ running = false, pauseTimer, active = 'pomodoro', onNavigate }: AppNavbarProps) => {
  const navigate = useNavigate()
  const { user, status: authStatus, signOut, exit } = useAuth()
  const isOnline = useIsOnline()
  const { dark, toggle: toggleTheme } = useTheme()
  const [configOpen, setConfigOpen] = useState(false)
  const [presetsDialog, setPresetsDialog] = useState({ open: false, startInCreate: false })
  const openPresets = (mode: 'manage' | 'create') => {
    setConfigOpen(false)
    setPresetsDialog({ open: true, startInCreate: mode === 'create' })
  }
  const updater = useUpdater({ pauseTimer })
  const pendingUpdate = updater.update
  const showUpdateButton =
    pendingUpdate !== null && updater.status !== 'downloading' && updater.status !== 'installing'

  const name = user ? user.username || user.email || 'Account' : 'Guest'
  const email = user?.email ?? null
  const initial = (name[0] ?? 'P').toUpperCase()

  const handleSignOut = async () => {
    await signOut()
    navigate('/', { replace: true })
  }

  const handleExit = async () => {
    await exit()
    navigate('/', { replace: true })
  }

  const navTabClass =
    'flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40'

  return (
    <>
      <header className="sa-top sticky top-0 z-40 border-b border-border/70 bg-background/80 backdrop-blur-md">
        <nav aria-label="Main" className="relative mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          {/* Account */}
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Account settings"
                className="flex min-w-0 items-center gap-2.5 rounded-xl py-1 pl-1 pr-3 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                  {initial}
                </span>
                <span className="hidden min-w-0 items-center gap-2 sm:flex">
                  <span className="truncate text-sm font-semibold">{name}</span>
                  <span
                    aria-hidden="true"
                    title={running ? 'Session running' : undefined}
                    className={`size-2 shrink-0 rounded-full bg-primary transition-opacity ${running ? 'animate-pulse opacity-100 motion-reduce:animate-none motion-reduce:opacity-60' : 'opacity-0'}`}
                  />
                </span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-64 gap-3">
              <PopoverHeader>
                <PopoverTitle>{name}</PopoverTitle>
                <p className="text-muted-foreground">
                  {authStatus === 'guest'
                    ? 'Working locally — progress stays on this device.'
                    : email ?? 'Signed in'}
                </p>
              </PopoverHeader>
              <div className="flex flex-col gap-1">
                {authStatus !== 'guest' && (
                  <Button variant="ghost" className="justify-start" onClick={handleSignOut}>
                    <LogOut data-icon="inline-start" />
                    Sign out
                  </Button>
                )}
                <Button variant="ghost" className="justify-start" onClick={handleExit}>
                  <Power data-icon="inline-start" />
                  Exit
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          {/* Sections — desktop tabs */}
          <div className="absolute left-1/2 hidden -translate-x-1/2 items-center gap-1.5 lg:flex">
            <div className="flex items-center gap-0.5 rounded-xl border border-border bg-card p-1 shadow-sm">
              <button
                type="button"
                aria-current={active === 'pomodoro' ? 'page' : undefined}
                onClick={() => onNavigate?.('pomodoro')}
                className={`${navTabClass} ${active === 'pomodoro' ? 'bg-foreground text-background hover:bg-foreground/90' : ''}`}
              >
                <BookOpen className="size-4" />
                Pomodoro
              </button>
              <button
                type="button"
                aria-current={active === 'metrics' ? 'page' : undefined}
                onClick={() => onNavigate?.('metrics')}
                className={`${navTabClass} ${active === 'metrics' ? 'bg-foreground text-background hover:bg-foreground/90' : ''}`}
              >
                <ChartNoAxesColumn className="size-4" />
                Metrics
              </button>
              <button
                type="button"
                aria-current={active === 'social' ? 'page' : undefined}
                onClick={() => onNavigate?.('social')}
                className={`${navTabClass} ${active === 'social' ? 'bg-foreground text-background hover:bg-foreground/90' : ''}`}
              >
                <Users className="size-4" />
                Social
              </button>
            </div>
          </div>

          {/* Devices + Online — mobile only */}
          <div className="flex items-center gap-1 lg:hidden">
            <button type="button" disabled title="Devices coming later" className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40">
              <Smartphone className="size-4" />
            </button>
            {!user?.is_guest && (
              <span
                className={`size-2 rounded-full ${isOnline ? 'bg-success' : 'bg-muted-foreground/50'}`}
                title={isOnline ? 'Connected to Supabase' : 'Working offline'}
              />
            )}
          </div>

          {/* Status & configuration */}
          <div className="ml-auto flex items-center gap-1">
            {!user?.is_guest &&
            <span
              className="mr-1 hidden h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium shadow-sm lg:flex"
              title={isOnline ? 'Connected to Supabase' : 'Working offline'}
            >
              <span aria-hidden="true" className={`size-1.5 rounded-full ${isOnline ? 'bg-success' : 'bg-muted-foreground/50'}`} />
              <Cloud className="size-3.5 text-muted-foreground" />
              {isOnline ? 'Online' : 'Offline'}
            </span>
            }
            {showUpdateButton && pendingUpdate && (
              <Button
                size="sm"
                className="mr-0.5"
                onClick={updater.openDialog}
                title={updater.status === 'restarting' ? 'Restart Pomidori Clock to finish updating' : `Update to v${pendingUpdate.version}`}
                aria-label={updater.status === 'restarting' ? 'Restart to finish updating Pomidori Clock' : `Update Pomidori Clock to version ${pendingUpdate.version}`}
              >
                {updater.status === 'restarting'
                  ? <RotateCw data-icon="inline-start" />
                  : <CircleArrowUp data-icon="inline-start" />}
                <span className="hidden sm:inline">
                  {updater.status === 'restarting' ? 'Restart to update' : `Update v${pendingUpdate.version}`}
                </span>
              </Button>
            )}
            <NotificationsBell />
            <Popover open={configOpen} onOpenChange={open => { setConfigOpen(open); if (open && running && pauseTimer) pauseTimer() }}>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Configuration">
                  <Settings />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-64 gap-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Configuration</p>
                <Button variant="ghost" className="justify-start" onClick={toggleTheme}>
                  {dark ? <Sun data-icon="inline-start" /> : <Moon data-icon="inline-start" />}
                  {dark ? 'Light mode' : 'Dark mode'}
                </Button>
                <PomodoroSettingsForm onOpenPresets={openPresets} />
                {updater.supported && (
                  <>
                    <div className="-mx-1 h-px bg-border" aria-hidden="true" />
                    <Button
                      variant="ghost"
                      className="justify-start"
                      onClick={() => { setConfigOpen(false); updater.checkForUpdates() }}
                    >
                      <RefreshCw data-icon="inline-start" />
                      Check for updates
                      {updater.currentVersion && (
                        <span className="ml-auto text-xs font-normal text-muted-foreground">v{updater.currentVersion}</span>
                      )}
                    </Button>
                  </>
                )}
              </PopoverContent>
            </Popover>
          </div>
        </nav>
      </header>

      <UpdateDialog
        state={updater}
        currentVersion={updater.currentVersion}
        onClose={updater.closeDialog}
        onUpdate={() => { void updater.startUpdate() }}
        onRestart={() => { void updater.restart() }}
        onRetry={updater.retry}
      />

      <PomodoroPresetsDialog
        open={presetsDialog.open}
        startInCreate={presetsDialog.startInCreate}
        onOpenChange={open => setPresetsDialog(prev => ({ ...prev, open }))}
      />

      {/* Mobile bottom navigation */}
      <nav aria-label="Sections" className="sa-bottom fixed bottom-0 inset-x-0 z-50 border-t border-border/70 bg-background/80 backdrop-blur-md lg:hidden">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-around px-2">
          <button
            type="button"
            aria-current={active === 'pomodoro' ? 'page' : undefined}
            onClick={() => onNavigate?.('pomodoro')}
            className={`flex min-w-0 flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active === 'pomodoro' ? 'text-foreground' : 'text-muted-foreground'}`}
          >
            <BookOpen className="size-5" />
            Pomodoro
          </button>
          <button
            type="button"
            aria-current={active === 'metrics' ? 'page' : undefined}
            onClick={() => onNavigate?.('metrics')}
            className={`flex min-w-0 flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active === 'metrics' ? 'text-foreground' : 'text-muted-foreground'}`}
          >
            <ChartNoAxesColumn className="size-5" />
            Metrics
          </button>
          <button
            type="button"
            aria-current={active === 'social' ? 'page' : undefined}
            onClick={() => onNavigate?.('social')}
            className={`flex min-w-0 flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[10px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${active === 'social' ? 'text-foreground' : 'text-muted-foreground'}`}
          >
            <Users className="size-5" />
            Social
          </button>
        </div>
      </nav>
    </>
  )
}

export default AppNavbar
