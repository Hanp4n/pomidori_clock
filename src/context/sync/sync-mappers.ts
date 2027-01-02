import type {
  LocalTask,
  LocalCategory,
  LocalTaskCategory,
  LocalPomodoroConfig,
  LocalPomodoroSession,
  LocalTimerState,
  RemoteTask,
  RemoteCategory,
  RemoteTaskCategory,
  RemotePomodoroConfig,
  RemotePomodoroSession,
  RemoteTimerState,
} from "@/db/db-types";

// ============================================================
// Timestamp helpers
// ============================================================
// Local (SQLite) TEXT timestamps come from CURRENT_TIMESTAMP,
// which is UTC but WITHOUT a timezone marker, e.g. "2024-01-01 12:00:00".
// Remote (Postgres) timestamptz columns round-trip as full ISO 8601
// strings with an offset, e.g. "2024-01-01T12:00:00.000Z".
// These two helpers keep that conversion in one place instead of
// repeating `new Date(...).toISOString()` (and getting it subtly
// wrong) in every mapper.

/** SQLite "YYYY-MM-DD HH:MM:SS" (assumed UTC) -> ISO 8601 string */
// function sqliteTimestampToISO(value: string): string {
//   // Treat the naive string as UTC explicitly, rather than letting
//   // `new Date()` guess based on the runtime's local timezone.
//   return value.replace(" ", "T") + "Z";
// }


// ============================================================
// Task
// ============================================================

export function taskLocalToRemote(local: LocalTask): RemoteTask {
  return {
    id: local.id,
    user_id: local.user_id,
    title: local.title,
    description: local.description ?? null,
    n_pomodoros: local.n_pomodoros,
    completed_pomodoros: local.completed_pomodoros,
    is_completed: Boolean(local.is_completed),
    updated_at: local.updated_at,
    created_at: local.created_at,
    deleted_at: local.deleted_at ?? null,
  };
}

export function taskRemoteToLocal(remote: RemoteTask): LocalTask {
  return {
    id: remote.id,
    user_id: remote.user_id,
    title: remote.title,
    description: remote.description ?? null,
    n_pomodoros: remote.n_pomodoros,
    completed_pomodoros: remote.completed_pomodoros,
    is_completed: remote.is_completed ? 1 : 0,
    updated_at: remote.updated_at,
    created_at: remote.created_at,
    deleted_at: remote.deleted_at ?? null,
    is_synced: 1, // just confirmed from the server, so it's synced by definition
  };
}

// ============================================================
// Category
// ============================================================

export function categoryLocalToRemote(local: LocalCategory): RemoteCategory {
  return {
    id: local.id,
    user_id: local.user_id,
    name: local.name,
    color: local.color,
    updated_at: local.updated_at,
    created_at: local.created_at,
    deleted_at: local.deleted_at ?? null,
  };
}

export function categoryRemoteToLocal(remote: RemoteCategory): LocalCategory {
  return {
    id: remote.id,
    user_id: remote.user_id,
    name: remote.name,
    color: remote.color,
    updated_at: remote.updated_at,
    created_at: remote.created_at,
    deleted_at: remote.deleted_at ?? null,
    is_synced: 1,
  };
}

// ============================================================
// TaskCategory
// ============================================================

export function taskCategoryLocalToRemote(
  local: LocalTaskCategory,
): RemoteTaskCategory {
  return {
    id: local.id,
    user_id: local.user_id,
    task_id: local.task_id,
    category_id: local.category_id,
    created_at: local.created_at,
    updated_at: local.updated_at,
    deleted_at: local.deleted_at ?? null,
  };
}

export function taskCategoryRemoteToLocal(
  remote: RemoteTaskCategory,
): LocalTaskCategory {
  return {
    id: remote.id,
    user_id: remote.user_id,
    task_id: remote.task_id,
    category_id: remote.category_id,
    created_at: remote.created_at,
    updated_at: remote.updated_at,
    deleted_at: remote.deleted_at ?? null,
    is_synced: 1,
  };
}

// ============================================================
// PomodoroConfig
// ============================================================

