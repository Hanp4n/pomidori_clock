import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { LocalTask } from '@/db/schema.sqlite';
import type { Tag } from '@/components/tasks/TagSelector';
import { useDb } from '../db/DbHook';
import { useAuth } from '../auth/AuthHook';
import { useSync } from '../sync/SyncHook';
import { createTask as createTaskOp, updateTask as updateTaskOp, getOperation, type OperationType } from '@/db/local-agnostic-operations';
import { notifyLocalChange } from '../sync/sync-bus';
import { TaskContext, type NewTaskInput } from './TaskContext';
import { shouldUnlinkTaskSessions } from './task-undo';

const TASK_COLUMNS = 'id, title, description, n_pomodoros as n_pomodoros, user_id, completed_pomodoros, is_completed, created_at, updated_at, deleted_at, is_synced';

export function TaskProvider({ children }: { children: React.ReactNode }) {
  const db = useDb();
  const { user, localUserId, status: authStatus } = useAuth();
  const { sync, remoteChanges, setRemoteChanges, notifyRemoteChange } = useSync();
  const [tasks, setTasks] = useState<LocalTask[]>([]);
  const [taskTags, setTaskTags] = useState<Record<string, Tag[]>>({});
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);

  const filteredTasks = useMemo(() => {
    if (selectedTagIds.length === 0) return tasks;
    return tasks.filter(t => {
      const tags = taskTags[t.id] ?? [];
      return tags.some(tag => selectedTagIds.includes(tag.id));
    });
  }, [tasks, taskTags, selectedTagIds]);

  const fetchTasks = useCallback(async (): Promise<LocalTask[]> => {
    if (!db || !user) return [];
    return await db.select<LocalTask[]>(`SELECT ${TASK_COLUMNS} FROM Task WHERE user_id = $1 ORDER BY created_at`, [user.id]);
  }, [db, user]);

  const fetchTaskTags = useCallback(async (): Promise<Record<string, Tag[]>> => {
    if (!db) return {};
    const rows = await db.select<{ task_id: string; id: string; name: string; color: string }[]>(
      `SELECT c.id, c.name, c.color, tc.task_id
       FROM TaskCategory tc
       JOIN Category c ON c.id = tc.category_id
       WHERE tc.deleted_at IS NULL AND c.deleted_at IS NULL`,
    );
    return rows.reduce<Record<string, Tag[]>>((acc, row) => {
      (acc[row.task_id] ??= []).push({ id: row.id, name: row.name, color: row.color });
      return acc;
    }, {});
  }, [db]);

  const refreshTasks = useCallback(async () => {
    const actualTasks = await fetchTasks();
    setTasks(actualTasks.filter(task => task.deleted_at === null));
    setTaskTags(await fetchTaskTags());
  }, [fetchTasks, fetchTaskTags]);

  const refreshTaskTags = useCallback(async () => {
    setTaskTags(await fetchTaskTags());
  }, [fetchTaskTags]);

  // ponytail: upsert per (task, category), keeping the existing row's id.
  // Stable ids + the unique index (migration v5) mean a sync pull can never create
  // a second row for the same (task, category), and no rows get orphaned remotely.
  const replaceTaskTags = useCallback(async (taskId: string, tagIds: string[]) => {
    if (!db) { console.error('replaceTaskTags skipped: db unavailable'); return; }
    const now = new Date().toISOString();
    try {
      // ponytail: guests never sync, so soft deletes would pile up forever.
      // Hard-delete the removed links so they actually disappear from the DB.
      if (authStatus === "guest") {
        await db.execute(`DELETE FROM "TaskCategory" WHERE "task_id" = $1`, [taskId]);
      } else {
        await db.execute(`UPDATE "TaskCategory" SET "deleted_at" = $1, "updated_at" = $1, "is_synced" = 0 WHERE "task_id" = $2`, [now, taskId]);
      }
      for (const categoryId of tagIds) {
        await db.execute(
          `INSERT INTO "TaskCategory" ("id", "user_id", "task_id", "category_id", "created_at", "updated_at", "deleted_at", "is_synced")
           VALUES ($1, $2, $3, $4, $5, $5, NULL, 0)
           ON CONFLICT ("task_id", "category_id") DO UPDATE SET
             "deleted_at" = NULL,
             "updated_at" = $5,
             "is_synced" = 0`,
          [crypto.randomUUID(), localUserId, taskId, categoryId, now],
        );
      }
    } catch (err) {
      console.error(err);
    }
  }, [db, authStatus, localUserId]);

  const unlinkTaskSessions = useCallback(async (taskId: string) => {
    if (!db) return;
    await db.execute(
      `UPDATE "PomodoroSession"
       SET "task_id" = NULL, "updated_at" = $1, "is_synced" = 0
       WHERE "task_id" = $2 AND "user_id" = $3 AND "deleted_at" IS NULL`,
      [new Date().toISOString(), taskId, localUserId],
    );
    notifyLocalChange("PomodoroSession");
  }, [db, localUserId]);

  const addTask = useCallback(async (input: NewTaskInput, tagIds: string[] = []) => {
    if (!db) { console.error('addTask skipped: db unavailable'); return; }
    if (!input.title.trim()) return;

    const task: LocalTask = {
      id: crypto.randomUUID(),
      title: input.title,
      description: input.description ?? null,
      n_pomodoros: Math.max(1, input.n_pomodoros ?? 1),
      user_id: localUserId,
      completed_pomodoros: 0,
      is_completed: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
      is_synced: 0,
    };

    const { sql, values } = createTaskOp(task);
    await db.execute(sql, values);
    await replaceTaskTags(task.id, tagIds);
    notifyLocalChange("Task");
    notifyLocalChange("TaskCategory");

    setTasks([...tasks, task]);
    setTaskTags(await fetchTaskTags());
  }, [db, localUserId, tasks, replaceTaskTags, fetchTaskTags]);

  const updateTask = useCallback(async (id: string, input: NewTaskInput, tagIds?: string[]) => {
    if (!db) { console.error('updateTask skipped: db unavailable'); return; }
    if (!input.title.trim()) return;

    const taskIndex = tasks.findIndex(t => t.id === id);
    if (taskIndex === -1) throw new Error("no task found");

    const updated: LocalTask = {
      ...tasks[taskIndex],
      title: input.title,
      description: input.description ?? null,
      n_pomodoros: Math.max(1, input.n_pomodoros ?? tasks[taskIndex].n_pomodoros),
      completed_pomodoros: input.completed_pomodoros ?? tasks[taskIndex].completed_pomodoros,
      is_completed: input.is_completed !== undefined
        ? input.is_completed
        : input.completed_pomodoros !== undefined
          && input.completed_pomodoros >= (input.n_pomodoros ?? tasks[taskIndex].n_pomodoros)
          ? 1
          : tasks[taskIndex].is_completed,
      updated_at: new Date().toISOString(),
      is_synced: 0,
    };

    const { sql, values } = updateTaskOp(updated);
    await db.execute(sql, values);
    if (shouldUnlinkTaskSessions(tasks[taskIndex], updated)) await unlinkTaskSessions(id);
    // ponytail: undefined tagIds means "don't touch tags" — a forgotten arg
    // must never silently wipe a task's categories.
    if (tagIds !== undefined) await replaceTaskTags(id, tagIds);
    
    const newTasks = [...tasks];
    newTasks[taskIndex] = updated;
    setTasks(newTasks);
    setTaskTags(await fetchTaskTags());

    notifyLocalChange("TaskCategory");
    notifyLocalChange("Task");
  }, [db, tasks, replaceTaskTags, fetchTaskTags, unlinkTaskSessions]);

  const deleteTask = useCallback(async (task: LocalTask) => {
    if (!db) { console.error('deleteTask skipped: db unavailable'); return; }
    const deleteType: OperationType = authStatus === "guest" ? 'HARD_DELETE' : 'SOFT_DELETE';

    const { sql: linkSql, values: linkValues } = getOperation("TaskCategory", deleteType)({ task_id: task.id });
    await db.execute(linkSql, linkValues);
    
    const { sql, values } = getOperation("Task", deleteType)(task);
    await db.execute(sql, values);

    setTasks(prev => prev.filter(t => t.id !== task.id));
    
    notifyLocalChange("Task");
    notifyLocalChange("TaskCategory");
  }, [db, authStatus]);

  const clearCompleted = useCallback(async () => {
    await Promise.all(tasks.filter(t => t.is_completed === 1).map(deleteTask));
  }, [tasks, deleteTask]);

  const deleteAllTasks = useCallback(async () => {
    await Promise.all(tasks.map(deleteTask));
  }, [tasks, deleteTask]);

  const toggleComplete = useCallback(async (id: string) => {
    if (!db) { console.error('toggleComplete skipped: db unavailable'); return; }
    const taskIndex = tasks.findIndex(t => t.id === id);
    if (taskIndex === -1) return;

    const updated: LocalTask = {
      ...tasks[taskIndex],
      is_completed: tasks[taskIndex].is_completed === 1 ? 0 : 1,
      updated_at: new Date().toISOString(),
      is_synced: 0,
    };

    const { sql, values } = updateTaskOp(updated);
    await db.execute(sql, values);
    if (shouldUnlinkTaskSessions(tasks[taskIndex], updated)) await unlinkTaskSessions(id);

    const newTasks = [...tasks];
    newTasks[taskIndex] = updated;
    setTasks(newTasks);

    notifyLocalChange("Task");
  }, [db, tasks, unlinkTaskSessions]);

  const incrementTaskPomodoros = useCallback(async (id: string) => {
    if (!db) { console.error('incrementTaskPomodoros skipped: db unavailable'); return; }

    // Atomic in SQL — computing +1 from React state collapses overlapping calls.
    await db.execute(
      `UPDATE "Task"
       SET completed_pomodoros = completed_pomodoros + 1,
           is_completed = CASE WHEN completed_pomodoros + 1 >= n_pomodoros THEN 1 ELSE is_completed END,
           updated_at = $1,
           is_synced = 0
       WHERE id = $2`,
      [new Date().toISOString(), id],
    );

    notifyLocalChange("Task");

    const rows = await db.select<LocalTask[]>(`SELECT ${TASK_COLUMNS} FROM Task WHERE id = $1`, [id]);
    if (rows[0]) setTasks(prev => prev.map(t => (t.id === id ? rows[0] : t)));
  }, [db]);

  useEffect(() => {
    // Drop the previous account's rows the moment auth leaves it behind.
    if (authStatus === 'loading' || !db || !user) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setTasks([]);
      setTaskTags({});
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        await refreshTasks();
        if (cancelled) return;
        if (authStatus !== 'guest') sync();
      } catch (err) {
        console.error('Failed to load tasks:', err);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [db, user, authStatus, refreshTasks, sync]);

  // External writers (e.g. the MCP server) add rows straight to SQLite; pick
  // them up when the user comes back to the app window.
  useEffect(() => {
    if (!db || !user) return;
    const onFocus = () => { void refreshTasks(); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [db, user, refreshTasks]);

  useEffect(() => {
    const taskRemoteChanges = remoteChanges.find(remoteChange => remoteChange.table === "Task") ?? null;
    if (taskRemoteChanges && !taskRemoteChanges.remoteSynced && db) {
      const update = async () => {
        const newRemoteChanges = notifyRemoteChange("Task", true);
        setRemoteChanges([...newRemoteChanges]);
        await refreshTasks();
      };
      update();
    }
  }, [remoteChanges, db, notifyRemoteChange, setRemoteChanges, refreshTasks]);

  return (
    <TaskContext.Provider value={{ tasks, taskTags, selectedTagIds, setSelectedTagIds, filteredTasks, refreshTasks, refreshTaskTags, addTask, updateTask, deleteTask, toggleComplete, clearCompleted, deleteAllTasks, incrementTaskPomodoros }}>
      {children}
    </TaskContext.Provider>
  );
}

export default TaskProvider;
