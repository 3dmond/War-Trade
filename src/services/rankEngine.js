// Country rank engine.
//
// Data source: the live game API only.
//  - user.getUsersByCountry        -> current citizens
//  - company.getCompanies          -> the companies each citizen owns
//  - employee.getCompanyEmployees  -> workers, with the game's own `estimate`
//  - company.getById               -> product code for companies with no workers
//  - manager.getByCompanyId        -> paid manager salary per company
//  - gameStat.getPpMoneyValueByItem -> the game's live money value per PP
//
// Numbers shown by the rank page come from those game metrics:
//   daily PP     = estimate.production * 24
//   daily value  = daily PP * game money-per-PP for the company's item
//   daily profit = daily value - wages (and the manager salary at company level)
//
// References used while building this engine:
//   API documentation: https://api2.warera.io/docs/
//   Company and production mechanics: https://warera.wiki/en/company
//   Production points: https://warera.wiki/en/production-point

import { api } from './wareraApi';
import { getItemValuePerPp, getGamePpValue } from '../data/marketMath';
import { resolveCountry } from '../data/wareraCountries';

export const PLAYER_TTL_MS = 5 * 60 * 1000;

function makeCancelledError() {
  const err = new Error('Scan cancelled');
  err.code = 'CANCELLED';
  return err;
}

// A batch call is one request against the API limit. 100 citizens per company
// call and 150 companies per workforce call stay under the URL length limit.
const CITIZEN_BATCH = 25;
const WORKFORCE_BATCH = 150;
const CONCURRENCY = 2;
const HISTORY_DEPTH = 100; // cases that keep a rank arrow

export const AGE_PRESETS = [
  { id: 'all', label: 'All ages' },
  { id: 'u20', label: 'Under 20', min: 0, max: 19 },
  { id: '20-25', label: '20-25', min: 20, max: 25 },
  { id: '26-30', label: '26-30', min: 26, max: 30 },
  { id: '31-40', label: '31-40', min: 31, max: 40 },
  { id: '41-50', label: '41-50', min: 41, max: 50 },
  { id: '51-60', label: '51-60', min: 51, max: 60 },
  { id: '61-70', label: '61-70', min: 61, max: 70 },
  { id: '70+', label: '70+', min: 71, max: 200 },
  { id: 'custom', label: 'Custom range' }
];

export const SEX_OPTIONS = [
  { id: 'all', label: 'All sexes' },
  { id: 'male', label: 'Male' },
  { id: 'female', label: 'Female' }
];

export function countryKey(countryId) {
  return `country:${countryId}`;
}

export async function fetchCitizens(countryId, { onCount, cancelled } = {}) {
  const ids = new Set();
  let cursor;
  do {
    if (cancelled?.()) throw makeCancelledError();
    let page = null;
    for (let attempt = 0; attempt < 6; attempt++) {
      page = await api.getUsersByCountryPage({ countryId, limit: 100, cursor });
      if (page) break;
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
    }
    if (!page) {
      throw new Error('Could not fetch the citizen list.');
    }
    (page.items || []).forEach((row) => {
      if (row?._id) ids.add(row._id);
    });
    onCount?.(ids.size);
    cursor = page.nextCursor;
  } while (cursor);
  return [...ids];
}

/** Company IDs for up to 100 citizens in one request. */
async function fetchCompanyIdsBulk(userIds) {
  if (userIds.length === 0) return new Map();
  const rows = await api.callTrpcBatch(userIds.map((userId) => ({
    endpoint: 'company.getCompanies',
    input: { userId, perPage: 100 }
  })));
  const map = new Map();
  const more = [];
  userIds.forEach((userId, i) => {
    const row = rows[i];
    if (row?.error) return;
    map.set(userId, Array.isArray(row?.data?.items) ? row.data.items : []);
    if (row?.data?.nextCursor) more.push({ userId, cursor: row.data.nextCursor });
  });
  // Only a rare citizen owns more than 100 companies.
  for (const entry of more) {
    let cursor = entry.cursor;
    while (cursor) {
      const page = await api.callTrpc('company.getCompanies', {
        userId: entry.userId,
        perPage: 100,
        cursor
      });
      if (!page) break;
      (page.items || []).forEach((id) => map.get(entry.userId).push(id));
      cursor = page.nextCursor;
    }
  }
  return map;
}