export function pomodoroConfigLocalToRemote(
  local: LocalPomodoroConfig,
): RemotePomodoroConfig {
  return {
    id: local.id,
    user_id: local.user_id,
    focus_time: local.focus_time,
    short_break_time: local.short_break_time,
    long_break_time: local.long_break_time,
    long_break_count: local.long_break_count,
    focus_auto: local.focus_auto,
    break_auto: local.break_auto,
    sound_enabled: local.sound_enabled,
    created_at: local.created_at,
    updated_at: local.updated_at,
    restart_on_task_switch: Boolean(local.restart_on_task_switch),
    presets: local.presets,
    active_preset_id: local.active_preset_id ?? null,
    deleted_at: local.deleted_at ?? null,
  };
}

export function pomodoroConfigRemoteToLocal(
  remote: RemotePomodoroConfig,
): LocalPomodoroConfig {
  return {
    id: remote.id,
    user_id: remote.user_id,
    focus_time: remote.focus_time,
    short_break_time: remote.short_break_time,
    long_break_time: remote.long_break_time,
    // local-only columns until the Supabase table gains them
    long_break_count: remote.long_break_count,
    focus_auto: remote.focus_auto ? 1 : 0,
    break_auto: remote.break_auto ? 1 : 0,
    sound_enabled: remote.sound_enabled ? 1 : 0,
    presets: remote.presets ?? '[]',
    active_preset_id: remote.active_preset_id ?? null,
    created_at: remote.created_at,
    updated_at: remote.updated_at,
    deleted_at: remote.deleted_at ?? null,
    is_synced: 1,
    restart_on_task_switch: remote.restart_on_task_switch ? 1 : 0,
  };
}

// ============================================================
// PomodoroSession
// ============================================================

export function pomodoroSessionLocalToRemote(
  local: LocalPomodoroSession,
): RemotePomodoroSession {
  return {
    id: local.id,
    user_id: local.user_id,
    task_id: local.task_id ?? null,
    type: local.type,
    duration: local.duration,
    started_at: local.started_at,
    ended_at: local.ended_at,
    completed: Boolean(local.completed),
    updated_at: local.updated_at,
    deleted_at: local.deleted_at ?? null,
  };
}

export function pomodoroSessionRemoteToLocal(
  remote: RemotePomodoroSession,
): LocalPomodoroSession {
  return {
    id: remote.id,
    user_id: remote.user_id,
    task_id: remote.task_id ?? null,
    type: remote.type,
    duration: remote.duration,
    started_at: remote.started_at,
    ended_at: remote.ended_at,
    completed: remote.completed ? 1 : 0,
    updated_at: remote.updated_at,
    deleted_at: remote.deleted_at ?? null,
    is_synced: 1,
  };
}

// ============================================================
// TimerState
// ============================================================

export function timerStateLocalToRemote(local: LocalTimerState): RemoteTimerState {
  return {
    id: local.id,
    user_id: local.user_id,
    mode: local.mode,
    remaining: local.remaining,
    running: Boolean(local.running),
    saved_at: local.saved_at,
    task_id: local.task_id ?? null,
    created_at: local.created_at,
    updated_at: local.updated_at,
    deleted_at: local.deleted_at ?? null,
  };
}

export function timerStateRemoteToLocal(remote: RemoteTimerState): LocalTimerState {
  return {
    id: remote.id,
    user_id: remote.user_id,
    mode: remote.mode,
    remaining: remote.remaining,
    running: remote.running ? 1 : 0,
    saved_at: remote.saved_at,
    task_id: remote.task_id ?? null,
    created_at: remote.created_at,
    updated_at: remote.updated_at,
    deleted_at: remote.deleted_at ?? null,
    is_synced: 1,
  };
}

type Direction = "localToRemote" | "remoteToLocal";

export function getMapper(table: string, direction: Direction) {
  switch (table) {
    case "Task":
      return direction === "localToRemote"
        ? taskLocalToRemote
        : taskRemoteToLocal;
    case "Category":
      return direction === "localToRemote"
        ? categoryLocalToRemote
        : categoryRemoteToLocal;
    case "TaskCategory":
      return direction === "localToRemote"
        ? taskCategoryLocalToRemote
        : taskCategoryRemoteToLocal;
    case "PomodoroConfig":
      return direction === "localToRemote"
        ? pomodoroConfigLocalToRemote
        : pomodoroConfigRemoteToLocal;
    case "PomodoroSession":
      return direction === "localToRemote"
        ? pomodoroSessionLocalToRemote
        : pomodoroSessionRemoteToLocal;
    case "TimerState":
      return direction === "localToRemote"
        ? timerStateLocalToRemote
        : timerStateRemoteToLocal;
    default:
      throw new Error(`Unknown table mapper for ${table}`);
  }
}
