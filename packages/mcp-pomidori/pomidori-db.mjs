// Local SQLite access shared by the MCP server and its tests.
// Mirrors TaskProvider's writes so rows sync like any in-app task (is_synced = 0).
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const APP_ID = 'com.pomidori-clock.dev';
const DEFAULT_CATEGORY_COLOR = '#3A34EB';

export function defaultDbPath(env = process.env, platform = process.platform, home = os.homedir()) {
  if (env.POMIDORI_DB) return env.POMIDORI_DB;
  const dbFile = 'pomidori_clock_local.db';
  if (platform === 'win32') {
    return path.join(env.APPDATA ?? path.join(home, 'AppData', 'Roaming'), APP_ID, dbFile);
  }
  if (platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', APP_ID, dbFile);
  }
  return path.join(env.XDG_CONFIG_HOME ?? path.join(home, '.config'), APP_ID, dbFile);
}

export function openDb(dbPath = defaultDbPath()) {
  if (!existsSync(dbPath)) {
    throw new Error(`Local database not found at ${dbPath}. Launch Pomidori Clock at least once, or set POMIDORI_DB.`);
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout = 3000');
  db.exec('PRAGMA foreign_keys = ON');
  return db;
}

export function activeUserId(db) {
  const row = db.prepare('SELECT active_user_id FROM AppState WHERE id = 1').get();
  if (!row?.active_user_id) {
    throw new Error('No active user in Pomidori Clock. Open the app and sign in or continue as guest first.');
  }
  return row.active_user_id;
}

export function listTasks(db, { includeCompleted = false } = {}) {
  const userId = activeUserId(db);
  const rows = db
    .prepare(
      `SELECT id, title, description, n_pomodoros, completed_pomodoros, is_completed, created_at
       FROM "Task"
       WHERE user_id = ? AND deleted_at IS NULL ${includeCompleted ? '' : 'AND is_completed = 0'}
       ORDER BY created_at`,
    )
    .all(userId);
  const links = db
    .prepare(
      `SELECT tc.task_id, c.name
       FROM "TaskCategory" tc
       JOIN "Category" c ON c.id = tc.category_id
       JOIN "Task" t ON t.id = tc.task_id
       WHERE t.user_id = ? AND tc.deleted_at IS NULL AND c.deleted_at IS NULL
       ORDER BY c.name`,
    )
    .all(userId);
  const categoriesByTask = new Map();
  for (const link of links) {
    const names = categoriesByTask.get(link.task_id) ?? [];
    names.push(link.name);
    categoriesByTask.set(link.task_id, names);
  }
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    n_pomodoros: row.n_pomodoros,
    completed_pomodoros: row.completed_pomodoros,
    is_completed: Boolean(row.is_completed),
    created_at: row.created_at,
    categories: categoriesByTask.get(row.id) ?? [],
  }));
}

export function listCategories(db) {
  const userId = activeUserId(db);
  return db
    .prepare('SELECT id, name, color FROM "Category" WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at')
    .all(userId);
}

export function createTasks(db, inputs) {
  if (!Array.isArray(inputs) || inputs.length === 0) {
    throw new Error('tasks must be a non-empty array');
  }
  const userId = activeUserId(db);
  const now = new Date().toISOString();
  const categoriesByName = new Map(listCategories(db).map((category) => [category.name.toLowerCase(), category]));
  const created = [];

  db.exec('BEGIN');
  try {
    for (const input of inputs) {
      const title = typeof input?.title === 'string' ? input.title.trim() : '';
      if (!title) throw new Error('Every task needs a non-empty title');
      const description = typeof input.description === 'string' && input.description.trim() ? input.description.trim() : null;
      const nPomodoros = Number.isFinite(input.n_pomodoros) ? Math.max(1, Math.floor(input.n_pomodoros)) : 1;
      const id = randomUUID();
      db.prepare(
        `INSERT INTO "Task" ("id", "user_id", "title", "description", "n_pomodoros", "completed_pomodoros", "is_completed", "updated_at", "created_at", "deleted_at", "is_synced")
         VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, NULL, 0)`,
      ).run(id, userId, title, description, nPomodoros, now, now);

      const categories = [];
      const seen = new Set();
      for (const rawName of Array.isArray(input.categories) ? input.categories : []) {
        const name = typeof rawName === 'string' ? rawName.trim() : '';
        const key = name.toLowerCase();
        if (!name || seen.has(key)) continue;
        seen.add(key);

        let category = categoriesByName.get(key);
        if (!category) {
          category = { id: randomUUID(), name, color: DEFAULT_CATEGORY_COLOR };
          db.prepare(
            `INSERT INTO "Category" ("id", "user_id", "name", "color", "updated_at", "created_at", "deleted_at", "is_synced")
             VALUES (?, ?, ?, ?, ?, ?, NULL, 0)`,
          ).run(category.id, userId, category.name, category.color, now, now);
          categoriesByName.set(key, category);
        }
        db.prepare(
          `INSERT INTO "TaskCategory" ("id", "user_id", "task_id", "category_id", "created_at", "updated_at", "deleted_at", "is_synced")
           VALUES (?, ?, ?, ?, ?, ?, NULL, 0)
           ON CONFLICT ("task_id", "category_id") DO UPDATE SET
             "deleted_at" = NULL,
             "updated_at" = excluded."updated_at",
             "is_synced" = 0`,
        ).run(randomUUID(), userId, id, category.id, now, now);
        categories.push(category.name);
      }
      created.push({ id, title, description, n_pomodoros: nPomodoros, categories });
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return created;
}
