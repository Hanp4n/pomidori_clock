import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import { activeUserId, createTasks, listCategories, listTasks, openDb } from './pomidori-db.mjs';

const migrationsDir = path.resolve(import.meta.dirname, '../../src/db/migrations/sqlite');
let tmpDir;
let db;
const userId = '11111111-1111-1111-1111-111111111111';

beforeEach(() => {
  tmpDir = mkdtempSync(path.join(os.tmpdir(), 'pomidori-mcp-'));
  const dbPath = path.join(tmpDir, 'pomidori_clock_local.db');
  const setup = new DatabaseSync(dbPath);
  setup.exec('PRAGMA foreign_keys = ON');
  for (const file of readdirSync(migrationsDir).sort()) {
    setup.exec(readFileSync(path.join(migrationsDir, file), 'utf8'));
  }
  setup.close();
  db = openDb(dbPath);
  db.prepare('INSERT INTO "User" ("id", "username", "email", "is_guest", "created_at") VALUES (?, ?, ?, 0, ?)').run(
    userId,
    'diego',
    'diego@example.com',
    new Date().toISOString(),
  );
  db.prepare('UPDATE "AppState" SET active_user_id = ? WHERE id = 1').run(userId);
});

afterEach(() => {
  db?.close();
  rmSync(tmpDir, { recursive: true, force: true });
});

describe('pomidori MCP database helpers', () => {
  it('creates tasks as unsynced rows for the active user and lists them', () => {
    db.prepare(
      'INSERT INTO "Category" ("id", "user_id", "name", "color", "updated_at", "created_at", "deleted_at", "is_synced") VALUES (?, ?, ?, ?, ?, ?, NULL, 1)',
    ).run('cat-existing', userId, 'Backend', '#123456', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');

    const created = createTasks(db, [
      { title: 'Add meeting import', description: ' From transcript ', n_pomodoros: 2, categories: ['backend', 'New Tag'] },
    ]);

    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ title: 'Add meeting import', description: 'From transcript', n_pomodoros: 2 });
    expect(created[0].categories).toEqual(['Backend', 'New Tag']);

    const taskRow = db.prepare('SELECT * FROM "Task" WHERE id = ?').get(created[0].id);
    expect(taskRow).toMatchObject({ user_id: userId, is_synced: 0, is_completed: 0, deleted_at: null });

    const categories = listCategories(db);
    expect(categories.map((c) => c.name).sort()).toEqual(['Backend', 'New Tag']);
    const newCategory = categories.find((c) => c.name === 'New Tag');
    expect(newCategory.color).toBe('#3A34EB');

    const links = db.prepare('SELECT * FROM "TaskCategory" WHERE task_id = ?').all(created[0].id);
    expect(links).toHaveLength(2);
    expect(links.every((link) => link.is_synced === 0 && link.user_id === userId)).toBe(true);

    expect(listTasks(db)).toEqual([
      {
        id: created[0].id,
        title: 'Add meeting import',
        description: 'From transcript',
        n_pomodoros: 2,
        completed_pomodoros: 0,
        is_completed: false,
        created_at: expect.any(String),
        categories: ['Backend', 'New Tag'],
      },
    ]);
  });

  it('rejects bad input and missing active user', () => {
    expect(() => createTasks(db, [{ title: '   ' }])).toThrow(/non-empty title/);
    expect(() => createTasks(db, [])).toThrow(/non-empty array/);
    expect(listTasks(db)).toEqual([]);

    db.prepare('UPDATE "AppState" SET active_user_id = NULL WHERE id = 1').run();
    expect(() => activeUserId(db)).toThrow(/No active user/);
    expect(() => createTasks(db, [{ title: 'x' }])).toThrow(/No active user/);
  });
});
