// Pure helpers for the permanent purge of deleted rows. No Tauri / Supabase
// imports, so they can be unit tested.

import { toMs } from './sync-diff';

export type PurgeCounts = {
  tasks: number;
  links: number;
  sessions: number;
  configs: number;
};

export const EMPTY_PURGE_COUNTS: PurgeCounts = { tasks: 0, links: 0, sessions: 0, configs: 0 };

export const totalPurged = (counts: PurgeCounts): number =>
  counts.tasks + counts.links + counts.sessions + counts.configs;

/** ISO cutoff for "older than N months"; null means "everything". */
export function purgeCutoff(months: number | null, now = new Date()): string | null {
  if (months === null) return null;
  // UTC math: calendar subtraction must not shift by an hour across a DST change.
  const cutoff = new Date(now);
  const day = cutoff.getUTCDate();
  cutoff.setUTCDate(1);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  const lastDay = new Date(Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth() + 1, 0)).getUTCDate();
  cutoff.setUTCDate(Math.min(day, lastDay));
  return cutoff.toISOString();
}

export function isOlderThan(ts: string | null | undefined, cutoff: string | null): boolean {
  if (!ts) return false;
  return cutoff === null || toMs(ts) <= toMs(cutoff);
}

/**
 * Tombstones only count once they reached the server: purging an unsynced
 * tombstone would let the next pull resurrect the row.
 */
export function isTombstonePurgeable(
  row: { deleted_at?: string | null; is_synced?: boolean | number | null },
  cutoff: string | null,
): boolean {
  return row.deleted_at != null && Boolean(row.is_synced) && isOlderThan(row.deleted_at, cutoff);
}

/** Links disappear with their task, even while they are still active. */
export function isLinkPurgeable(
  row: { task_id?: string | null; deleted_at?: string | null; is_synced?: boolean | number | null },
  cutoff: string | null,
  purgedTaskIds: Set<string>,
): boolean {
  return (row.task_id != null && purgedTaskIds.has(row.task_id)) || isTombstonePurgeable(row, cutoff);
}

/** Ended sessions age out; the running one (ended_at null) never does. */
export function isSessionPurgeable(
  row: { ended_at?: string | null },
  cutoff: string | null,
): boolean {
  return row.ended_at != null && isOlderThan(row.ended_at, cutoff);
}
