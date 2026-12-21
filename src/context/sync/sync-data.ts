import { getDb } from "@/db/db";
import { supabase } from "../../db/supabase";
import { getOperation } from "../../db/local-agnostic-operations";
import { getMapper } from "./sync-mappers";
import { diff, isNewer, type SyncableRegistry } from "./sync-diff";

export { isNewer } from "./sync-diff";

const db = getDb();
const PAGE_SIZE = 1000;
const ID_CHUNK = 200;

type Db = Awaited<ReturnType<typeof getDb>>;
// The per-table mappers are typed to their own local/remote row shapes; at the
// sync boundary every table is just "a row with id/updated_at".
type Mapper = (row: SyncableRegistry) => SyncableRegistry;

/**
 * Reads remote rows, newest first page by page (the API caps a response at
 * `max_rows`, so a single `.select('*')` silently truncates). Throws on error:
 * a failed download must never look like "the server has no rows".
 */
export async function downloadOnlineRegistries<T extends SyncableRegistry>(
  tableName: string,
  filter: { since?: string | null; ids?: string[]; userId?: string } = {},
): Promise<T[]> {
  const rows: T[] = [];

  for (let from = 0; ; from += PAGE_SIZE) {
    let query = supabase
      .schema("pomidori_clock")
      .from(tableName)
      .select("*")
      .order("updated_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (filter.userId) query = query.eq("user_id", filter.userId);
    if (filter.since) query = query.gt("updated_at", filter.since);
    if (filter.ids) query = query.in("id", filter.ids);

    const { data, error } = await query;
    if (error) throw new Error(`Error downloading ${tableName}: ${error.message}`);

    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

/**
 * Uploads the local rows that are newer than (or missing from) the server.
 * Only the remote versions of the pending ids are fetched, so a push stays
 * cheap no matter how much history the user has.
 */
export async function pushTable(
  tableName: string,
  localRegistries: SyncableRegistry[],
): Promise<void> {
  if (!db || localRegistries.length === 0) return;
  const conn = await db;
  const toRemote = getMapper(tableName, "localToRemote") as unknown as Mapper;

  const remote: SyncableRegistry[] = [];
  for (let i = 0; i < localRegistries.length; i += ID_CHUNK) {
    const ids = localRegistries.slice(i, i + ID_CHUNK).map((row) => row.id);
    remote.push(...(await downloadOnlineRegistries(tableName, { ids })));
  }

  const { toPush } = diff(localRegistries, remote);
  if (toPush.length === 0) return;

  const { error } = await supabase
    .schema("pomidori_clock")
    .from(tableName)
    .upsert(toPush.map(toRemote), { onConflict: "id" });
  if (error) throw new Error(`Error uploading ${tableName}: ${error.message}`);

  // Mark as synced only if the row is unchanged since the snapshot we uploaded,
  // so an edit landing mid-push stays is_synced = 0 and rides the next push.
  for (const row of toPush) {
    await conn.execute(
      `UPDATE "${tableName}" SET "is_synced" = 1 WHERE "id" = $1 AND "updated_at" = $2`,
      [row.id, row.updated_at],
    );
  }
}

/**
 * Applies the remote rows changed since the last pull. Deletes never happen
 * here: a deletion is a tombstone (deleted_at set), which arrives as an
 * ordinary newer row.
 */
export async function pullTable(
  tableName: string,
  userId: string,
): Promise<void> {
  if (!db) return;
  const conn = await db;
  const toLocal = getMapper(tableName, "remoteToLocal") as unknown as Mapper;

  const cursor = await readCursor(conn, tableName);
  const remote = await downloadOnlineRegistries(tableName, { since: cursor, userId });
  if (remote.length === 0) return;

  const localRows: SyncableRegistry[] = [];
  for (let i = 0; i < remote.length; i += ID_CHUNK) {
    const ids = remote.slice(i, i + ID_CHUNK).map((row) => row.id);
    const placeholders = ids.map((_, index) => `$${index + 1}`).join(", ");
    localRows.push(
      ...(await conn.select<SyncableRegistry[]>(
        `SELECT * FROM "${tableName}" WHERE "id" IN (${placeholders})`,
        ids,
      )),
    );
  }
  const localById = new Map(localRows.map((row) => [row.id, row]));

  const { toApply } = diff(localRows, remote.map(toLocal));
  for (const row of toApply) {
    const local = localById.get(row.id);
    const operation = getOperation(tableName, local ? "UPDATE" : "INSERT")(row);
    if (local) {
      // Only apply the remote row if the local row is unchanged since this
      // pull read it. An edit landing mid-pull keeps is_synced = 0 and wins
      // the next push.
      operation.values.push(local.updated_at);
      operation.sql += ` AND "updated_at" = $${operation.values.length}`;
    }
    await conn.execute(operation.sql, operation.values);
  }

  const newest = remote.reduce(
    (max, row) => (isNewer(row.updated_at, max) ? row.updated_at! : max),
    cursor ?? "",
  );
  if (newest) await writeCursor(conn, tableName, newest);
}

async function readCursor(conn: Db, tableName: string): Promise<string | null> {
  const rows = await conn.select<{ last_pulled_at: string }[]>(
    `SELECT "last_pulled_at" FROM "SyncCursor" WHERE "table_name" = $1`,
    [tableName],
  );
  return rows[0]?.last_pulled_at ?? null;
}

async function writeCursor(conn: Db, tableName: string, value: string): Promise<void> {
  await conn.execute(
    `INSERT INTO "SyncCursor" ("table_name", "last_pulled_at") VALUES ($1, $2)
     ON CONFLICT ("table_name") DO UPDATE SET "last_pulled_at" = excluded."last_pulled_at"`,
    [tableName, value],
  );
}
