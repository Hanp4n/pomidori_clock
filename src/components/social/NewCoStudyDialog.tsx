import { useState } from 'react'
import { UsersRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { usePomodoroConfig } from '@/context/pomodoro-config/PomodoroConfigHook'
import { useSocial } from '@/context/social/SocialHook'
import { numberInput } from '@/lib/utils'

// Personal config durations are stored in MINUTES; room durations are seconds.
const configMinutes = (config: { focus_time: number; short_break_time: number; long_break_time: number } | null) => ({
  focus: config?.focus_time ?? 45,
  short: config?.short_break_time ?? 5,
  long: config?.long_break_time ?? 15,
})

// Empty fields fall back to 1 minute, like the task pomodoro count.
const minutesOrOne = (value: number | null) => Math.max(1, Math.round(value ?? 1))

const NewCoStudyDialog = () => {
  const { friends, startCoStudy, onlineIds } = useSocial()
  const { config } = usePomodoroConfig()

  const [open, setOpen] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [useMySettings, setUseMySettings] = useState(true)
  const [focus, setFocus] = useState<number | null>(configMinutes(config).focus)
  const [shortBreak, setShortBreak] = useState<number | null>(configMinutes(config).short)
  const [longBreak, setLongBreak] = useState<number | null>(configMinutes(config).long)
  const [longBreakCount, setLongBreakCount] = useState<number | null>(config?.long_break_count ?? 4)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onOpenChange = (next: boolean) => {
    setOpen(next)
    if (next) {
      const minutes = configMinutes(config)
      setError(null)
      setFocus(minutes.focus)
      setShortBreak(minutes.short)
      setLongBreak(minutes.long)
      setLongBreakCount(config?.long_break_count ?? 4)
    }
  }

  const toggle = (id: string) =>
    setSelected(current => (current.includes(id) ? current.filter(item => item !== id) : [...current, id]))

  const sortedFriends = [...friends].sort((a, b) =>
    Number(onlineIds.has(b.id)) - Number(onlineIds.has(a.id)) || a.username.localeCompare(b.username),
  )

  const submit = async () => {
    setSending(true)
    setError(null)
    try {
      const times = useMySettings && config
        ? {
            focus_time: config.focus_time * 60,
            short_break_time: config.short_break_time * 60,
            long_break_time: config.long_break_time * 60,
            long_break_count: Math.max(1, Math.round(longBreakCount ?? 1)),
          }
        : {
            focus_time: minutesOrOne(focus) * 60,
            short_break_time: minutesOrOne(shortBreak) * 60,
            long_break_time: minutesOrOne(longBreak) * 60,
            long_break_count: Math.max(1, Math.round(longBreakCount ?? 1)),
          }
      await startCoStudy(selected, times)
      setSelected([])
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="primary" size="sm">
          <UsersRound data-icon="inline-start" />
          Start co-study
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Start a co-study session</DialogTitle>
          <DialogDescription>Everyone you invite shares one timer. They can join whenever they connect.</DialogDescription>
        </DialogHeader>

        <div className="flex max-h-52 flex-col gap-1 overflow-y-auto">
          {sortedFriends.length === 0 ? (
            <p className="text-sm text-muted-foreground">Add a friend first.</p>
          ) : (
            sortedFriends.map(friend => {
              const online = onlineIds.has(friend.id)
              return (
                <label
                  key={friend.id}
                  className="flex cursor-pointer items-center gap-3 rounded-2xl px-2 py-2 transition-colors hover:bg-muted/50"
                >
                  <Checkbox checked={selected.includes(friend.id)} onCheckedChange={() => toggle(friend.id)} />
                  <span className="relative flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                    {(friend.username[0] ?? '?').toUpperCase()}
                    {online && (
                      <span aria-hidden="true" className="absolute right-0 bottom-0 size-2 rounded-full border-2 border-card bg-success" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{friend.username}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{online ? 'Online' : 'Offline'}</span>
                </label>
              )
            })
          )}
        </div>

        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="use-my-settings">Use my settings</Label>
          <Switch id="use-my-settings" checked={useMySettings} onCheckedChange={setUseMySettings} />
        </div>

        {!useMySettings && (
          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="costudy-focus">Focus (min)</Label>
              <Input id="costudy-focus" type="number" min={1} value={focus ?? ''} onChange={event => setFocus(numberInput(event.target))} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="costudy-short">Short (min)</Label>
              <Input id="costudy-short" type="number" min={1} value={shortBreak ?? ''} onChange={event => setShortBreak(numberInput(event.target))} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="costudy-long">Long (min)</Label>
              <Input id="costudy-long" type="number" min={1} value={longBreak ?? ''} onChange={event => setLongBreak(numberInput(event.target))} />
            </div>
          </div>
        )}

        <div className="flex flex-col gap-1">
          <Label htmlFor="costudy-long-count">Long break every (sessions)</Label>
          <Input
            id="costudy-long-count"
            type="number"
            min={1}
            value={longBreakCount ?? ''}
            onChange={event => setLongBreakCount(numberInput(event.target))}
          />
        </div>

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button variant="primary" onClick={() => { void submit() }} disabled={selected.length === 0 || sending}>
            {sending ? 'Starting…' : `Send requests${selected.length > 0 ? ` (${selected.length})` : ''}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default NewCoStudyDialog
