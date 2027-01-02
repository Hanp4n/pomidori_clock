import { describe, expect, it } from 'vitest';
import { isLinkPurgeable, isSessionPurgeable, isTombstonePurgeable, purgeCutoff } from './purge';

describe('purgeCutoff', () => {
  it('returns null for "everything"', () => {
    expect(purgeCutoff(null)).toBeNull();
  });

  it('subtracts calendar months', () => {
    expect(purgeCutoff(1, new Date('2026-01-15T12:00:00.000Z'))).toBe('2025-12-15T12:00:00.000Z');
    expect(purgeCutoff(2, new Date('2026-01-15T12:00:00.000Z'))).toBe('2025-11-15T12:00:00.000Z');
  });

  it('clamps to the last day of a shorter month', () => {
    expect(purgeCutoff(1, new Date('2026-03-31T12:00:00.000Z'))).toBe('2026-02-28T12:00:00.000Z');
  });
});

describe('isTombstonePurgeable', () => {
  const cutoff = '2026-01-01T00:00:00.000Z';
  const old = '2025-12-01T00:00:00.000Z';
  const recent = '2026-02-01T00:00:00.000Z';

  it('requires a tombstone', () => {
    expect(isTombstonePurgeable({ deleted_at: null, is_synced: 1 }, cutoff)).toBe(false);
  });

  it('never purges an unsynced tombstone', () => {
    expect(isTombstonePurgeable({ deleted_at: old, is_synced: 0 }, cutoff)).toBe(false);
  });

  it('purges only tombstones older than the cutoff', () => {
    expect(isTombstonePurgeable({ deleted_at: old, is_synced: 1 }, cutoff)).toBe(true);
    expect(isTombstonePurgeable({ deleted_at: recent, is_synced: 1 }, cutoff)).toBe(false);
  });

  it('treats every synced tombstone as old enough with the "everything" cutoff', () => {
    expect(isTombstonePurgeable({ deleted_at: recent, is_synced: 1 }, null)).toBe(true);
  });
});

describe('isLinkPurgeable', () => {
  const cutoff = '2026-01-01T00:00:00.000Z';

  it('purges active links whose task is being purged', () => {
    expect(isLinkPurgeable({ task_id: 't1', deleted_at: null, is_synced: 1 }, cutoff, new Set(['t1']))).toBe(true);
    expect(isLinkPurgeable({ task_id: 't2', deleted_at: null, is_synced: 1 }, cutoff, new Set(['t1']))).toBe(false);
  });

  it('still purges old link tombstones on their own', () => {
    const old = '2025-12-01T00:00:00.000Z';
    expect(isLinkPurgeable({ task_id: 't2', deleted_at: old, is_synced: 1 }, cutoff, new Set())).toBe(true);
  });
});

describe('isSessionPurgeable', () => {
  const cutoff = '2026-01-01T00:00:00.000Z';

  it('never purges the running session', () => {
    expect(isSessionPurgeable({ ended_at: null }, cutoff)).toBe(false);
    expect(isSessionPurgeable({ ended_at: null }, null)).toBe(false);
  });

  it('purges ended sessions by age', () => {
    expect(isSessionPurgeable({ ended_at: '2025-12-01T00:00:00.000Z' }, cutoff)).toBe(true);
    expect(isSessionPurgeable({ ended_at: '2026-02-01T00:00:00.000Z' }, cutoff)).toBe(false);
    expect(isSessionPurgeable({ ended_at: '2026-02-01T00:00:00.000Z' }, null)).toBe(true);
  });
});
