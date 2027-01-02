import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { usePomodoroConfig } from '@/context/pomodoro-config/PomodoroConfigHook'
import {
  clampTimerMinutes,
  MAX_TIMER_MINUTES,
  type PomodoroPreset,
} from '@/context/pomodoro-config/presets'
import { cn, numberInput } from '@/lib/utils'

type View = { kind: 'list' } | { kind: 'create' } | { kind: 'edit'; presetId: string }

type PresetsDialogProps = {
  open: boolean
  startInCreate: boolean
  onOpenChange: (open: boolean) => void
}

const NUMBER_FIELDS = [
  { key: 'focus_time', label: 'Focus (min)' },
  { key: 'short_break_time', label: 'Short break (min)' },
  { key: 'long_break_time', label: 'Long break (min)' },
  { key: 'long_break_count', label: 'Long break every' },
] as const

type Draft = {
  name: string
  focus_time: number | null
  short_break_time: number | null
  long_break_time: number | null
  long_break_count: number | null
}

const presetSummary = (preset: PomodoroPreset) =>
  `${preset.focus_time}m focus · ${preset.short_break_time}m short · ${preset.long_break_time}m long · every ${preset.long_break_count}`

const PomodoroPresetsDialog = ({ open, startInCreate, onOpenChange }: PresetsDialogProps) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="sm:max-w-lg">
      {open && <PresetManager startInCreate={startInCreate} onClose={() => onOpenChange(false)} />}
    </DialogContent>
  </Dialog>
)

const PresetManager = ({
  startInCreate,
  onClose,
}: {
  startInCreate: boolean
  onClose: () => void
}) => {
  const { presets, activePresetId, activePreset, activatePreset } = usePomodoroConfig()
  const [view, setView] = useState<View>(() => startInCreate ? { kind: 'create' } : { kind: 'list' })
  const editingPreset = view.kind === 'edit'
    ? presets.find(preset => preset.id === view.presetId)
    : undefined

  if (view.kind === 'create') {
    return (
      <PresetForm
        key="new"
        preset={null}
        initial={activePreset}
        onDone={() => setView({ kind: 'list' })}
      />
    )
  }

  if (editingPreset) {
    return (
      <PresetForm
        key={editingPreset.id}
        preset={editingPreset}
        initial={editingPreset}
        onDone={() => setView({ kind: 'list' })}
      />
    )
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Pomodoro presets</DialogTitle>
        <DialogDescription>Choose a preset for the timer, or edit its name and lengths.</DialogDescription>
      </DialogHeader>

      <div className="flex max-h-[min(22rem,50vh)] flex-col gap-1 overflow-y-auto">
        {presets.map(preset => {
          const isActive = preset.id === activePresetId
          return (
            <div
              key={preset.id}
              className={cn(
                'flex items-center gap-1 rounded-2xl border py-1 pr-1 pl-1.5',
                isActive ? 'border-foreground/20 bg-muted/50' : 'border-border',
              )}
            >
              <button
                type="button"
                aria-pressed={isActive}
                onClick={() => { void activatePreset(preset.id) }}
                className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate text-sm font-medium">{preset.name}</span>
                  {isActive && (
                    <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
                      Active
                    </span>
                  )}
                </span>
                <span className="truncate text-xs text-muted-foreground">{presetSummary(preset)}</span>
              </button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Edit ${preset.name}`}
                onClick={() => setView({ kind: 'edit', presetId: preset.id })}
              >
                <Pencil />
              </Button>
            </div>
          )
        })}
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={() => setView({ kind: 'create' })}>
          <Plus data-icon="inline-start" />
          New preset
        </Button>
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </DialogFooter>
    </>
  )
}

const PresetForm = ({
  preset,
  initial,
  onDone,
}: {
  preset: PomodoroPreset | null
  initial: PomodoroPreset | null
  onDone: () => void
}) => {
  const { presets, createPreset, updatePreset, deletePreset } = usePomodoroConfig()
  const isNew = preset === null
  const [draft, setDraft] = useState<Draft>(() => ({
    name: preset?.name ?? '',
    focus_time: initial?.focus_time ?? 52,
    short_break_time: initial?.short_break_time ?? 17,
    long_break_time: initial?.long_break_time ?? 20,
    long_break_count: initial?.long_break_count ?? 4,
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const save = async () => {
    const name = draft.name.trim()
    if (!name || saving) return
    const input = {
      name,
      focus_time: clampTimerMinutes(draft.focus_time),
      short_break_time: clampTimerMinutes(draft.short_break_time),
      long_break_time: clampTimerMinutes(draft.long_break_time),
      long_break_count: clampTimerMinutes(draft.long_break_count),
    }
    setSaving(true)
    setError(null)
    try {
      if (isNew) await createPreset(input)
      else if (preset) await updatePreset(preset.id, input)
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!preset || presets.length <= 1 || saving) return
    setSaving(true)
    setError(null)
    try {
      await deletePreset(preset.id)
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setSaving(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{isNew ? 'New preset' : 'Edit preset'}</DialogTitle>
        <DialogDescription>
          {isNew
            ? 'Name the preset and set its timer lengths.'
            : 'Changes to the active preset apply to the timer immediately.'}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-3">
        <Label className="flex-col items-stretch gap-1.5">
          <span className="text-xs text-muted-foreground">Preset name</span>
          <Input
            autoFocus
            maxLength={60}
            value={draft.name}
            placeholder="e.g. Deep work"
            onChange={event => setDraft(prev => ({ ...prev, name: event.target.value }))}
          />
        </Label>
        <div className="grid grid-cols-2 gap-2">
          {NUMBER_FIELDS.map(({ key, label }) => (
            <Label key={key} className="flex-col items-stretch gap-1.5">
              <span className="text-xs text-muted-foreground">{label}</span>
              <Input
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_TIMER_MINUTES}
                value={draft[key] ?? ''}
                onChange={event => setDraft(prev => ({ ...prev, [key]: numberInput(event.target) }))}
              />
            </Label>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <DialogFooter className="sm:justify-between">
        {!isNew && presets.length > 1 ? (
          confirmDelete ? (
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground">Delete this preset?</span>
              <Button variant="destructive" size="sm" disabled={saving} onClick={() => { void remove() }}>
                Delete
              </Button>
              <Button variant="ghost" size="sm" disabled={saving} onClick={() => setConfirmDelete(false)}>
                Keep
              </Button>
            </div>
          ) : (
            <Button variant="destructive" size="sm" disabled={saving} onClick={() => setConfirmDelete(true)}>
              <Trash2 data-icon="inline-start" />
              Delete preset
            </Button>
          )
        ) : <span />}
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button variant="outline" disabled={saving} onClick={onDone}>Cancel</Button>
          <Button variant="primary" disabled={!draft.name.trim() || saving} onClick={() => { void save() }}>
            {isNew ? 'Create preset' : 'Save changes'}
          </Button>
        </div>
      </DialogFooter>
    </>
  )
}

export default PomodoroPresetsDialog
