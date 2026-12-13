// One live country scan, shared by every view.
//
// The rank page and the compare section read the same scan, so they never
// compete for the API limit, and a scan keeps running when a tab closes.
// The last scan, the names and the rank history are stored on the device.

import { useEffect, useRef, useState } from 'react';
import { api } from './wareraApi';
import { countryKey, scanCountry, buildRankHistory, buildRankMaps } from './rankEngine';
import { readRankMeta, readRankSnapshot, writeRankMeta, writeRankSnapshot } from './rankCache';

const FRESH_MS = 60 * 1000; // a scan newer than this needs no refresh
const REFRESH_MS = 5 * 60 * 1000; // rolling refresh on an open page
const PUBLISH_MS = 400; // limit redraws while a scan streams in
const NAME_BATCH = 50;

const states = new Map();

const EMPTY = {
  snapshot: null,
  progress: { phase: 'idle', done: 0, total: 0 },
  scanning: false,
  error: '',
  names: {},
  rankMaps: { player: {}, worker: {}, company: {} },
  previousRanks: null
};

function createState() {
  return {
    ...EMPTY,
    loaded: false,
    force: false,
    cached: null,
    rankHistory: null,
    listeners: new Set(),
    queue: { p: [], c: [] },
    pending: new Set(),
    namesRunning: false
  };
}

function getState(countryId) {
  const key = countryKey(countryId);
  if (!states.has(key)) states.set(key, createState());
  return states.get(key);
}

function emit(state) {
  state.listeners.forEach((listener) => listener());
}

function metaKey(countryId, part) {
  return `${countryKey(countryId)}:${part}`;
}

async function runScan(state, country) {
  if (state.scanning) return;
  state.scanning = true;
  state.error = '';
  emit(state);

  let publishedAt = 0;
  try {
    const ppMoney = await api.getPpMoneyValues();
    const before = state.rankHistory;
    // A saved scan from an old visit can feed the scan without being shown.
    const scanBase = state.force ? null : (state.snapshot || state.cached);
    const result = await scanCountry({
      country,
      snapshot: scanBase,
      ppMoney,
      onProgress: (progress) => {
        state.progress = progress;
        emit(state);
      },
      onPartial: (partial) => {
        state.snapshot = partial;
        const now = Date.now();
        if (now - publishedAt >= PUBLISH_MS) {
          publishedAt = now;
          emit(state);
        }
      }
    });
    state.snapshot = result;
    state.cached = null;
    state.rankMaps = buildRankMaps(result);
    state.rankHistory = buildRankHistory(result);
    state.previousRanks = before;
    await writeRankSnapshot(metaKey(country.id, 'scan'), result);
    await writeRankMeta(metaKey(country.id, 'ranks'), state.rankHistory);
  } catch (err) {
    state.error = err.message || 'Could not load the rank data.';
  } finally {
    state.scanning = false;
    state.force = false;
    emit(state);
  }
}

function loadState(state, country) {
  if (!state.loaded) {
    state.loaded = true;
    Promise.all([
      readRankSnapshot(metaKey(country.id, 'scan')),
      readRankMeta(metaKey(country.id, 'names')),
      readRankMeta(metaKey(country.id, 'ranks'))
    ]).then(([cached, names, ranks]) => {
      // Show a saved scan only while it is still current. An older scan feeds
      // the live scan (recent citizens are kept) but is never shown as live.
      const cacheAge = cached ? Date.now() - (cached.updatedAt || 0) : Infinity;
      if (cached && !state.snapshot && cacheAge < FRESH_MS) {
        state.snapshot = cached;
      } else if (cached) {
        state.cached = cached;
      }
      if (names) state.names = { ...names, ...state.names };
      if (ranks) {
        state.rankHistory = ranks;
        if (!state.previousRanks) state.previousRanks = ranks;
      }
      emit(state);
      startScan(state, country);
    });
    return;
  }
  startScan(state, country);
}

