import type { LocalTask } from '@/db/schema.sqlite';

/** Undoing a task back to open with zero pomodoros detaches its focus time. */
export function shouldUnlinkTaskSessions(
  previous: Pick<LocalTask, 'completed_pomodoros' | 'is_completed'>,
  next: Pick<LocalTask, 'completed_pomodoros' | 'is_completed'>,
): boolean {
  return next.is_completed === 0
    && next.completed_pomodoros === 0
    && (previous.completed_pomodoros > 0 || previous.is_completed === 1);
}