/**
 * Employees and managers for many companies: one request each per 150
 * companies. A company that failed is left out of the map, so its owner is
 * scanned again later instead of showing zeros.
 */
async function fetchWorkforceBulk(companyIds) {
  const workforce = new Map();
  for (let i = 0; i < companyIds.length; i += WORKFORCE_BATCH) {
    const slice = companyIds.slice(i, i + WORKFORCE_BATCH);
    const [employees, managers] = await Promise.all([
      api.callTrpcBatch(slice.map((companyId) => ({ endpoint: 'employee.getCompanyEmployees', input: { companyId } }))),
      api.callTrpcBatch(slice.map((companyId) => ({ endpoint: 'manager.getByCompanyId', input: { companyId } })))
    ]).catch(() => [null, null]);
    if (!Array.isArray(employees) || employees.length !== slice.length) continue;
    slice.forEach((companyId, i2) => {
      if (employees[i2]?.error) return;
      workforce.set(companyId, {
        employees: Array.isArray(employees[i2]?.data) ? employees[i2].data : [],
        manager: managers?.[i2]?.data || null
      });
    });
  }
  return workforce;
}

/**
 * Product codes for companies that have no workers. Their employees carry the
 * item code in `estimate.itemCode`; an empty company does not, so read it from
 * the company record itself. Batched like the workforce calls.
 */
async function fetchCompanyCodesBulk(companyIds) {
  const codes = new Map();
  for (let i = 0; i < companyIds.length; i += WORKFORCE_BATCH) {
    const slice = companyIds.slice(i, i + WORKFORCE_BATCH);
    let rows = null;
    try {
      rows = await api.callTrpcBatch(slice.map((companyId) => ({ endpoint: 'company.getById', input: { companyId } })));
    } catch {
      rows = null;
    }
    if (!Array.isArray(rows)) continue;
    rows.forEach((row, i2) => {
      const data = row?.data;
      const code = data?.itemCode || data?.recipe?.id || data?.recipeCode || null;
      if (code) codes.set(slice[i2], code);
    });
  }
  return codes;
}

