// Net worth of the citizens of one country, shared by the rank boards.
// The game has no bulk wealth call, so this is read only when the net worth
// board is open. The result is kept for a minute, so switching boards back and
// forth does not repeat hundreds of calls.

import { useEffect, useRef, useState } from 'react';
import { api } from './wareraApi';

const FRESH_MS = 60 * 1000;

const cache = new Map(); // countryId -> { at, wealth }
const running = new Set();

function readCache(countryId) {
  return cache.get(countryId) || null;
}

/**
 * Read wealth for the given citizens of one country.
 * Returns { wealth, loading, error } where wealth is { userId: stats }.
 */
export function useCountryNetWorth(countryId, playerIds = []) {
  const [wealth, setWealth] = useState(() => readCache(countryId)?.wealth || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const latestIds = useRef(playerIds);
  latestIds.current = playerIds;

  // A stable key keeps the effect from running on every redraw.
  const idsKey = playerIds.length > 0 ? playerIds.slice().sort().join(',') : '';

  useEffect(() => {
    if (!countryId) return undefined;
    const ids = latestIds.current;
    if (ids.length === 0) return undefined;

    const hit = readCache(countryId);
    const fresh = hit && Date.now() - hit.at < FRESH_MS;
    const covered = hit && ids.every((id) => hit.wealth[id]);
    if (fresh && covered) {
      setWealth(hit.wealth);
      return undefined;
    }
    if (running.has(countryId)) return undefined;

    running.add(countryId);
    let cancelled = false;
    setLoading(true);
    setError('');
    api.getUsersWealth(ids)
      .then((next) => {
        const merged = { ...(readCache(countryId)?.wealth || {}), ...next };
        cache.set(countryId, { at: Date.now(), wealth: merged });
        if (!cancelled) setWealth(merged);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load net worth.');
      })
      .finally(() => {
        running.delete(countryId);
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [countryId, idsKey]);

  return { wealth, loading, error };
}
