// Pure sync comparison helpers — no Tauri / Supabase imports, so they can be
// unit tested. sync-data.ts does the I/O around these.

export interface SyncableRegistry {
  id: string;
  updated_at: string | null;
  deleted_at?: string | null;
  is_synced?: boolean | number;

  [key: string]: unknown;
}

// Timestamps arrive in three shapes: sqlite naive "YYYY-MM-DD HH:MM:SS",
// JS ".000Z" and Postgres "+00:00" — raw string comparison ranks them
// inconsistently, so parse before comparing. Naive strings are UTC by convention.
export function toMs(ts: string | null | undefined): number {
  if (!ts) return 0;
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:/.test(ts) ? `${ts.replace(' ', 'T')}Z` : ts;
  return Date.parse(iso) || 0;
}

/** true when `a` is strictly newer than `b`, format-independent */
export function isNewer(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  return toMs(a) > toMs(b);
}

/**
 * Splits two versions of a table into what still has to travel each way.
 *
 * - remote newer or absent locally  -> toApply (pull writes it locally)
 * - local newer, or not yet confirmed (`is_synced = 0`) -> toPush
 * - same timestamp and already confirmed -> nothing (already agreed)
 *
 * Tombstones are ordinary rows: they carry `updated_at`, so they win or lose
 * last-write-wins like any other edit.
 */
export function diff<T extends SyncableRegistry>(
  local: T[],
  remote: T[],
): { toPush: T[]; toApply: T[] } {
  const localById = new Map(local.map((row) => [row.id, row]));
  const remoteIds = new Set(remote.map((row) => row.id));
  const toPush: T[] = [];
  const toApply: T[] = [];

  for (const remoteRow of remote) {
    const localRow = localById.get(remoteRow.id);
    if (!localRow) {
      toApply.push(remoteRow);
      continue;
    }
    if (isNewer(remoteRow.updated_at, localRow.updated_at)) {
      toApply.push(remoteRow);
    } else if (!localRow.is_synced || isNewer(localRow.updated_at, remoteRow.updated_at)) {
      toPush.push(localRow);
    }
  }

  for (const localRow of local) {
    if (!remoteIds.has(localRow.id)) toPush.push(localRow);
  }

  return { toPush, toApply };
}