function number(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function round(value, digits) {
  return Number(value.toFixed(digits));
}

/** Build one citizen record from already fetched companies and workforce. */
function buildPlayerRecord(userId, companyRows, ppMoney) {
  const companies = [];
  const workers = [];

  companyRows.forEach(({ companyId, employees, manager, itemCode: companyItemCode }) => {
    const rows = (employees || []).map((e) => {
      const itemCode = e?.estimate?.itemCode || null;
      const rate = number(itemCode && ppMoney?.[itemCode] ? getGamePpValue(itemCode, ppMoney) : undefined, getItemValuePerPp(itemCode));
      const dailyPp = number(e?.estimate?.production) * 24;
      const dailyWage = number(e?.estimate?.wage, number(e?.wage)) * 24;
      const dailyValue = dailyPp * rate;
      const country = resolveCountry(e?.nationality);
      const nationalityCode = country?.code && country.code !== 'HQ' ? country.code : null;
      return {
        id: e?._id,
        name: e?.name || '',
        age: number(e?.age, null),
        sex: e?.gender === 'female' ? 'female' : 'male',
        nationalityId: e?.nationality || null,
        nationalityCode,
        nationalityName: nationalityCode ? country.name : null,
        itemCode,
        dailyPp: round(dailyPp, 2),
        dailyWage: round(dailyWage, 2),
        dailyValue: round(dailyValue, 2),
        dailyProfit: round(dailyValue - dailyWage, 2),
        potential: number(e?.potential, null),
        happiness: number(e?.happinessBreakdown?.value, null),
        retireInDays: number(e?.retireInDays, null),
        traits: (e?.traits || []).map((t) => t?.code || t).filter(Boolean),
        companyId
      };
    });

    const workerProfit = rows.reduce((sum, w) => sum + w.dailyProfit, 0);
    const managerDailyPay = number(manager?.hourlyWage) * 24;

    companies.push({
      id: companyId,
      // The first employee may lack an estimate item code; use any row that has
      // it, then the company record's own item code.
      itemCode: rows.find((r) => r.itemCode)?.itemCode || companyItemCode || null,
      workerCount: rows.length,
      dailyPp: round(rows.reduce((sum, w) => sum + w.dailyPp, 0), 2),
      // Gross output value and the wages the company pays its workers.
      dailyValue: round(rows.reduce((sum, w) => sum + w.dailyValue, 0), 2),
      dailyWage: round(rows.reduce((sum, w) => sum + w.dailyWage, 0), 2),
      dailyProfit: round(workerProfit - managerDailyPay, 2),
      managerDailyPay: round(managerDailyPay, 2)
    });

    rows.forEach((w) => workers.push(w));
  });

  return {
    id: userId,
    scannedAt: Date.now(),
    companyCount: companies.length,
    workerCount: workers.length,
    dailyPp: round(companies.reduce((sum, c) => sum + c.dailyPp, 0), 2),
    dailyProfit: round(companies.reduce((sum, c) => sum + c.dailyProfit, 0), 2),
    dailyRevenue: round(companies.reduce((sum, c) => sum + (c.dailyValue || 0), 0), 2),
    dailySalary: round(companies.reduce((sum, c) => sum + (c.dailyWage || 0), 0), 2),
    companies,
    workers
  };
}

/**
 * Scan (or refresh) one country. Citizens that are still fresh are kept; stale
 * or unknown citizens are re-read. Pass `snapshot: null` for a full rescan.
 */
export async function scanCountry({ country, snapshot, ppMoney, onProgress, onPartial, cancelled }) {
  const next = { updatedAt: Date.now(), players: {} };

  onProgress?.({ phase: 'citizens', done: 0, total: 0 });
  const citizens = await fetchCitizens(country.id, {
    onCount: (n) => onProgress?.({ phase: 'citizens', done: n, total: n }),
    cancelled
  });
  if (cancelled?.()) throw makeCancelledError();
  if (citizens.length === 0) {
    const err = new Error('The game returned no citizens for this country.');
    err.code = 'NO_CITIZENS';
    throw err;
  }

  const previous = snapshot?.players || {};
  const queue = [];
  citizens.forEach((id) => {
    const old = previous[id];
    if (old) next.players[id] = old;
    const hasUnknownProduct = (old?.companies || []).some((c) => !c.itemCode);
    if (!old || Date.now() - (old.scannedAt || 0) >= PLAYER_TTL_MS || hasUnknownProduct) queue.push(id);
  });
  // Citizens that owned companies before come first, so usable ranks show early.
  queue.sort((a, b) => (previous[b]?.companyCount || 0) - (previous[a]?.companyCount || 0));

  const total = citizens.length;
  let done = total - queue.length;
  const publish = () => {
    next.updatedAt = Date.now();
    onProgress?.({ phase: 'players', done, total });
    onPartial?.(next);
  };
  onProgress?.({ phase: 'players', done, total });

  const scanChunk = async (userIds) => {
    if (cancelled?.()) throw makeCancelledError();
    let companyMap = new Map();
    try {
      companyMap = await fetchCompanyIdsBulk(userIds);
    } catch (err) {
      console.warn('Company batch failed:', err.message);
    }
    const companyIds = [...new Set(userIds.flatMap((id) => companyMap.get(id) || []))];
    const workforce = companyIds.length ? await fetchWorkforceBulk(companyIds) : new Map();

    // A company with no workers has no employee estimate to read the product
    // from. Fill its code from the company record so no company is "unknown".
    const noCode = companyIds.filter((companyId) => {
      const wf = workforce.get(companyId);
      if (!wf) return false;
      return !(wf.employees || []).some((e) => e?.estimate?.itemCode);
    });
    if (noCode.length > 0) {
      const codes = await fetchCompanyCodesBulk(noCode);
      noCode.forEach((companyId) => {
        const wf = workforce.get(companyId);
        if (wf && codes.get(companyId)) wf.itemCode = codes.get(companyId);
      });
    }

    const retry = [];
    userIds.forEach((userId) => {
      const ids = companyMap.get(userId);
      if (!ids || ids.some((companyId) => !workforce.has(companyId))) {
        retry.push(userId);
        return;
      }
      next.players[userId] = buildPlayerRecord(userId, ids.map((companyId) => ({
        companyId,
        ...workforce.get(companyId)
      })), ppMoney);
      done += 1;
    });
    publish();
    return retry;
  };

  const runChunks = async (list) => {
    if (cancelled?.()) throw makeCancelledError();
    const chunks = [];
    for (let i = 0; i < list.length; i += CITIZEN_BATCH) chunks.push(list.slice(i, i + CITIZEN_BATCH));
    const failed = [];
    let index = 0;
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chunks.length) }, async () => {
      while (index < chunks.length) {
        if (cancelled?.()) throw makeCancelledError();
        failed.push(...(await scanChunk(chunks[index++])));
      }
    }));
    return failed;
  };

  if (cancelled?.()) throw makeCancelledError();
  let failed = await runChunks(queue);
  if (cancelled?.()) throw makeCancelledError();
  if (failed.length > 0) {
    // One second pass recovers calls that fell into a rate window.
    await new Promise((r) => setTimeout(r, 5000));
    failed = await runChunks(failed);
  }
  // A citizen whose calls never answered still counts, so progress can finish.
  failed.forEach((userId) => {
    next.players[userId] ||= buildPlayerRecord(userId, [], ppMoney);
    done += 1;
  });

  next.updatedAt = Date.now();
  onProgress?.({ phase: 'players', done: Math.max(done, total), total });
  onPartial?.(next);
  return next;
}

