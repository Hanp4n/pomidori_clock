export type PomodoroPreset = {
  id: string;
  name: string;
  focus_time: number;
  short_break_time: number;
  long_break_time: number;
  long_break_count: number;
};

export type PomodoroPresetInput = Omit<PomodoroPreset, 'id'>;

export const MAX_TIMER_MINUTES = 180;

// Empty or invalid fields fall back to 1 on save.
export const clampTimerMinutes = (value: number | null | undefined, fallback = 1) =>
  Math.min(MAX_TIMER_MINUTES, Math.max(1, Math.round(
    value !== null && value !== undefined && Number.isFinite(value) ? value : fallback,
  )));

const sanitize = (input: PomodoroPresetInput, fallbackName: string) => ({
  name: input.name.trim() || fallbackName,
  focus_time: clampTimerMinutes(input.focus_time),
  short_break_time: clampTimerMinutes(input.short_break_time),
  long_break_time: clampTimerMinutes(input.long_break_time),
  long_break_count: clampTimerMinutes(input.long_break_count),
});

export function makePreset(
  input: PomodoroPresetInput,
  id: string = crypto.randomUUID(),
): PomodoroPreset {
  return { id, ...sanitize(input, 'Untitled') };
}

export function presetTimes(preset: PomodoroPreset) {
  return {
    focus_time: preset.focus_time,
    short_break_time: preset.short_break_time,
    long_break_time: preset.long_break_time,
    long_break_count: preset.long_break_count,
  };
}

export function parsePresets(raw: string | null | undefined): PomodoroPreset[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const row = item as Record<string, unknown>;
      const numbers = [row.focus_time, row.short_break_time, row.long_break_time, row.long_break_count];
      if (
        typeof row.id !== 'string' || !row.id
        || typeof row.name !== 'string' || !row.name.trim()
        || numbers.some(number => typeof number !== 'number' || !Number.isFinite(number))
      ) {
        return [];
      }
      return [{
        id: row.id,
        name: row.name.trim(),
        focus_time: row.focus_time as number,
        short_break_time: row.short_break_time as number,
        long_break_time: row.long_break_time as number,
        long_break_count: row.long_break_count as number,
      }];
    });
  } catch {
    return [];
  }
}

export const serializePresets = (presets: PomodoroPreset[]) => JSON.stringify(presets);

type PresetConfig = {
  presets: string;
  active_preset_id: string | null;
  focus_time: number;
  short_break_time: number;
  long_break_time: number;
  long_break_count: number;
};

/** Seeds a Default preset for legacy rows and repairs a missing active id. */
export function ensurePresets(config: PresetConfig) {
  const parsed = parsePresets(config.presets);
  if (parsed.length === 0) {
    const preset = makePreset({
      name: 'Default',
      focus_time: config.focus_time,
      short_break_time: config.short_break_time,
      long_break_time: config.long_break_time,
      long_break_count: config.long_break_count,
    });
    return { presets: [preset], activePresetId: preset.id, changed: true };
  }
  const activePresetId = parsed.some(preset => preset.id === config.active_preset_id)
    ? config.active_preset_id!
    : parsed[0].id;
  return {
    presets: parsed,
    activePresetId,
    changed: activePresetId !== config.active_preset_id || serializePresets(parsed) !== config.presets,
  };
}

export const findActivePreset = (
  presets: PomodoroPreset[],
  activePresetId: string | null,
) => presets.find(preset => preset.id === activePresetId) ?? presets[0] ?? null;

export function addPreset(
  presets: PomodoroPreset[],
  input: PomodoroPresetInput,
  id: string = crypto.randomUUID(),
): { presets: PomodoroPreset[]; preset: PomodoroPreset } {
  const preset = makePreset(input, id);
  return { presets: [...presets, preset], preset };
}

export function updatePreset(
  presets: PomodoroPreset[],
  id: string,
  input: PomodoroPresetInput,
): PomodoroPreset[] {
  const existing = presets.find(preset => preset.id === id);
  if (!existing) return presets;
  return presets.map(preset =>
    preset.id === id ? { id, ...sanitize(input, existing.name) } : preset,
  );
}

/** Never removes the last preset; deleting the active one falls back to the first left. */
export function deletePreset(
  presets: PomodoroPreset[],
  activePresetId: string | null,
  id: string,
): { presets: PomodoroPreset[]; activePresetId: string | null } {
  if (presets.length <= 1 || !presets.some(preset => preset.id === id)) {
    return { presets, activePresetId };
  }
  const next = presets.filter(preset => preset.id !== id);
  return {
    presets: next,
    activePresetId: next.some(preset => preset.id === activePresetId) ? activePresetId : next[0].id,
  };
}
