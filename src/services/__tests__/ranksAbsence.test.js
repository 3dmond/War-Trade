import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { shouldReloadOnReturn, RANKS_ABSENCE_LIMIT_MS } from '../ranksAbsence';

describe('leave-and-return reload decision', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('does not reload when away less than one minute', () => {
    const leftAt = 1000;
    const now = leftAt + 30 * 1000;
    expect(shouldReloadOnReturn(leftAt, now)).toBe(false);
  });

  it('reloads when away more than one minute', () => {
    const leftAt = 1000;
    const now = leftAt + RANKS_ABSENCE_LIMIT_MS + 1;
    expect(shouldReloadOnReturn(leftAt, now)).toBe(true);
  });

  it('does not reload when leftAt is missing', () => {
    expect(shouldReloadOnReturn(null, Date.now())).toBe(false);
    expect(shouldReloadOnReturn(0, Date.now())).toBe(false);
  });

  it('uses fake timers to advance time', () => {
    vi.setSystemTime(1000);
    const leftAt = Date.now();
    vi.advanceTimersByTime(RANKS_ABSENCE_LIMIT_MS + 5000);
    expect(shouldReloadOnReturn(leftAt, Date.now())).toBe(true);
  });
});