/**
 * Scan a single player's companies and workforce so they can be dropped into
 * another country's rankings without scanning their entire home country.
 */
export async function scanSinglePlayer(userId) {
  if (!userId) return null;
  const ppMoney = await api.getPpMoneyValues().catch(() => ({}));
  const companyMap = await fetchCompanyIdsBulk([userId]);
  const companyIds = companyMap.get(userId) || [];
  const workforce = companyIds.length ? await fetchWorkforceBulk(companyIds) : new Map();
  const noCode = companyIds.filter((companyId) => {
    const wf = workforce.get(companyId);
    if (!wf) return false;
    return !(wf.employees || []).some((e) => e?.estimate?.itemCode);
  });
  if (noCode.length > 0) {
    const codes = await fetchCompanyCodesBulk(noCode);
    noCode.forEach((companyId) => {
      const wf = workforce.get(companyId);
      if (wf && codes.get(companyId)) wf.itemCode = codes.get(companyId);
    });
  }
  return buildPlayerRecord(
    userId,
    companyIds.map((companyId) => ({ companyId, ...(workforce.get(companyId) || {}) })),
    ppMoney
  );
}

function matchesAge(worker, filters) {
  if (!filters?.age || filters.age === 'all') return true;
  if (worker.age === null || worker.age === undefined) return false;
  if (filters.age === 'custom') {
    const num = (value, fallback) => (value === '' || value === null || value === undefined ? fallback : Number(value));
    const min = num(filters.customMin, 0);
    const max = num(filters.customMax, 999);
    if (Number.isNaN(min) || Number.isNaN(max)) return true;
    return worker.age >= min && worker.age <= max;
  }
  const preset = AGE_PRESETS.find((p) => p.id === filters.age);
  return !preset || preset.min === undefined || (worker.age >= preset.min && worker.age <= preset.max);
}

export function filterWorkers(workers, filters = {}) {
  return workers.filter((w) => {
    if (!matchesAge(w, filters)) return false;
    if (filters.sex && filters.sex !== 'all' && w.sex !== filters.sex) return false;
    if (filters.nationality && filters.nationality !== 'all' && w.nationalityId !== filters.nationality) return false;
    return true;
  });
}

function byDesc(key) {
  return (a, b) => (b[key] || 0) - (a[key] || 0);
}

export function snapshotPlayers(snapshot) {
  return Object.values(snapshot?.players || {});
}

export function snapshotWorkers(snapshot) {
  const rows = [];
  snapshotPlayers(snapshot).forEach((p) => {
    (p.workers || []).forEach((w) => rows.push({ ...w, ownerId: p.id }));
  });
  return rows;
}

export function snapshotCompanies(snapshot) {
  const rows = [];
  snapshotPlayers(snapshot).forEach((p) => {
    (p.companies || []).forEach((c) => rows.push({ ...c, ownerId: p.id }));
  });
  return rows;
}

/** Median of a list of numbers. */
function median(values) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Product breakdown for a group of companies (for the Companies board charts).
 * Works on ranked company rows: { id, ownerId, itemCode, workerCount, dailyPp,
 * dailyValue, dailyWage, managerDailyPay, dailyProfit, rank }.
 */
