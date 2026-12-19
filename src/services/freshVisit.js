import { isInRanks } from './ranksSession';
// Keep the site live when the user comes back after a long break.
// Closing the tab or a long idle time gives a full page reload, so no old
// prices, ranks or profile numbers stay on screen.

const LAST_ACTIVE_KEY = 'warera_last_active_at';
export const IDLE_LIMIT_MS = 60 * 60 * 1000;

function readLastActive() {
  try {
    const value = Number(localStorage.getItem(LAST_ACTIVE_KEY));
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function saveNow() {
  try {
    localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
  } catch {}
}

// True when this page load follows a break of more than one hour.
const idleAtLoad = (() => {
  const last = readLastActive();
  return !last || Date.now() - last > IDLE_LIMIT_MS;
})();

/** True when this page load follows a break of more than one hour. */
export function isIdleVisit() {
  return idleAtLoad;
}

/** Save the time, drop old market values, then reload the page. */
export function reloadNow() {
  saveNow();
  try {
    localStorage.removeItem('warera_live_prices');
    localStorage.removeItem('warera_pp_money');
  } catch {}
  window.location.reload();
}

/**
 * Save the last active time, and reload the page when the tab was hidden for
 * an hour. Also reload a page the browser restored from its cache.
 */
export function startActivityWatch() {
  saveNow();

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      saveNow();
      return;
    }
    // While the user is in an active ranks session, never auto-reload.
    if (isInRanks()) {
      saveNow();
      return;
    }
    if (Date.now() - readLastActive() > IDLE_LIMIT_MS) {
      reloadNow();
    } else {
      saveNow();
    }
  });

  window.addEventListener('pagehide', saveNow);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) reloadNow();
  });

  // While the page runs, save the time every minute. A longer gap means the
  // computer slept, so the page reloads when it wakes.
  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    // While the user is in an active ranks session, never auto-reload.
    if (isInRanks()) {
      saveNow();
      return;
    }
    if (Date.now() - readLastActive() > IDLE_LIMIT_MS) {
      reloadNow();
      return;
    }
    saveNow();
  }, 60 * 1000);
}