function startScan(state, country) {
  if (state.scanning) return;
  const fresh = state.snapshot && Date.now() - (state.snapshot.updatedAt || 0) < FRESH_MS;
  if (fresh && !state.force) return;
  runScan(state, country);
}

/** Force a live rescan of one country. */
export function refreshRank(country) {
  if (!country?.id) return;
  const state = getState(country.id);
  if (state.scanning) return;
  state.force = true;
  state.loaded = true;
  runScan(state, country);
}

async function fetchNames(kind, ids) {
  const endpoint = kind === 'p' ? 'user.getUserLite' : 'company.getById';
  const input = (id) => (kind === 'p' ? { userId: id } : { companyId: id });
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await api.callTrpcBatch(ids.map((id) => ({ endpoint, input: input(id) })));
    } catch {
      // The API is busy. Wait, then try the same names again.
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
  return null;
}

async function drainNames(state, countryId) {
  if (state.namesRunning) return;
  state.namesRunning = true;
  try {
    for (;;) {
      const kind = state.queue.c.length > 0 ? 'c' : (state.queue.p.length > 0 ? 'p' : null);
      if (!kind) break;
      const chunk = state.queue[kind].splice(0, NAME_BATCH);
      const rows = await fetchNames(kind, chunk);
      if (!rows) {
        chunk.forEach((id) => state.pending.delete(`${kind}:${id}`));
        continue;
      }
      rows.forEach((row, i) => {
        const id = chunk[i];
        if (kind === 'p') {
          const name = row?.data?.username;
          if (name) state.names[`p:${id}`] = name;
          // The thumbnail photo. An empty string marks "asked, no photo".
          state.names[`pa:${id}`] = row?.data?.avatarUrl || '';
        } else if (row?.data?.name) {
          state.names[`c:${id}`] = row.data.name;
        }
        state.pending.delete(`${kind}:${id}`);
      });
      await writeRankMeta(metaKey(countryId, 'names'), state.names);
      emit(state);
    }
  } finally {
    state.namesRunning = false;
  }
}

/**
 * Read the shared scan of one country and keep names for the ids on screen.
 * The hook starts the scan when the stored one is older than a minute.
 */
export function useCountryRank(country) {
  const countryId = country?.id || null;
  const latest = useRef(country);
  latest.current = country;
  const [, bump] = useState(0);

  useEffect(() => {
    if (!countryId) return undefined;
    const state = getState(countryId);
    const listener = () => bump((v) => v + 1);
    state.listeners.add(listener);
    // Every entry to the rank view starts a live scan, even when the last one
    // is only a minute old. A scan that is already running is kept.
    if (!state.scanning) state.force = true;
    loadState(state, latest.current);
    const timer = setInterval(() => startScan(state, latest.current), REFRESH_MS);
    // A tab that comes back gets current rows, not the rows from before.
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || state.scanning) return;
      const age = state.snapshot ? Date.now() - (state.snapshot.updatedAt || 0) : Infinity;
      if (age > FRESH_MS) {
        state.force = true;
        runScan(state, latest.current);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      state.listeners.delete(listener);
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [countryId]);

  return countryId ? getState(countryId) : EMPTY;
}

/** True while any country scan is reading live data. */
export function isRankScanning() {
  return [...states.values()].some((state) => state.scanning);
}

export function ensureNames(countryId, { players = [], companies = [] } = {}) {
  if (!countryId) return;
  const state = getState(countryId);
  const add = (kind, ids) => ids.forEach((id) => {
    if (!id) return;
    const key = `${kind}:${id}`;
    // A player needs both a name and a photo, so ask again if the photo is
    // still missing from an older saved name list.
    const hasPhoto = kind !== 'p' || state.names[`pa:${id}`] !== undefined;
    if (state.names[key] && hasPhoto) return;
    if (state.pending.has(key)) return;
    state.pending.add(key);
    state.queue[kind].push(id);
  });
  add('p', players);
  add('c', companies);
  drainNames(state, countryId);
}