export function buildCompanyBreakdown(companies = []) {
  const list = Array.isArray(companies) ? companies : [];
  const byProduct = new Map();
  let totalProfit = 0;
  let totalRevenue = 0;
  let totalWage = 0;
  let totalPp = 0;
  let totalWorkers = 0;
  let lossCount = 0;

  list.forEach((c) => {
    const code = c.itemCode || 'unknown';
    const profit = number(c.dailyProfit, 0);
    const revenue = number(c.dailyValue, 0);
    const wage = number(c.dailyWage, 0) + number(c.managerDailyPay, 0);
    const pp = number(c.dailyPp, 0);
    const workers = number(c.workerCount, 0);

    totalProfit += profit;
    totalRevenue += revenue;
    totalWage += wage;
    totalPp += pp;
    totalWorkers += workers;
    if (profit < 0) lossCount += 1;

    let item = byProduct.get(code);
    if (!item) {
      item = {
        itemCode: code,
        count: 0,
        profits: [],
        totalProfit: 0,
        totalRevenue: 0,
        totalWage: 0,
        totalPp: 0,
        workers: 0,
        lossCount: 0,
        best: null
      };
      byProduct.set(code, item);
    }
    item.count += 1;
    item.profits.push(profit);
    item.totalProfit += profit;
    item.totalRevenue += revenue;
    item.totalWage += wage;
    item.totalPp += pp;
    item.workers += workers;
    if (profit < 0) item.lossCount += 1;
    if (!item.best || profit > item.best.dailyProfit) {
      item.best = { id: c.id, ownerId: c.ownerId, dailyProfit: profit };
    }
  });

  const products = [...byProduct.values()]
    .map((p) => ({
      itemCode: p.itemCode,
      count: p.count,
      share: list.length ? p.count / list.length : 0,
      totalProfit: round(p.totalProfit, 2),
      avgProfit: round(p.totalProfit / p.count, 2),
      medianProfit: round(median(p.profits), 2),
      totalRevenue: round(p.totalRevenue, 2),
      totalWage: round(p.totalWage, 2),
      totalPp: round(p.totalPp, 2),
      workers: p.workers,
      lossCount: p.lossCount,
      margin: p.totalRevenue > 0 ? p.totalProfit / p.totalRevenue : null,
      best: p.best
    }))
    .sort((a, b) => b.totalProfit - a.totalProfit);

  const topCompanies = list
    .slice()
    .sort((a, b) => number(b.dailyProfit, 0) - number(a.dailyProfit, 0))
    .slice(0, 8)
    .map((c) => ({
      id: c.id,
      ownerId: c.ownerId,
      itemCode: c.itemCode || 'unknown',
      dailyProfit: round(number(c.dailyProfit, 0), 2)
    }));

  return {
    totalCompanies: list.length,
    totalProfit: round(totalProfit, 2),
    totalRevenue: round(totalRevenue, 2),
    totalWage: round(totalWage, 2),
    totalPp: round(totalPp, 2),
    totalWorkers,
    lossCount,
    avgProfit: list.length ? round(totalProfit / list.length, 2) : 0,
    medianProfit: round(median(list.map((c) => number(c.dailyProfit, 0))), 2),
    margin: totalRevenue > 0 ? totalProfit / totalRevenue : null,
    products,
    topCompanies
  };
}

