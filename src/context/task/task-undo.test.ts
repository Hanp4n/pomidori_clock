import { describe, expect, it } from 'vitest'
import { shouldUnlinkTaskSessions } from './task-undo'

describe('shouldUnlinkTaskSessions', () => {
  it('unlinks when a completed task is reset to open with zero pomodoros', () => {
    expect(shouldUnlinkTaskSessions(
      { completed_pomodoros: 1, is_completed: 1 },
      { completed_pomodoros: 0, is_completed: 0 },
    )).toBe(true)
  })

  it('unlinks when the uncheck follows an earlier count reset', () => {
    expect(shouldUnlinkTaskSessions(
      { completed_pomodoros: 0, is_completed: 1 },
      { completed_pomodoros: 0, is_completed: 0 },
    )).toBe(true)
  })

  it('keeps sessions when only unchecking or only adjusting an active task', () => {
    expect(shouldUnlinkTaskSessions(
      { completed_pomodoros: 1, is_completed: 1 },
      { completed_pomodoros: 1, is_completed: 0 },
    )).toBe(false)
    expect(shouldUnlinkTaskSessions(
      { completed_pomodoros: 2, is_completed: 0 },
      { completed_pomodoros: 1, is_completed: 0 },
    )).toBe(false)
    expect(shouldUnlinkTaskSessions(
      { completed_pomodoros: 0, is_completed: 0 },
      { completed_pomodoros: 0, is_completed: 0 },
    )).toBe(false)
  })
})
