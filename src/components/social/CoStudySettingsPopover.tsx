import { useState } from 'react'
import { Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'
import { useSocial } from '@/context/social/SocialHook'
import { numberInput } from '@/lib/utils'

const clampMinutes = (value: number | null) =>
  Math.min(180, Math.max(1, Math.round(value !== null && Number.isFinite(value) ? value : 1)))

const toMinutes = (seconds: number) => Math.max(1, Math.round(seconds / 60))

const CoStudySettingsPopover = () => {
  const { coStudySession, updateCoStudySettings } = useSocial()
  const [open, setOpen] = useState(false)
  const [focus, setFocus] = useState<number | null>(null)
  const [shortBreak, setShortBreak] = useState<number | null>(null)
  const [longBreak, setLongBreak] = useState<number | null>(null)
  const [longBreakCount, setLongBreakCount] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!coStudySession) return null

  const onOpenChange = (next: boolean) => {
    setOpen(next)
    if (next) {
      setError(null)
      setFocus(toMinutes(coStudySession.focus_time))
      setShortBreak(toMinutes(coStudySession.short_break_time))
      setLongBreak(toMinutes(coStudySession.long_break_time))
      setLongBreakCount(coStudySession.long_break_count)
    }
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      await updateCoStudySettings({
        focus_time: clampMinutes(focus) * 60,
        short_break_time: clampMinutes(shortBreak) * 60,
        long_break_time: clampMinutes(longBreak) * 60,
        long_break_count: clampMinutes(longBreakCount),
      })
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-xs" aria-label="Co-study settings" title="Co-study settings">
          <Settings />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 gap-3">
        <PopoverHeader>
          <PopoverTitle>Co-study settings</PopoverTitle>
          <p className="text-xs text-muted-foreground">Shared with everyone in the room.</p>
        </PopoverHeader>
        <div className="grid grid-cols-3 gap-2">
          <Label htmlFor="room-focus" className="flex-col items-stretch gap-1">
            <span className="text-xs text-muted-foreground">Focus (min)</span>
            <Input id="room-focus" type="number" inputMode="numeric" min={1} max={180} value={focus ?? ''} onChange={e => setFocus(numberInput(e.target))} />
          </Label>
          <Label htmlFor="room-short" className="flex-col items-stretch gap-1">
            <span className="text-xs text-muted-foreground">Short (min)</span>
            <Input id="room-short" type="number" inputMode="numeric" min={1} max={180} value={shortBreak ?? ''} onChange={e => setShortBreak(numberInput(e.target))} />
          </Label>
          <Label htmlFor="room-long" className="flex-col items-stretch gap-1">
            <span className="text-xs text-muted-foreground">Long (min)</span>
            <Input id="room-long" type="number" inputMode="numeric" min={1} max={180} value={longBreak ?? ''} onChange={e => setLongBreak(numberInput(e.target))} />
          </Label>
        </div>
        <Label htmlFor="room-long-count" className="flex-col items-stretch gap-1">
          <span className="text-xs text-muted-foreground">Long break every (sessions)</span>
          <Input id="room-long-count" type="number" inputMode="numeric" min={1} max={180} value={longBreakCount ?? ''} onChange={e => setLongBreakCount(numberInput(e.target))} />
        </Label>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <Button variant="primary" size="sm" onClick={() => { void save() }} disabled={saving}>
          {saving ? 'Saving…' : 'Save changes'}
        </Button>
      </PopoverContent>
    </Popover>
  )
}

export default CoStudySettingsPopover
