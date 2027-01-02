import { describe, expect, it } from 'vitest';
import type { LocalPomodoroConfig } from '@/db/schema.sqlite';
import { pickConfigRow } from './select-config';

const row = (overrides: Partial<LocalPomodoroConfig>): LocalPomodoroConfig => ({
  id: crypto.randomUUID(),
  user_id: 'user',
  focus_time: 52,
  short_break_time: 17,
  long_break_time: 20,
  long_break_count: 4,
  focus_auto: 0,
  break_auto: 0,
  sound_enabled: 1,
  restart_on_task_switch: 0,
  presets: '[]',
  active_preset_id: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
  is_synced: 1,
  ...overrides,
});

describe('pickConfigRow', () => {
  it('returns null without rows', () => {
    expect(pickConfigRow([])).toBeNull();
  });

  it('picks the newest row when every row is an untouched default', () => {
    const older = row({
      created_at: '2026-01-02T00:00:00.000Z',
      updated_at: '2026-01-02T00:00:00.000Z',
    });
    const newer = row({
      created_at: '2026-01-03T00:00:00.000Z',
      updated_at: '2026-01-03T00:00:00.000Z',
    });
    expect(pickConfigRow([older, newer])).toBe(newer);
  });

  it('prefers an edited row over a newer auto-created default', () => {
    const edited = row({ focus_auto: 1, updated_at: '2026-01-02T00:00:00.000Z' });
    const freshDefault = row({
      created_at: '2026-02-01T00:00:00.000Z',
      updated_at: '2026-02-01T00:00:00.000Z',
    });
    expect(pickConfigRow([edited, freshDefault])).toBe(edited);
  });

  it('picks the newest edited row when several were edited', () => {
    const olderEdit = row({ updated_at: '2026-01-02T00:00:00.000Z' });
    const newerEdit = row({ updated_at: '2026-01-04T00:00:00.000Z' });
    expect(pickConfigRow([newerEdit, olderEdit])).toBe(newerEdit);
  });

  it('does not mistake a millisecond write skew for an edit', () => {
    const newerDefault = row({
      created_at: '2026-02-01T00:00:00.000Z',
      updated_at: '2026-02-01T00:00:00.001Z',
    });
    const olderEdited = row({ updated_at: '2026-01-02T00:00:00.000Z' });
    expect(pickConfigRow([olderEdited, newerDefault])).toBe(olderEdited);
  });
});
