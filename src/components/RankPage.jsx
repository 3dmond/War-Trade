import React, { useEffect, useMemo, useState } from 'react';
import {
  Trophy,
  RefreshCw,
  Zap,
  Coins,
  Users,
  Building2,
  Loader2
} from 'lucide-react';
import { api } from '../services/wareraApi';
import {
  AGE_PRESETS,
  SEX_OPTIONS,
  buildRankings,
  snapshotPlayers,
  filterWorkers,
  snapshotWorkers
} from '../services/rankEngine';
import { ensureNames, refreshRank, useCountryRank } from '../services/rankStore';
import { getCountryFlag } from '../data/wareraCountries';
import { WARERA_COUNTRIES } from '../data/wareraCountriesData';
import { RECIPES } from '../data/gameData';

const BOARDS = [
  {
    id: 'playerProduction',
    label: 'Citizen Production',
    short: 'Production',
    caption: 'Citizens whose companies produce the most per day (all workers).',
    icon: Zap,
    type: 'player',
    metricKey: 'production',
    unit: 'PP/day'
  },
  {
    id: 'playerProfit',
    label: 'Citizen Profit',
    short: 'Profit',
    caption: 'Citizens whose companies earn the most profit per day (all workers).',
    icon: Coins,
    type: 'player',
    metricKey: 'profit',
    unit: 'per day'
  },
  {
    id: 'workers',
    label: 'Workers',
    short: 'Workers',
    caption: 'Workers in citizens\u2019 companies. Sort by production or by the money they earn their owner.',
    icon: Users,
    type: 'worker',
    metricKey: 'production',
    unit: 'PP/day'
  },
  {
    id: 'companyProfit',
    label: 'Companies',
    short: 'Companies',
    caption: 'The single most profitable company per day, with 7-day and 30-day estimates.',
    icon: Building2,
    type: 'company',
    metricKey: 'profit',
    unit: 'per day'
  }
];

const ITEM_NAMES = RECIPES.reduce((acc, r) => {
  acc[r.id] = r.name;
  return acc;
}, {});

function money(value) {
  const v = typeof value === 'number' ? value : 0;
  const sign = v < 0 ? '-' : '';
  return `${sign}${Math.abs(v).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}

function pp(value) {
  return (typeof value === 'number' ? value : 0).toLocaleString(undefined, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  });
}

function timeAgo(timestamp) {
  if (!timestamp) return 'not synced yet';
  const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
  if (seconds < 45) return 'just now';
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  return `${Math.round(seconds / 3600)} h ago`;
}

function initials(name) {
  return (name || '?').replace(/[^a-zA-Z0-9]/g, '').charAt(0).toUpperCase() || '?';
}

// Money: green when it grows, red when it falls, blue when it is zero.
function moneyTone(value) {
  const v = typeof value === 'number' ? value : 0;
  if (v > 0) return 'text-emerald-700';
  if (v < 0) return 'text-rose-600';
  return 'text-blue-600';
}

// A whole-row tint for a rank move. Light, so the text stays easy to read.
function rowTone(previous, rank) {
  if (!previous || previous === rank) return '';
  return previous > rank ? 'bg-emerald-50/70' : 'bg-rose-50/70';
}

function Avatar({ src, name, size = 'w-7 h-7' }) {
  if (src) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        className={`${size} rounded-full object-cover shrink-0 border border-slate-200 bg-slate-100`}
      />
    );
  }
  return (
    <div className={`${size} rounded-full bg-slate-900 text-white flex items-center justify-center text-[10px] font-black shrink-0`}>
      {initials(name)}
    </div>
  );
}

function RankBadge({ rank }) {
  const base = 'inline-flex items-center justify-center w-7 h-7 rounded-lg text-[11px] font-black font-mono border';
  if (rank === 1) return <span className={`${base} bg-amber-100 text-amber-800 border-amber-300`}>1</span>;
  if (rank === 2) return <span className={`${base} bg-slate-100 text-slate-700 border-slate-300`}>2</span>;
  if (rank === 3) return <span className={`${base} bg-orange-100 text-orange-800 border-orange-300`}>3</span>;
  return <span className={`${base} bg-slate-50 text-slate-500 border-slate-200`}>{rank}</span>;
}

function RankMove({ previous, rank }) {
  if (!previous || previous === rank) return null;
  const delta = previous - rank;
  return (
    <span
      title={`Was #${previous} on the previous scan`}
      className={`text-[9px] font-bold font-mono ${delta > 0 ? 'text-emerald-600' : 'text-rose-500'}`}
    >
      {delta > 0 ? '▲' : '▼'}{Math.abs(delta)}
    </span>
  );
}

