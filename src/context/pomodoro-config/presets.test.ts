import { describe, expect, it } from 'vitest';
import {
  addPreset,
  deletePreset,
  ensurePresets,
  findActivePreset,
  makePreset,
  parsePresets,
  serializePresets,
  updatePreset,
  type PomodoroPreset,
} from './presets';

const base = {
  focus_time: 52,
  short_break_time: 17,
  long_break_time: 20,
  long_break_count: 4,
};

const preset = (overrides: Partial<PomodoroPreset> = {}): PomodoroPreset => ({
  id: 'p1',
  name: 'Classic',
  ...base,
  ...overrides,
});

describe('pomodoro presets', () => {
  it('round-trips presets and ignores malformed rows', () => {
    const list = [preset(), preset({ id: 'p2', name: 'Sprint', focus_time: 25 })];
    expect(parsePresets(serializePresets(list))).toEqual(list);
    expect(parsePresets('not json')).toEqual([]);
    expect(parsePresets(JSON.stringify([{ id: 'p1', name: '' }, null]))).toEqual([]);
  });

  it('seeds Default from the current config when no presets exist', () => {
    const result = ensurePresets({ ...base, presets: '[]', active_preset_id: null });
    expect(result.presets).toHaveLength(1);
    expect(result.presets[0]).toMatchObject({ name: 'Default', ...base });
    expect(result.activePresetId).toBe(result.presets[0].id);
    expect(result.changed).toBe(true);
  });

  it('repairs a missing active id without creating another preset', () => {
    const existing = preset();
    const result = ensurePresets({
      ...base,
      presets: serializePresets([existing]),
      active_preset_id: 'missing',
    });
    expect(result.presets).toEqual([existing]);
    expect(result.activePresetId).toBe(existing.id);
  });

  it('trims names and clamps values on create and update', () => {
    const added = addPreset([], { name: '  Sprint  ', focus_time: 0, short_break_time: 999, long_break_time: 5.4, long_break_count: 3 }, 'new');
    expect(added.preset).toEqual({
      id: 'new',
      name: 'Sprint',
      focus_time: 1,
      short_break_time: 180,
      long_break_time: 5,
      long_break_count: 3,
    });

    const updated = updatePreset([preset()], 'p1', { name: '  ', ...base, focus_time: 25 });
    expect(updated[0]).toMatchObject({ name: 'Classic', focus_time: 25 });
  });

  it('never removes the last preset', () => {
    const only = [preset()];
    const result = deletePreset(only, 'p1', 'p1');
    expect(result.presets).toEqual(only);
    expect(result.activePresetId).toBe('p1');
  });

  it('falls back to another preset when deleting the active one', () => {
    const list = [preset(), preset({ id: 'p2', name: 'Sprint' })];
    const deletingActive = deletePreset(list, 'p1', 'p1');
    expect(deletingActive.presets.map(item => item.id)).toEqual(['p2']);
    expect(deletingActive.activePresetId).toBe('p2');

    const deletingInactive = deletePreset(list, 'p1', 'p2');
    expect(deletingInactive.activePresetId).toBe('p1');
  });

  it('finds the active preset even when the pointer is stale', () => {
    const list = [preset(), preset({ id: 'p2' })];
    expect(findActivePreset(list, 'p2')?.id).toBe('p2');
    expect(findActivePreset(list, 'gone')?.id).toBe('p1');
    expect(findActivePreset([], null)).toBeNull();
  });

  it('keeps generated preset ids unique', () => {
    expect(makePreset({ name: 'A', ...base }).id).not.toBe(makePreset({ name: 'B', ...base }).id);
  });
});
