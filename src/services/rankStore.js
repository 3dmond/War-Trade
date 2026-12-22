// One live country scan, shared by every view.
//
// The rank page and the compare section read the same scan, so they never
// compete for the API limit, and a scan keeps running when a tab closes.
// The last scan, the names and the rank history are stored on the device.

import { useEffect, useRef, useState } from 'react';
import { api } from './wareraApi';
import { countryKey, scanCountry, buildRankHistory, buildRankMaps } from './rankEngine';
import { readRankMeta, readRankSnapshot, writeRankMeta, writeRankSnapshot } from './rankCache';

const FRESH_MS = 10 * 60 * 1000; // a scan newer than this needs no refresh

function makeCancelled() {
  const err = new Error('Scan cancelled');
  err.code = 'CANCELLED';
  return err;
}
function isCancelled(err) {
  return Boolean(err && (err.code === 'CANCELLED' || err.message === 'Scan cancelled'));
}
const REFRESH_MS = 10 * 60 * 1000; // rolling refresh on an open page
const PUBLISH_MS = 400; // limit redraws while a scan streams in
const NAME_BATCH = 50;

const states = new Map();

const EMPTY = {
  snapshot: null,
  progress: { phase: 'idle', done: 0, total: 0 },
  scanning: false,
  active: false,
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
    cancelled: false,
    cached: null,
    rankHistory: null,
    listeners: new Set(),
    queue: { p: [], c: [] },
    pending: new Set(),
    namesRunning: false,
    version: 0,
    scanControl: null
  };
}

function getState(countryId) {
  const key = countryKey(countryId);
  if (!states.has(key)) states.set(key, createState());
  return states.get(key);
}

function emit(state) {
  state.version += 1;
  state.listeners.forEach((listener) => listener());
}

function metaKey(countryId, part) {
  return `${countryKey(countryId)}:${part}`;
}

// One scan queue for the whole app. Many selected countries scan two at a
// time, so a large selection does not flood the API limit.
const MAX_ACTIVE_SCANS = 2;
const scanQueue = [];
let activeScans = 0;

function runScan(state, country) {
  if (state.scanning) return;
  state.scanning = true;
  state.cancelled = false;
  state.error = '';
  state.scanControl = { cancelled: false };
  emit(state);
  scanQueue.push({ state, country });
  pumpScanQueue();
}

function pumpScanQueue() {
  while (activeScans < MAX_ACTIVE_SCANS && scanQueue.length > 0) {
    const { state, country } = scanQueue.shift();
    // Drop queued scans that no open view needs any more. This stops a large
    // selection from leaving a long queue behind after the user switches away.
    if (state.listeners.size === 0) {
      state.scanning = false;
      state.active = false;
      state.force = false;
      state.progress = EMPTY.progress;
      emit(state);
      continue;
    }
    activeScans += 1;
    executeScan(state, country).finally(() => {
      activeScans -= 1;
      pumpScanQueue();
    });
  }
}

async function executeScan(state, country) {
  if (state.cancelled || state.scanControl?.cancelled) {
    state.scanning = false;
    state.active = false;
    state.force = false;
    state.progress = EMPTY.progress;
    emit(state);
    return;
  }
  let publishedAt = 0;
  const previousSnapshot = state.snapshot;
  state.active = true;
  emit(state);
  try {
    const ppMoney = await api.getPpMoneyValues();
    if (state.scanControl?.cancelled) throw makeCancelled();
    const before = state.rankHistory;
    // A saved scan from an old visit can feed the scan without being shown.
    const scanBase = state.force ? null : (state.snapshot || state.cached);
    const result = await scanCountry({
      country,
      snapshot: scanBase,
      ppMoney,
      cancelled: () => Boolean(state.scanControl?.cancelled),
      onProgress: (progress) => {
        if (state.scanControl?.cancelled) return;
        state.progress = progress;
        emit(state);
      },
      onPartial: (partial) => {
        if (state.scanControl?.cancelled) return;
        state.snapshot = partial;
        const now = Date.now();
        if (now - publishedAt >= PUBLISH_MS) {
          publishedAt = now;
          emit(state);
        }
      }
    });
    if (state.scanControl?.cancelled) throw makeCancelled();
    state.snapshot = result;
    state.cached = null;
    state.rankMaps = buildRankMaps(result);
    state.rankHistory = buildRankHistory(result);
    state.previousRanks = before;
    await writeRankSnapshot(metaKey(country.id, 'scan'), result);
    await writeRankMeta(metaKey(country.id, 'ranks'), state.rankHistory);
  } catch (err) {
    if (isCancelled(err) || state.scanControl?.cancelled) {
      // Restore the snapshot that existed before this scan, so a cancelled
      // scan leaves no half-written data behind.
      state.snapshot = previousSnapshot;
    } else {
      state.error = err.message || 'Could not load the rank data.';
    }
  } finally {
    state.scanning = false;
    state.active = false;
    state.force = false;
    state.progress = EMPTY.progress;
    emit(state);
  }
}

