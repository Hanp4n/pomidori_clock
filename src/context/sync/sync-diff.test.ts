import { describe, expect, it } from 'vitest';
import { diff, isNewer, toMs } from './sync-diff';

const row = (
  id: string,
  updated_at: string,
  is_synced: 1 | 0 = 1,
  deleted_at: string | null = null,
) => ({ id, updated_at, is_synced, deleted_at });

describe('isNewer', () => {
  it('compares sqlite and ISO timestamps by value, not by string order', () => {
    expect(isNewer('2026-01-02T00:00:00.000Z', '2026-01-01 23:00:00')).toBe(true);
    expect(isNewer('2026-01-01 23:00:00', '2026-01-02T00:00:00.000Z')).toBe(false);
  });

  it('treats a missing timestamp as oldest', () => {
    expect(toMs(null)).toBe(0);
    expect(isNewer('2026-01-01 00:00:00', null)).toBe(true);
  });
});

describe('diff', () => {
  it('pushes a locally newer row', () => {
    const local = [row('a', '2026-01-02T00:00:00.000Z', 0)];
    const remote = [row('a', '2026-01-01T00:00:00.000Z')];
    expect(diff(local, remote)).toEqual({ toPush: local, toApply: [] });
  });

  it('applies a remotely newer row', () => {
    const local = [row('a', '2026-01-01T00:00:00.000Z', 0)];
    const remote = [row('a', '2026-01-02T00:00:00.000Z')];
    expect(diff(local, remote)).toEqual({ toPush: [], toApply: remote });
  });

  it('does nothing when both sides agree', () => {
    const ts = '2026-01-01T00:00:00.000Z';
    expect(diff([row('a', ts, 1)], [row('a', ts)])).toEqual({ toPush: [], toApply: [] });
  });

  it('re-pushes a confirmed-equal row that was never marked synced', () => {
    const ts = '2026-01-01T00:00:00.000Z';
    const local = [row('a', ts, 0)];
    expect(diff(local, [row('a', ts)])).toEqual({ toPush: local, toApply: [] });
  });

  it('pushes rows missing remotely and applies rows missing locally', () => {
    const onlyLocal = [row('a', '2026-01-01T00:00:00.000Z', 0)];
    const onlyRemote = [row('b', '2026-01-01T00:00:00.000Z')];
    expect(diff(onlyLocal, onlyRemote)).toEqual({ toPush: onlyLocal, toApply: onlyRemote });
  });

  it('treats a tombstone as a normal newer row in both directions', () => {
    const deleted = row('a', '2026-01-02T00:00:00.000Z', 0, '2026-01-02T00:00:00.000Z');
    const alive = row('a', '2026-01-01T00:00:00.000Z');
    expect(diff([alive], [deleted])).toEqual({ toPush: [], toApply: [deleted] });
    expect(diff([deleted], [alive])).toEqual({ toPush: [deleted], toApply: [] });
  });
});
