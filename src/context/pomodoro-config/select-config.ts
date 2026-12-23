import type { LocalPomodoroConfig } from '@/db/schema.sqlite';
import { toMs } from '@/context/sync/sync-diff';

// Sync merges PomodoroConfig by row id, and every fresh install (or a start
// that could not reach the server) mints a new default row. Picking the newest
// row therefore picked the newest *default* and silently discarded the config
// the user had actually set. A row that was edited has updated_at later than
// its created_at; a row copied from the server keeps both equal. The 1s slack
// absorbs rows written before addConfig used one timestamp for both fields.
const EDITED_SLACK_MS = 1000;

export const pickConfigRow = (
  rows: LocalPomodoroConfig[],
): LocalPomodoroConfig | null => {
  if (rows.length === 0) return null;
  const edited = rows.filter(
    (row) => toMs(row.updated_at) - toMs(row.created_at) > EDITED_SLACK_MS,
  );
  const candidates = edited.length > 0 ? edited : rows;
  return candidates.reduce((newest, row) =>
    toMs(row.updated_at) >= toMs(newest.updated_at) ? row : newest,
  );
};
