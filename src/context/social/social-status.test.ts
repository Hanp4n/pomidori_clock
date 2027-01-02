import { describe, expect, it } from 'vitest'
import { coStudySettingsPatch, isFriendActive, isSessionLive, leftCoStudySessions, modeLabel, nextRoomPhase } from './social-status'

const NOW = 1_700_000_000_000

describe('isFriendActive', () => {
  it('is active while a running timer still has time left', () => {
    expect(isFriendActive({ mode: 'focus_time', remaining: 60, running: true, savedAt: NOW - 10_000 }, NOW)).toBe(true)
  })

  it('is inactive when the saved run already expired (stale running flag)', () => {
    expect(isFriendActive({ mode: 'focus_time', remaining: 5, running: true, savedAt: NOW - 60_000 }, NOW)).toBe(false)
  })

  it('is inactive when paused or missing', () => {
    expect(isFriendActive({ mode: 'focus_time', remaining: 60, running: false, savedAt: NOW }, NOW)).toBe(false)
    expect(isFriendActive(null, NOW)).toBe(false)
    expect(isFriendActive(undefined, NOW)).toBe(false)
  })
})

describe('modeLabel', () => {
  it('maps focus to Focus and both break modes to Break', () => {
    expect(modeLabel('focus_time')).toBe('Focus')
    expect(modeLabel('short_break_time')).toBe('Break')
    expect(modeLabel('long_break_time')).toBe('Break')
  })
})

describe('isSessionLive', () => {
  it('is live while someone is in the room', () => {
    expect(isSessionLive({ participant_ids: ['a'] })).toBe(true)
  })

  it('is dead once the last participant leaves', () => {
    expect(isSessionLive({ participant_ids: [] })).toBe(false)
  })
})

describe('leftCoStudySessions', () => {
  const rooms = [
    { id: 'live', participant_ids: ['b'], former_participant_ids: ['a'], created_at: '2026-01-01' },
    { id: 'empty', participant_ids: [], former_participant_ids: ['a'], created_at: '2026-01-02' },
    { id: 'current', participant_ids: ['a'], former_participant_ids: ['a'], created_at: '2026-01-03' },
    { id: 'newer', participant_ids: ['b'], former_participant_ids: ['a'], created_at: '2026-01-04' },
    { id: 'other', participant_ids: ['b'], former_participant_ids: ['c'], created_at: '2026-01-05' },
  ]

  it('keeps live rooms I left, newest first', () => {
    expect(leftCoStudySessions(rooms, 'a').map(r => r.id)).toEqual(['newer', 'live'])
  })

  it('is empty without a user', () => {
    expect(leftCoStudySessions(rooms, null)).toEqual([])
  })
})

describe('nextRoomPhase', () => {
  it('goes focus -> short break and counts the streak', () => {
    expect(nextRoomPhase({ mode: 'focus_time', focusStreak: 0, longBreakCount: 4 })).toEqual({ mode: 'short_break_time', focusStreak: 1 })
  })

  it('goes focus -> long break on the Nth focus and resets the streak', () => {
    expect(nextRoomPhase({ mode: 'focus_time', focusStreak: 3, longBreakCount: 4 })).toEqual({ mode: 'long_break_time', focusStreak: 0 })
  })

  it('goes break -> focus without touching the streak', () => {
    expect(nextRoomPhase({ mode: 'short_break_time', focusStreak: 2, longBreakCount: 4 })).toEqual({ mode: 'focus_time', focusStreak: 2 })
    expect(nextRoomPhase({ mode: 'long_break_time', focusStreak: 0, longBreakCount: 4 })).toEqual({ mode: 'focus_time', focusStreak: 0 })
  })
})

describe('coStudySettingsPatch', () => {
  const session = { mode: 'focus_time' as const, focus_time: 2700, short_break_time: 300, long_break_time: 900 }
  const times = { focus_time: 3000, short_break_time: 300, long_break_time: 900, long_break_count: 4 }

  it('restarts the current phase when its duration changes', () => {
    expect(coStudySettingsPatch(session, times, 'now')).toEqual({ ...times, remaining: 3000, saved_at: 'now', updated_at: 'now' })
  })

  it('leaves the clock alone when only another phase changes', () => {
    const edited = { ...times, focus_time: 2700, short_break_time: 600 }
    expect(coStudySettingsPatch(session, edited, 'now')).toEqual({ ...edited, updated_at: 'now' })
  })
})
