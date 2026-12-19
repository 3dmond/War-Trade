// Pure decision used by App.jsx: reload when the user was away from ranks
// for more than the limit.
export const RANKS_ABSENCE_LIMIT_MS = 60 * 1000;

export function shouldReloadOnReturn(leftAt, now, limitMs = RANKS_ABSENCE_LIMIT_MS) {
  return !!leftAt && now - leftAt > limitMs;
}
