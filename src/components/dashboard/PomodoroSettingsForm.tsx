import { useState } from 'react'
import { ChevronDown, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { usePomodoroConfig } from '@/context/pomodoro-config/PomodoroConfigHook'
import type { LocalPomodoroConfig } from '@/db/schema.sqlite'

type Draft = {
  focus_auto: boolean
  break_auto: boolean
  sound_enabled: boolean
  restart_on_task_switch: boolean
}

const AUTO_FIELDS = [
  { key: 'focus_auto', label: 'Auto-start pomodoros' },
  { key: 'break_auto', label: 'Auto-start breaks' },
  { key: 'sound_enabled', label: 'Play finish sound' },
  { key: 'restart_on_task_switch', label: 'Restart timer on task switch' },
] as const

const draftFromConfig = (config: LocalPomodoroConfig | null): Draft => config
  ? {
      focus_auto: config.focus_auto === 1,
      break_auto: config.break_auto === 1,
      sound_enabled: config.sound_enabled === 1,
      restart_on_task_switch: config.restart_on_task_switch === 1,
    }
  : { focus_auto: false, break_auto: false, sound_enabled: false, restart_on_task_switch: true }

const PomodoroSettingsForm = ({
  onOpenPresets,
}: {
  onOpenPresets: (mode: 'manage' | 'create') => void
}) => {
  const { config, activePreset, updateConfig } = usePomodoroConfig()

  // The popover remounts on every open, so seed straight from the live row.
  const [draft, setDraft] = useState<Draft>(() => draftFromConfig(config))
  const [seededFrom, setSeededFrom] = useState(config)

  // Nothing renders until the real row is loaded — the form never invents defaults.
  if (!config) return null

  if (config !== seededFrom) {
    // Re-seed the draft whenever the provider hands us a new config object
    // (initial load, remote sync) — the React-endorsed adjust-during-render pattern.
    setSeededFrom(config)
    setDraft(draftFromConfig(config))
  }

  const isDirty =
    draft.focus_auto !== (config.focus_auto === 1) ||
    draft.break_auto !== (config.break_auto === 1) ||
    draft.sound_enabled !== (config.sound_enabled === 1) ||
    draft.restart_on_task_switch !== (config.restart_on_task_switch === 1)

  const save = () => {
    updateConfig({
      focus_auto: draft.focus_auto ? 1 : 0,
      break_auto: draft.break_auto ? 1 : 0,
      sound_enabled: draft.sound_enabled ? 1 : 0,
      restart_on_task_switch: draft.restart_on_task_switch ? 1 : 0,
    })
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">Pomodoro</p>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          className="min-w-0 flex-1 justify-between"
          aria-haspopup="dialog"
          aria-label={`Manage pomodoro presets. Current preset: ${activePreset?.name ?? 'None'}`}
          onClick={() => onOpenPresets('manage')}
        >
          <span className="truncate">{activePreset?.name ?? 'Presets'}</span>
          <ChevronDown className="text-muted-foreground" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="New preset"
          aria-haspopup="dialog"
          onClick={() => onOpenPresets('create')}
        >
          <Plus />
        </Button>
      </div>
      <div className="flex flex-col gap-2">
        {AUTO_FIELDS.map(({ key, label }) => (
          <div key={key} className="flex items-center justify-between gap-2">
            <Label htmlFor={`pomodoro-${key}`} className="text-sm font-normal">{label}</Label>
            <Switch
              id={`pomodoro-${key}`}
              checked={draft[key]}
              onCheckedChange={checked => setDraft(prev => ({ ...prev, [key]: checked }))}
            />
          </div>
        ))}
      </div>
      <Button variant="outline" className="justify-start" disabled={!isDirty} onClick={save}>
        Save changes
      </Button>
    </div>
  )
}

export default PomodoroSettingsForm