function loadState(state, country) {
  // A previous cancellation must not permanently block a fresh load.
  state.cancelled = false;
  if (!state.loaded) {
    state.loaded = true;
    Promise.all([
      readRankSnapshot(metaKey(country.id, 'scan')),
      readRankMeta(metaKey(country.id, 'names')),
      readRankMeta(metaKey(country.id, 'ranks'))
    ]).then(([cached, names, ranks]) => {
      if (state.cancelled) return;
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
  if (state.cancelled) return;
  if (state.scanning) return;
  const fresh = state.snapshot && Date.now() - (state.snapshot.updatedAt || 0) < FRESH_MS;
  if (fresh && !state.force) return;
  runScan(state, country);
}

async function fetchNames(kind, ids) {
  const endpoint = kind === 'p' ? 'user.getUserLite' : 'company.getById';
  const field = kind === 'p' ? 'userId' : 'companyId';
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await api.callTrpcBatch(ids.map((id) => ({ endpoint, input: { [field]: id } })));
    } catch {
      // The API is busy. Wait, then try the same names again.
      if (attempt < 3) await new Promise((r) => setTimeout(r, 2000 * attempt));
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
      if (rows) {
        chunk.forEach((id, i) => {
          const row = rows[i];
          if (kind === 'p') {
            const name = row?.data?.username;
            if (!name) return;
            state.names[`p:${id}`] = name;
            // The thumbnail photo. An empty string marks "asked, no photo".
            state.names[`pa:${id}`] = row.data.avatarUrl || '';
          } else if (row?.data?.name) {
            state.names[`c:${id}`] = row.data.name;
          }
        });
      }
      chunk.forEach((id) => state.pending.delete(`${kind}:${id}`));
      if (!rows) continue;
      await writeRankMeta(metaKey(countryId, 'names'), state.names);
      emit(state);
    }
  } finally {
    state.namesRunning = false;
  }
}

/**
 * Read the shared scans of several countries at once. Returns one state per
 * country, in the same order. A single country rescans on entry; a larger
 * selection keeps fresh scans and refreshes only old ones.
 */
export function useCountriesRank(list = []) {
  const key = list.map((c) => c.id).join(',');
  const latest = useRef(list);
  latest.current = list;
  const [, bump] = useState(0);

  useEffect(() => {
    const countries = latest.current;
    if (countries.length === 0) return undefined;
    const listener = () => bump((v) => v + 1);
    const states = countries.map((c) => getState(c.id));
    states.forEach((state) => state.listeners.add(listener));
    // Scan smaller countries first, so most data is available quickly even for
    // a whole continent or the whole world. Large countries are synced last.
    const ordered = [...countries].sort((a, b) => {
      const pa = typeof a?.population === 'number' ? a.population : Infinity;
      const pb = typeof b?.population === 'number' ? b.population : Infinity;
      return pa - pb;
    });
    ordered.forEach((country) => {
      const state = getState(country.id);
      // A scan newer than 10 minutes is kept. Older scans refresh.
      loadState(state, country);
    });
    const refresh = () => {
      latest.current.forEach((country) => startScan(getState(country.id), country));
    };
    const timer = setInterval(refresh, REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const stale = latest.current.some((country) => {
        const state = getState(country.id);
        const at = state.snapshot?.updatedAt || 0;
        return Date.now() - at >= FRESH_MS;
      });
      if (stale) refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      states.forEach((state) => state.listeners.delete(listener));
      // Defer cancellation so a country that stays selected in the next render
      // can re-add its listener before the scan is stopped.
      queueMicrotask(() => {
        states.forEach((state) => {
          if (state.listeners.size === 0) cancelScan(state);
        });
      });
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [key]);

  return list.map((c) => getState(c.id));
}

/**
 * Join the scans of the selected countries into one snapshot. Every player
 * keeps the country that was scanned. Progress is summed across all selected
 * countries, and names the two active scans at this moment.
 */
export function mergeRankStates(countries = [], states = []) {
  const players = {};
  const names = {};
  const activeScans = [];
  let hasSnapshot = false;
  let updatedAt = 0;
  let scanning = false;
  let phase = 'idle';
  let done = 0;
  let total = 0;
  let error = '';
  let previousRanks = null;

  countries.forEach((country, index) => {
    const state = states[index];
    if (!state) return;
    Object.assign(names, state.names || {});
    if (!error && state.error) error = state.error;
    if (countries.length === 1) previousRanks = state.previousRanks || null;

    const snapshot = state.snapshot;
    const source = snapshot?.players || {};
    const count = Object.keys(source).length;
    if (snapshot) {
      hasSnapshot = true;
      updatedAt = Math.max(updatedAt, snapshot.updatedAt || 0);
      for (const [id, player] of Object.entries(source)) {
        players[id] = {
          ...player,
          id,
          countryId: country.id,
          countryCode: country.code,
          countryName: country.name
        };
      }
    }

    if (!state.scanning) {
      done += count;
      total += count;
      return;
    }
    scanning = true;
    const progress = state.progress || {};
    if (!state.active) {
      // Queued for a rescan: keep its last snapshot in the sum until it runs.
      done += count;
      total += count;
      return;
    }
    activeScans.push({
      id: country.id,
      name: country.name,
      code: country.code,
      phase: progress.phase || 'idle',
      done: progress.done || 0,
      total: progress.total || 0
    });
    if (progress.phase === 'citizens') {
      phase = 'citizens';
      total += progress.total || 0;
    } else if (progress.total > 0) {
      done += progress.done || 0;
      total += progress.total || 0;
    }
  });

  if (scanning && phase !== 'citizens') phase = 'players';
  return {
    snapshot: hasSnapshot ? { updatedAt, players } : null,
    scanning,
    progress: { phase, done, total, activeScans },
    error,
    names,
    previousRanks
  };
}

/** True while any country scan is reading live data. */
export function cancelScan(state) {
  if (!state || !state.scanning) return;
  state.cancelled = true;
  if (state.scanControl) state.scanControl.cancelled = true;
  // Drop the scan from the queue if it has not started yet.
  for (let i = scanQueue.length - 1; i >= 0; i--) {
    if (scanQueue[i].state === state) scanQueue.splice(i, 1);
  }
  // Queued scans never run executeScan, so reset them here.
  if (!state.active) {
    state.scanning = false;
    state.active = false;
    state.force = false;
    state.progress = EMPTY.progress;
    emit(state);
  }
}

export function cancelCountryScan(countryId) {
  cancelScan(getState(countryId));
}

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
