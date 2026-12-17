// Net worth of the citizens of one country, shared by the rank boards.
// The game has no bulk wealth call, so this is read only when the net worth
// board is open. The result is kept for a minute, so switching boards back and
// forth does not repeat hundreds of calls.

import { useEffect, useState } from 'react';
import { api } from './wareraApi';

const FRESH_MS = 60 * 1000;

const cache = new Map(); // countryId -> { at, wealth }
const targets = new Map(); // countryId -> latest list of citizen ids to cover
const errors = new Map(); // countryId -> error text
const running = new Set(); // countryIds with a load in progress
const subscribers = new Map(); // countryId -> Set of listeners

function readCache(countryId) {
  return cache.get(countryId) || null;
}

function notify(countryId) {
  const set = subscribers.get(countryId);
  if (set) set.forEach((listener) => listener());
}

/**
 * Fetch wealth for the current ids of one country. If the id list grows while
 * a fetch runs, the loop picks up the new ids before it ends.
 */
async function pump(countryId) {
  if (running.has(countryId)) return;
  const coverage = targets.get(countryId) || [];
  if (coverage.length === 0) return;

  running.add(countryId);
  errors.delete(countryId);
  notify(countryId);

  try {
    for (;;) {
      const ids = targets.get(countryId) || [];
      if (ids.length === 0) break;

      const hit = readCache(countryId);
      const fresh = hit && Date.now() - hit.at < FRESH_MS;
      const known = hit?.wealth || {};
      const missing = ids.filter((id) => !known[id]);
      if (fresh && missing.length === 0) break;

      // If the cache is fresh, only ask for the citizens we do not have yet.
      const toFetch = fresh ? missing : ids;
      if (toFetch.length === 0) break;

      const next = await api.getUsersWealth(toFetch);
      const merged = { ...(readCache(countryId)?.wealth || {}), ...next };
      const gotNew = Object.keys(next).length > 0;
      cache.set(countryId, { at: Date.now(), wealth: merged });
      notify(countryId);

      // Stop if nothing came back, so a failing API cannot spin forever.
      if (!gotNew) break;
    }
  } catch (err) {
    errors.set(countryId, err.message || 'Could not load net worth.');
  } finally {
    running.delete(countryId);
    notify(countryId);
  }
}

/**
 * Read wealth for the given citizens of one country.
 * Returns { wealth, loading, error } where wealth is { userId: stats }.
 */
export function useCountryNetWorth(countryId, playerIds = []) {
  const [state, setState] = useState(() => {
    const hit = readCache(countryId);
    return { wealth: hit?.wealth || null, loading: false, error: '' };
  });
  const idsKey = playerIds.length > 0 ? playerIds.slice().sort().join(',') : '';

  useEffect(() => {
    if (!countryId) return undefined;
    const listener = () => {
      const hit = readCache(countryId);
      setState({
        wealth: hit?.wealth || null,
        loading: running.has(countryId),
        error: errors.get(countryId) || ''
      });
    };
    if (!subscribers.has(countryId)) subscribers.set(countryId, new Set());
    subscribers.get(countryId).add(listener);
    listener();
    return () => {
      const set = subscribers.get(countryId);
      if (set) set.delete(listener);
    };
  }, [countryId]);

  useEffect(() => {
    if (!countryId) return undefined;
    targets.set(countryId, playerIds.slice());
    if (playerIds.length > 0) pump(countryId);
    return undefined;
    // idsKey is the stable form of playerIds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countryId, idsKey]);

  return state;
}
