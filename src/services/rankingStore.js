// Game net worth ranking, read in pages as the table needs them.
//
// The game sends the full userWealth ranking with global rank and value.
// A country filter keeps the players of one country, with their global ranks.
// Pages are 50 entries wide, so the first rows show after one call per country
// instead of one profile read per citizen.

import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from './wareraApi';

const PAGE_LIMIT = 50;
const FRESH_MS = 5 * 60 * 1000;
const streams = new Map(); // 'global' or country id -> page stream

function createStream(key, countryId) {
  return {
    key,
    countryId,
    items: [],
    cursor: undefined,
    done: false,
    count: null,
    updatedAt: null,
    startedAt: Date.now(),
    loading: false,
    error: ''
  };
}

function getStream(countryId) {
  const key = countryId || 'global';
  let entry = streams.get(key);
  if (!entry) {
    entry = createStream(key, countryId || null);
    streams.set(key, entry);
  } else if (!entry.loading && Date.now() - entry.startedAt > FRESH_MS) {
    Object.assign(entry, createStream(key, countryId || null));
  }
  return entry;
}

async function loadNextPage(entry) {
  if (entry.loading || entry.done) return;
  entry.loading = true;
  entry.error = '';
  try {
    const input = { rankingType: 'userWealth', limit: PAGE_LIMIT };
    if (entry.countryId) input.countryId = entry.countryId;
    if (entry.cursor) input.cursor = entry.cursor;
    const data = await api.getRankingPage(input);
    if (!data || !Array.isArray(data.items)) {
      throw new Error('Could not read the game net worth ranking.');
    }
    const seen = new Set(entry.items.map((item) => item.user));
    data.items.forEach((item) => {
      if (!item?.user || seen.has(item.user)) return;
      seen.add(item.user);
      entry.items.push(item);
    });
    entry.cursor = data.nextCursor || undefined;
    entry.done = !data.nextCursor;
    if (data.ranking) {
      if (typeof data.ranking.count === 'number') entry.count = data.ranking.count;
      if (data.ranking.updatedAt) entry.updatedAt = data.ranking.updatedAt;
    }
  } catch (err) {
    entry.error = err.message || 'Could not read the game net worth ranking.';
  } finally {
    entry.loading = false;
  }
}

/**
 * Read the game userWealth ranking for the selected countries.
 * `minRows` is the number of combined rows the table needs now. Each country
 * stream loads only enough pages to cover that count, so the top rows show
 * fast and later pages load on demand.
 */
export function useWealthRanking({ countryIds = [], allSelected = false, minRows = 50, enabled = true }) {
  const selectionKey = allSelected ? 'all' : countryIds.slice().sort().join(',');
  const target = Math.max(minRows, 30);
  const [version, bump] = useState(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const list = useMemo(() => {
    if (!enabled) return [];
    const ids = allSelected ? [null] : countryIds.slice().sort();
    return ids.map((id) => getStream(id));
    // selectionKey is the stable form of countryIds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, selectionKey, allSelected]);

  useEffect(() => {
    if (!enabled || list.length === 0) return undefined;
    let cancelled = false;
    const pump = async (entry) => {
      while (!cancelled && !entry.done && entry.items.length < target) {
        const before = entry.items.length;
        await loadNextPage(entry);
        if (alive.current) bump((v) => v + 1);
        if (entry.items.length === before) break;
      }
    };
    list.forEach(pump);
    return () => {
      cancelled = true;
    };
  }, [enabled, selectionKey, target, list]);

  const items = useMemo(() => {
    if (!enabled) return [];
    const seen = new Set();
    const merged = [];
    list.forEach((entry) => {
      entry.items.forEach((item) => {
        if (seen.has(item.user)) return;
        seen.add(item.user);
        merged.push(item);
      });
    });
    merged.sort((a, b) => (a.rank || 0) - (b.rank || 0));
    return merged;
    // version changes when a new page arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, list, version]);

  const loading = enabled && list.some((entry) => !entry.done && !entry.error && entry.items.length < target);
  const firstError = list.find((entry) => entry.error)?.error || '';
  const first = list[0];

  return {
    items,
    loading,
    error: firstError,
    count: allSelected ? (first?.count ?? null) : null,
    updatedAt: allSelected ? (first?.updatedAt || null) : null
  };
}
