import { describe, expect, it } from 'vitest';
import { modeDurationChanged, phaseExpired, phaseFinishedMessage, remainingUntil, restoredRemaining } from './timer-snapshot';

describe('timer countdown rounding', () => {
  const savedAt = Date.parse('2026-12-30T12:00:00.000Z');
  const running = { remaining: 3120, running: true, savedAt };
  const endAt = savedAt + running.remaining * 1000;

  it.each([0, 1, 250, 999, 1000, 30_400, 30_500, 30_999, 3_119_999, 3_120_000, 3_121_000])(
    'restored and live countdowns agree %ims after the snapshot',
    (offset) => {
      const now = savedAt + offset;
      expect(remainingUntil(endAt, now)).toBe(restoredRemaining(running, now));
    },
  );

  it('never goes below zero once the session has ended', () => {
    expect(remainingUntil(endAt, endAt + 60_000)).toBe(0);
  });

  it('leaves a paused snapshot untouched regardless of elapsed time', () => {
    const paused = { remaining: 3118, running: false, savedAt };
    expect(restoredRemaining(paused, savedAt + 3_600_000)).toBe(3118);
  });
});

describe('phaseFinishedMessage', () => {
  it('notifies for focus and both break lengths', () => {
    expect(phaseFinishedMessage('focus_time')).toBe('Focus session finished!');
    expect(phaseFinishedMessage('short_break_time')).toBe('Short break is over!');
    expect(phaseFinishedMessage('long_break_time')).toBe('Long break is over!');
  });
});

describe('phaseExpired', () => {
  const endAt = Date.parse('2026-12-30T12:00:00.000Z');

  it('is true at and after the deadline while running', () => {
    expect(phaseExpired(true, endAt, endAt - 1)).toBe(false);
    expect(phaseExpired(true, endAt, endAt)).toBe(true);
    expect(phaseExpired(true, endAt, endAt + 60_000)).toBe(true);
  });

  it('is false when paused or without an anchor', () => {
    expect(phaseExpired(false, endAt, endAt + 60_000)).toBe(false);
    expect(phaseExpired(true, null, endAt + 60_000)).toBe(false);
  });
});

describe('modeDurationChanged', () => {
  const previous = { focus_time: 52, short_break_time: 17, long_break_time: 20 };

  it('is false when the config row is re-fetched with the same values', () => {
    const refreshed = { ...previous };
    expect(modeDurationChanged(previous, refreshed, 'focus_time')).toBe(false);
  });

  it('is true on the first config load', () => {
    expect(modeDurationChanged(null, previous, 'focus_time')).toBe(true);
  });

  it('is true when the current mode duration was actually edited', () => {
    expect(modeDurationChanged(previous, { ...previous, focus_time: 45 }, 'focus_time')).toBe(true);
  });

  it('ignores edits to other modes', () => {
    expect(modeDurationChanged(previous, { ...previous, short_break_time: 5 }, 'focus_time')).toBe(false);
  });
});