function Flag({ code }) {
  if (!code) return <span className="text-slate-300">🌐</span>;
  return <span className="mr-1.5">{getCountryFlag(code) || '🌐'}</span>;
}

function EmptyState({ text }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center p-10 text-slate-500">
      <Trophy className="w-8 h-8 text-slate-300 mb-3" />
      <p className="text-sm max-w-md">{text}</p>
    </div>
  );
}

export default function RankPage({ currentUser }) {
  const [countries, setCountries] = useState([]);
  const [countryId, setCountryId] = useState(null);
  const [boardId, setBoardId] = useState('playerProduction');
  // One workers board, two sort filters. The same two columns stay on screen.
  const [workerMetric, setWorkerMetric] = useState('production');
  const [filters, setFilters] = useState({
    age: 'all',
    customMin: '',
    customMax: '',
    nationality: 'all',
    sex: 'all'
  });

  // Live country list (also carries current population for the header).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const live = await api.getAllCountries();
      if (cancelled) return;
      // The live list carries the current population. The stored list fills any
      // country the live call leaves out, so every country is always shown.
      const byId = new Map();
      (Array.isArray(live) ? live : []).forEach((c) => {
        if (!c?._id) return;
        byId.set(c._id, {
          id: c._id,
          name: c.name,
          code: (c.code || 'HQ').toUpperCase(),
          population: c.currentPopulation ?? null
        });
      });
      Object.values(WARERA_COUNTRIES).forEach((c) => {
        if (byId.has(c.id)) return;
        byId.set(c.id, { id: c.id, name: c.name, code: (c.code || 'HQ').toUpperCase(), population: null });
      });
      setCountries([...byId.values()].sort((a, b) => a.name.localeCompare(b.name)));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedCountry = useMemo(() => {
    if (countries.length === 0) return null;
    return countries.find((c) => c.id === countryId)
      || countries.find((c) => c.id === currentUser?.country)
      || countries[0];
  }, [countries, countryId, currentUser?.country]);

  useEffect(() => {
    if (!countryId && selectedCountry) setCountryId(selectedCountry.id);
  }, [countryId, selectedCountry]);

  const scanCountryInfo = useMemo(() => (selectedCountry
    ? {
        id: selectedCountry.id,
        name: selectedCountry.name,
        code: selectedCountry.code,
        population: selectedCountry.population
      }
    : null), [
    selectedCountry?.id,
    selectedCountry?.name,
    selectedCountry?.code,
    selectedCountry?.population
  ]);

  // The one shared country scan: cached at once, refreshed when it is old.
  const { snapshot, scanning, progress, error, names, previousRanks } = useCountryRank(scanCountryInfo);

  const handleCountryChange = (id) => {
    setCountryId(id);
    setFilters({ age: 'all', customMin: '', customMax: '', nationality: 'all', sex: 'all' });
  };

  const board = BOARDS.find((b) => b.id === boardId) || BOARDS[0];
  const rankings = useMemo(
    () => buildRankings(snapshot, filters, workerMetric),
    [snapshot, filters, workerMetric]
  );
  const rows = board.type === 'worker' ? (rankings.workerRows || []) : (rankings[boardId] || []);
  const metricKey = board.type === 'worker' ? workerMetric : board.metricKey;

  const allWorkers = useMemo(
    () => (snapshot ? filterWorkers(snapshotWorkers(snapshot), filters) : []),
    [snapshot, filters]
  );
  const nationalityOptions = useMemo(() => {
    const map = new Map();
    (snapshot ? snapshotWorkers(snapshot) : []).forEach((w) => {
      if (!w.nationalityId || map.has(w.nationalityId)) return;
      map.set(w.nationalityId, {
        id: w.nationalityId,
        label: w.nationalityName || 'Unknown',
        code: w.nationalityCode
      });
    });
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [snapshot]);

  const totals = useMemo(() => {
    const players = snapshot ? snapshotPlayers(snapshot) : [];
    return {
      citizens: players.length,
      workers: players.reduce((sum, p) => sum + (p.workerCount || 0), 0),
      companies: players.reduce((sum, p) => sum + (p.companyCount || 0), 0),
      profit: players.reduce((sum, p) => sum + (p.dailyProfit || 0), 0)
    };
  }, [snapshot]);

  // Names for the rows on screen. The shared store keeps them for next time.
  useEffect(() => {
    if (!snapshot || !selectedCountry?.id) return;
    const playerIds = new Set();
    const companyIds = new Set();
    rows.forEach((row) => {
      if (board.type === 'worker') {
        playerIds.add(row.ownerId);
        companyIds.add(row.companyId);
      } else if (board.type === 'company') {
        playerIds.add(row.ownerId);
        companyIds.add(row.id);
      } else {
        playerIds.add(row.id);
        if (row.bestCompanyPpId) companyIds.add(row.bestCompanyPpId);
        if (row.bestCompanyProfitId) companyIds.add(row.bestCompanyProfitId);
      }
    });
    ensureNames(selectedCountry.id, { players: [...playerIds], companies: [...companyIds] });
  }, [snapshot, board.id, selectedCountry?.id, rows]);

  const playerName = (id) => names[`p:${id}`] || '…';
  const playerAvatar = (id) => names[`pa:${id}`] || '';
  const companyName = (id) => names[`c:${id}`] || '…';
  const previousRank = (id) => previousRanks?.[board.type]?.[metricKey]?.[id] || null;

  const progressPct = progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;
  const workerBoard = board.type === 'worker';

  return (
    <div className="h-full min-h-0 flex flex-col bg-[#f8fafc]">
      {/* Toolbar */}
      <div className="bg-white border-b border-slate-200/80 px-3 sm:px-5 py-2.5 flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <select
              value={selectedCountry?.id || ''}
              onChange={(e) => handleCountryChange(e.target.value)}
              className="appearance-none pl-2.5 pr-7 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-200 max-w-[220px]"
              title="Country"
            >
              {countries.map((c) => (
                <option key={c.id} value={c.id}>
                  {getCountryFlag(c.code)} {c.name}
                </option>
              ))}
            </select>
          </div>

          <button
            onClick={() => refreshRank(scanCountryInfo)}
            disabled={scanning}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            title="Rescan the live game data now"
          >
            {scanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{scanning ? 'Syncing' : 'Refresh'}</span>
          </button>

          <span className="text-[10px] text-slate-500 font-mono hidden md:inline">
            {scanning
              ? progress.phase === 'citizens'
                ? `Reading citizens… ${progress.total.toLocaleString()}`
                : `Scanning ${progress.done.toLocaleString()} / ${progress.total.toLocaleString()} citizens`
              : `Synced ${timeAgo(snapshot?.updatedAt)}`}
          </span>
        </div>
      </div>

      {/* Progress strip */}
      {scanning && (
        <div className="h-1 bg-slate-100">
          <div
            className="h-full bg-gradient-to-r from-amber-400 to-amber-600 transition-all"
            style={{ width: `${progress.phase === 'citizens' ? 3 : progressPct}%` }}
          />
        </div>
      )}

      {/* Country summary */}
      <div className="px-3 sm:px-5 py-2.5 bg-white border-b border-slate-200/70 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] font-mono text-slate-600">
        <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
          <Flag code={selectedCountry?.code} />
          {selectedCountry?.name || '—'}
        </span>
        <span>Population <b className="text-slate-900">{selectedCountry?.population?.toLocaleString() ?? '—'}</b></span>
        <span>Scanned <b className="text-slate-900">{totals.citizens.toLocaleString()}</b></span>
        <span>Workers <b className="text-slate-900">{totals.workers.toLocaleString()}</b></span>
        <span>Companies <b className="text-slate-900">{totals.companies.toLocaleString()}</b></span>
        <span>
          Country profit/day{' '}
          <b className={moneyTone(totals.profit)}>{money(totals.profit)}</b>
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${scanning ? 'bg-emerald-500 animate-pulse' : 'bg-emerald-500'}`} />
          {scanning ? 'Live scan running' : 'Live'}
        </span>
      </div>

      {/* Boards */}
      <div className="px-3 sm:px-5 pt-3">
        <div className="flex gap-1.5 overflow-x-auto pb-2">
          {BOARDS.map((b) => {
            const Icon = b.icon;
            const active = b.id === boardId;
            return (
              <button
                key={b.id}
                onClick={() => setBoardId(b.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {b.short}
              </button>
            );
          })}
        </div>
        <div className="text-[11px] text-slate-500 pb-2">
          {workerBoard
            ? `Workers in citizens\u2019 companies, sorted by ${workerMetric === 'profit' ? 'the money they earn their owner' : 'production'}.`
            : board.caption} Top 30 only. Arrows show the move since the previous scan; green rows moved up, red rows moved down.
        </div>
      </div>

      {/* Worker filters */}
      {workerBoard && (
        <div className="px-3 sm:px-5 pb-2 flex flex-wrap items-center gap-2 text-[11px]">
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => setWorkerMetric('production')}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                workerMetric === 'production' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sort by production
            </button>
            <button
              type="button"
              onClick={() => setWorkerMetric('profit')}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                workerMetric === 'profit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sort by profit
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-semibold">Age</span>
            <select
              value={filters.age}
              onChange={(e) => setFilters((f) => ({ ...f, age: e.target.value }))}
              className="px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-800 font-medium"
            >
              {AGE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
            {filters.age === 'custom' && (
              <span className="flex items-center gap-1">
                <input
                  type="number"
                  min="0"
                  placeholder="from"
                  value={filters.customMin}
                  onChange={(e) => setFilters((f) => ({ ...f, customMin: e.target.value }))}
                  className="w-16 px-1.5 py-1 rounded-md border border-slate-200 bg-white"
                />
                <span className="text-slate-400">–</span>
                <input
                  type="number"
                  min="0"
                  placeholder="to"
                  value={filters.customMax}
                  onChange={(e) => setFilters((f) => ({ ...f, customMax: e.target.value }))}
                  className="w-16 px-1.5 py-1 rounded-md border border-slate-200 bg-white"
                />
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-semibold">Nationality</span>
            <select
              value={filters.nationality}
              onChange={(e) => setFilters((f) => ({ ...f, nationality: e.target.value }))}
              className="px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-800 font-medium max-w-[190px]"
            >
              <option value="all">All nationalities</option>
              {nationalityOptions.map((n) => (
                <option key={n.id} value={n.id}>
                  {getCountryFlag(n.code)} {n.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-semibold">Sex</span>
            <select
              value={filters.sex}
              onChange={(e) => setFilters((f) => ({ ...f, sex: e.target.value }))}
              className="px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-800 font-medium"
            >
              {SEX_OPTIONS.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </div>

          <span className="text-slate-400 ml-auto">
            {allWorkers.length.toLocaleString()} workers match
          </span>
        </div>
      )}

      {/* Leaderboard */}
      <div className="flex-1 min-h-0 overflow-auto px-3 sm:px-5 pb-24">
        {!snapshot && !error && (
          <div className="flex items-center justify-center p-14 text-slate-500 text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading live rank data…
          </div>
        )}

        {error && !scanning && (
          <div className="m-4 p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs">
            {error} Try another country or press Refresh.
          </div>
        )}

        {snapshot && rows.length === 0 && !error && (
          <EmptyState
            text={workerBoard
              ? 'No workers match these filters. Widen the age, nationality or sex filter.'
              : 'No citizens with companies are known yet. The live scan may still be running.'}
          />
        )}

        {rows.length > 0 && (
          <div className="mt-1 bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              {board.type === 'player' && (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                    <tr>
                      <th className="text-left px-3 py-2.5 w-14">Rank</th>
                      <th className="text-left px-3 py-2.5">Citizen</th>
                      <th className="text-right px-3 py-2.5">{board.metricKey === 'production' ? 'Production / day' : 'Profit / day'}</th>
                      <th className="text-right px-3 py-2.5">
                        Best company ({board.metricKey === 'production' ? 'production' : 'profit'})
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id} className={`border-t border-slate-100 ${rowTone(previousRank(row.id), row.rank) || 'hover:bg-slate-50/70'}`}>
                        <td className="px-3 py-2">
                          <div className="flex flex-col items-start gap-0.5">
                            <RankBadge rank={row.rank} />
                            <RankMove previous={previousRank(row.id)} rank={row.rank} />
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <Avatar src={playerAvatar(row.id)} name={playerName(row.id)} />
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate max-w-[170px]">
                                {playerName(row.id)}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                                <Flag code={selectedCountry?.code} />
                                citizen
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                          {board.metricKey === 'production'
                            ? `${pp(row.dailyPp)} PP`
                            : <span className={moneyTone(row.dailyProfit)}>{money(row.dailyProfit)}</span>}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {(() => {
                            const isPp = board.metricKey === 'production';
                            const id = isPp ? row.bestCompanyPpId : row.bestCompanyProfitId;
                            const value = isPp ? row.bestCompanyPp : row.bestCompanyProfit;
                            if (!id) return <span className="text-slate-300">—</span>;
                            return (
                              <div className="flex flex-col items-end leading-tight">
                                <span className="truncate max-w-[150px] text-slate-700">{companyName(id)}</span>
                                <span className={`text-[10px] font-bold ${isPp ? 'text-slate-500' : moneyTone(value)}`}>
                                  {isPp ? `${pp(value)} PP` : money(value)}
                                </span>
                              </div>
                            );
                          })()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {board.type === 'worker' && (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                    <tr>
                      <th className="text-left px-3 py-2.5 w-14">Rank</th>
                      <th className="text-left px-3 py-2.5">Worker</th>
                      <th className="text-left px-3 py-2.5">Owner</th>
                      <th className="text-left px-3 py-2.5">Company</th>
                      <th className="text-right px-3 py-2.5">
                        Production / day {workerMetric === 'production' && <span className="text-slate-900">↓</span>}
                      </th>
                      <th className="text-right px-3 py-2.5">Wage / day</th>
                      <th className="text-right px-3 py-2.5">
                        Earns owner / day {workerMetric === 'profit' && <span className="text-slate-900">↓</span>}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id} className={`border-t border-slate-100 ${rowTone(previousRank(row.id), row.rank) || 'hover:bg-slate-50/70'}`}>
                        <td className="px-3 py-2">
                          <div className="flex flex-col items-start gap-0.5">
                            <RankBadge rank={row.rank} />
                            <RankMove previous={previousRank(row.id)} rank={row.rank} />
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-bold text-slate-900">{row.name || '—'}</div>
                          <div className="text-[10px] text-slate-500 flex items-center gap-1.5">
                            <Flag code={row.nationalityCode} />
                            <span>{row.nationalityName || 'Unknown'}</span>
                            <span className="text-slate-300">·</span>
                            <span>{row.age ?? '?'} yrs</span>
                            <span className="text-slate-300">·</span>
                            <span className={row.sex === 'female' ? 'text-pink-600' : 'text-sky-700'}>
                              {row.sex === 'female' ? 'F' : 'M'}
                            </span>
                            {row.retireInDays !== null && row.retireInDays <= 10 && (
                              <span className="text-amber-600 font-semibold">· retires in {row.retireInDays}d</span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Avatar src={playerAvatar(row.ownerId)} name={playerName(row.ownerId)} size="w-5 h-5" />
                            <span className="truncate max-w-[140px]">{playerName(row.ownerId)}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="text-slate-700 truncate max-w-[160px]">{companyName(row.companyId)}</div>
                          <div className="text-[10px] text-slate-400">{ITEM_NAMES[row.itemCode] || row.itemCode || '—'}</div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">{pp(row.dailyPp)}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-600">{money(row.dailyWage)}</td>
                        <td className={`px-3 py-2 text-right font-mono font-bold ${moneyTone(row.dailyProfit)}`}>
                          {money(row.dailyProfit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {board.type === 'company' && (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                    <tr>
                      <th className="text-left px-3 py-2.5 w-14">Rank</th>
                      <th className="text-left px-3 py-2.5">Company</th>
                      <th className="text-left px-3 py-2.5">Owner</th>
                      <th className="text-left px-3 py-2.5">Product</th>
                      <th className="text-right px-3 py-2.5">Workers</th>
                      <th className="text-right px-3 py-2.5">Production / day</th>
                      <th className="text-right px-3 py-2.5">Manager / day</th>
                      <th className="text-right px-3 py-2.5">Profit / day</th>
                      <th className="text-right px-3 py-2.5">7-day est.</th>
                      <th className="text-right px-3 py-2.5">30-day est.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id} className={`border-t border-slate-100 ${rowTone(previousRank(row.id), row.rank) || 'hover:bg-slate-50/70'}`}>
                        <td className="px-3 py-2">
                          <div className="flex flex-col items-start gap-0.5">
                            <RankBadge rank={row.rank} />
                            <RankMove previous={previousRank(row.id)} rank={row.rank} />
                          </div>
                        </td>
                        <td className="px-3 py-2 font-bold text-slate-900">
                          <div className="truncate max-w-[200px]">{companyName(row.id)}</div>
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Avatar src={playerAvatar(row.ownerId)} name={playerName(row.ownerId)} size="w-5 h-5" />
                            <span className="truncate max-w-[140px]">{playerName(row.ownerId)}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-slate-600">{ITEM_NAMES[row.itemCode] || row.itemCode || '—'}</td>
                        <td className="px-3 py-2 text-right font-mono">{row.workerCount}</td>
                        <td className="px-3 py-2 text-right font-mono">{pp(row.dailyPp)}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-600">
                          {row.managerDailyPay > 0 ? money(row.managerDailyPay) : '—'}
                        </td>
                        <td className={`px-3 py-2 text-right font-mono font-bold ${moneyTone(row.dailyProfit)}`}>
                          {money(row.dailyProfit)}
                        </td>
                        <td className={`px-3 py-2 text-right font-mono ${moneyTone(row.dailyProfit * 7)}`}>{money(row.dailyProfit * 7)}</td>
                        <td className={`px-3 py-2 text-right font-mono ${moneyTone(row.dailyProfit * 30)}`}>{money(row.dailyProfit * 30)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {rows.length > 0 && workerBoard && (
          <div className="mt-2 text-[10px] text-slate-400 px-1">
            Profit per worker uses the game&apos;s live money-per-PP metric and the wage shown by the worker estimate. Filters apply to workers only.
          </div>
        )}

      </div>
    </div>
  );
}