/** Top 30 for every board, ready for display. */
export function buildRankings(snapshot, filters = {}, workerMetric = 'production') {
  const players = snapshotPlayers(snapshot).map((p) => {
    const companies = p.companies || [];
    const bestProfit = companies.reduce((best, c) => (
      !best || (c.dailyProfit || 0) > (best.dailyProfit || 0) ? c : best
    ), null);
    const bestPp = companies.reduce((best, c) => (
      !best || (c.dailyPp || 0) > (best.dailyPp || 0) ? c : best
    ), null);
    return {
      ...p,
      bestCompanyProfit: bestProfit?.dailyProfit || 0,
      bestCompanyProfitId: bestProfit?.id || null,
      bestCompanyPp: bestPp?.dailyPp || 0,
      bestCompanyPpId: bestPp?.id || null
    };
  });
  const allWorkers = snapshotWorkers(snapshot);
  // Older saved scans carry no company revenue or wage totals, so rebuild
  // them from the workers on the books.
  const workerTotals = new Map();
  allWorkers.forEach((w) => {
    const item = workerTotals.get(w.companyId) || { value: 0, wage: 0 };
    item.value += w.dailyValue || 0;
    item.wage += w.dailyWage || 0;
    workerTotals.set(w.companyId, item);
  });
  const workers = filterWorkers(allWorkers, filters);
  const companies = snapshotCompanies(snapshot).map((c) => {
    const totals = workerTotals.get(c.id);
    const dailyValue = typeof c.dailyValue === 'number' ? c.dailyValue : (totals?.value || 0);
    const dailyWage = typeof c.dailyWage === 'number' ? c.dailyWage : (totals?.wage || 0);
    const managerDailyPay = typeof c.managerDailyPay === 'number' ? c.managerDailyPay : 0;
    const dailyProfit = typeof c.dailyProfit === 'number'
      ? c.dailyProfit
      : (dailyValue - dailyWage - managerDailyPay);
    return {
      ...c,
      dailyValue,
      dailyWage,
      managerDailyPay,
      dailyProfit
    };
  });

  // Show every citizen and company. The page paginates the list.
  const rankCitizens = (rows) => rows.map((row, i) => ({ ...row, rank: i + 1 }));
  const rank = (rows) => rows.map((row, i) => ({ ...row, rank: i + 1 }));

  const workerRows = rank(workers.slice().sort(byDesc(workerMetric === 'profit' ? 'dailyProfit' : 'dailyPp')));

  return {
    playerProduction: rankCitizens(players.slice().sort(byDesc('dailyPp'))),
    playerProfit: rankCitizens(players.slice().sort(byDesc('dailyProfit'))),
    playerRevenue: rankCitizens(players.slice().sort(byDesc('dailyRevenue'))),
    playerSalaries: rankCitizens(players.slice().sort(byDesc('dailySalary'))),
    // One workers board. The sort key follows the chosen filter, and both
    // production and profit stay in every row.
    workerRows,
    companyProfit: rank(companies.slice().sort(byDesc('dailyProfit'))),
    workerPoolSize: workers.length,
    citizenCount: players.length
  };
}

/** Rank of every citizen, worker and company on all five boards (for compare). */
export function buildRankMaps(snapshot) {
  const maps = { player: {}, worker: {}, company: {} };
  const place = (bucket, rows, key, metric) => {
    rows.slice().sort(byDesc(key)).forEach((row, i) => {
      maps[bucket][row.id] = { ...(maps[bucket][row.id] || {}), [metric]: i + 1 };
    });
  };
  const players = snapshotPlayers(snapshot);
  const workers = snapshotWorkers(snapshot);
  const companies = snapshotCompanies(snapshot);

  place('player', players, 'dailyPp', 'production');
  place('player', players, 'dailyProfit', 'profit');
  place('worker', workers, 'dailyPp', 'production');
  place('worker', workers, 'dailyProfit', 'profit');
  place('company', companies, 'dailyProfit', 'profit');

  // Each owner's best worker and best company, for the comparison rows.
  const bestOfOwner = (rows, key, metric) => {
    rows.slice().sort(byDesc(key)).forEach((row, i) => {
      const owner = maps.player[row.ownerId] || (maps.player[row.ownerId] = {});
      if (!owner[metric] || i + 1 < owner[metric]) owner[metric] = i + 1;
    });
  };
  bestOfOwner(workers, 'dailyPp', 'workerProduction');
  bestOfOwner(workers, 'dailyProfit', 'workerProfit');
  bestOfOwner(companies, 'dailyProfit', 'companyProfit');

  return maps;
}

/**
 * Ranks of the top cases only, kept between scans. The next scan compares its
 * ranks with this map to show how far each case moved.
 */
export function buildRankHistory(snapshot) {
  const top = (rows, key) => {
    const map = {};
    rows.slice().sort(byDesc(key)).slice(0, HISTORY_DEPTH).forEach((row, i) => {
      map[row.id] = i + 1;
    });
    return map;
  };
  const players = snapshotPlayers(snapshot);
  const workers = snapshotWorkers(snapshot);
  return {
    updatedAt: Date.now(),
    player: { production: top(players, 'dailyPp'), profit: top(players, 'dailyProfit'), revenue: top(players, 'dailyRevenue'), salaries: top(players, 'dailySalary') },
    worker: { production: top(workers, 'dailyPp'), profit: top(workers, 'dailyProfit') },
    company: {
      profit: top(snapshotCompanies(snapshot), 'dailyProfit'),
      revenue: top(snapshotCompanies(snapshot), 'dailyValue'),
      salaries: top(snapshotCompanies(snapshot), 'dailyWage')
    }
  };
}
