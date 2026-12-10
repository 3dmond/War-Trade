import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Crown, Loader2, Users } from 'lucide-react';
import { filterWorkers, snapshotPlayers } from '../services/rankEngine';
import { ensureNames, useCountryRank } from '../services/rankStore';
import { getCountryFlag, resolveCountry } from '../data/wareraCountries';
import { RECIPES } from '../data/gameData';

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

function bestCompanyProfit(player) {
  return (player?.companies || []).reduce((max, c) => Math.max(max, c.dailyProfit || 0), 0);
}

function nameOfPlayer(_snapshot, names, id) {
  if (!id) return '—';
  return names[`p:${id}`] || '…';
}

function CompareRow({ label, a, b, format, higher = false, crown = false }) {
  const hasA = typeof a === 'number';
  const hasB = typeof b === 'number';
  const aWins = crown && hasA && hasB && (higher ? a > b : a < b);
  const bWins = crown && hasA && hasB && (higher ? b > a : b < a);
  const fmt = (value) => {
    if (typeof value !== 'number') return '—';
    return format ? format(value) : value.toLocaleString();
  };
  return (
    <tr className="border-t border-slate-100">
      <td className="px-3 py-1.5 text-slate-500">{label}</td>
      <td className={`px-3 py-1.5 text-right font-mono ${aWins ? 'text-emerald-700 font-bold' : 'text-slate-800'}`}>
        {aWins && <Crown className="w-3 h-3 inline mr-1 text-amber-500" />}
        {fmt(a)}
      </td>
      <td className={`px-3 py-1.5 text-right font-mono ${bWins ? 'text-emerald-700 font-bold' : 'text-slate-800'}`}>
        {bWins && <Crown className="w-3 h-3 inline mr-1 text-amber-500" />}
        {fmt(b)}
      </td>
    </tr>
  );
}

function PlayerPicker({ label, players, value, onChange, snapshot, names, excludeId }) {
  const [query, setQuery] = useState('');
  const options = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return players.slice(0, 60);
    return players.filter((p) => nameOfPlayer(snapshot, names, p.id).toLowerCase().includes(q)).slice(0, 60);
  }, [players, query, snapshot, names]);
  return (
    <div className="border border-slate-200 rounded-xl p-3 bg-white">
      <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 mb-1.5">{label}</div>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Find a citizen…"
        className="w-full mb-1.5 px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-200"
      />
      <select
        value={value || ''}
        onChange={(e) => onChange(e.target.value || null)}
        className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800"
      >
        <option value="">Select a citizen…</option>
        {options.filter((p) => p.id !== excludeId).map((p) => (
          <option key={p.id} value={p.id}>
            {nameOfPlayer(snapshot, names, p.id)} · {pp(p.dailyPp)} PP/day
          </option>
        ))}
      </select>
      {!query && players.length > 60 && (
        <div className="mt-1 text-[10px] text-slate-400">Showing top 60. Type a name to find others.</div>
      )}
    </div>
  );
}

export default function PortfolioCompare({ currentUser }) {
  const [slots, setSlots] = useState({ a: null, b: null });
  const [workerA, setWorkerA] = useState(null);
  const [workerB, setWorkerB] = useState(null);

  const countryId = currentUser?.country || null;
  const country = useMemo(() => resolveCountry(countryId), [countryId]);
  const countryInfo = useMemo(() => (countryId
    ? { id: countryId, name: country?.name || 'Country', code: country?.code || 'HQ' }
    : null), [countryId, country?.name, country?.code]);

  // The same country scan as the rank page, so this view adds no API load.
  const { snapshot, scanning, progress, error, names, rankMaps } = useCountryRank(countryInfo);

  const players = useMemo(
    () => (snapshot ? snapshotPlayers(snapshot).slice().sort((a, b) => (b.dailyPp || 0) - (a.dailyPp || 0)) : []),
    [snapshot]
  );

  // Start with the connected player against the top producer.
  useEffect(() => {
    if (players.length === 0) return;
    setSlots((prev) => {
      if (prev.a || prev.b) return prev;
      const own = currentUser?._id && players.some((p) => p.id === currentUser._id) ? currentUser._id : null;
      const a = own || players[0].id;
      const b = players.find((p) => p.id !== a)?.id || null;
      return { a, b };
    });
  }, [players, currentUser?._id]);

  // Names for the picked citizens and the pickers. They are stored on the device.
  useEffect(() => {
    if (!snapshot || !countryId) return;
    const ids = [slots.a, slots.b, ...players.slice(0, 60).map((p) => p.id)].filter(Boolean);
    ensureNames(countryId, { players: ids });
  }, [snapshot, countryId, players, slots.a, slots.b]);

  const playerA = slots.a ? snapshot?.players?.[slots.a] : null;
  const playerB = slots.b ? snapshot?.players?.[slots.b] : null;

  const workersA = useMemo(
    () => filterWorkers(playerA?.workers || []).slice().sort((a, b) => b.dailyPp - a.dailyPp),
    [playerA]
  );
  const workersB = useMemo(
    () => filterWorkers(playerB?.workers || []).slice().sort((a, b) => b.dailyPp - a.dailyPp),
    [playerB]
  );

  // Keep a valid worker picked on each side.
  useEffect(() => {
    if (!workersA.length) setWorkerA(null);
    else if (!workersA.some((w) => w.id === workerA)) setWorkerA(workersA[0].id);
  }, [workersA, workerA]);
  useEffect(() => {
    if (!workersB.length) setWorkerB(null);
    else if (!workersB.some((w) => w.id === workerB)) setWorkerB(workersB[0].id);
  }, [workersB, workerB]);

  const mapsA = slots.a ? rankMaps.player[slots.a] || {} : {};
  const mapsB = slots.b ? rankMaps.player[slots.b] || {} : {};
  const currentWorkerA = workersA.find((w) => w.id === workerA) || null;
  const currentWorkerB = workersB.find((w) => w.id === workerB) || null;

  const progressPct = progress.total > 0 ? Math.min(100, Math.round((progress.done / progress.total) * 100)) : 0;

  if (!countryId) {
    return (
      <div className="p-6 text-sm text-slate-500">
        Connect a player to compare citizens of their country.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="bg-white border border-slate-200/80 rounded-2xl px-3 sm:px-4 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-slate-700 to-slate-900 text-white flex items-center justify-center">
            <ArrowRightLeft className="w-4 h-4" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-black text-slate-900">Compare citizens</div>
            <div className="text-[10px] text-slate-500 font-mono">
              {getCountryFlag(country?.code)} {country?.name || 'Your country'} · live game scan
            </div>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-3 text-[11px] font-mono text-slate-500">
          {scanning ? (
            <span className="flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {progress.phase === 'citizens'
                ? `Reading citizens… ${progress.total.toLocaleString()}`
                : `Scanning ${progress.done.toLocaleString()} / ${progress.total.toLocaleString()}`}
            </span>
          ) : (
            <span>{players.length.toLocaleString()} citizens loaded</span>
          )}
        </div>
      </div>

      {scanning && (
        <div className="h-1 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-amber-400 to-amber-600 transition-all"
            style={{ width: `${progress.phase === 'citizens' ? 3 : progressPct}%` }}
          />
        </div>
      )}

      {error && !scanning && (
        <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs">{error}</div>
      )}

      {!snapshot && !error && (
        <div className="flex items-center justify-center p-14 text-slate-500 text-sm gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Loading live citizen data…
        </div>
      )}

      {snapshot && (
        <>
          <div className="grid sm:grid-cols-2 gap-3">
            <PlayerPicker
              label="Citizen A"
              players={players}
              value={slots.a}
              onChange={(id) => setSlots((s) => ({ ...s, a: id }))}
              snapshot={snapshot}
              names={names}
            />
            <PlayerPicker
              label="Citizen B"
              players={players}
              value={slots.b}
              onChange={(id) => setSlots((s) => ({ ...s, b: id }))}
              snapshot={snapshot}
              names={names}
              excludeId={slots.a}
            />
          </div>

          {!playerA && !playerB ? (
            <p className="text-xs text-slate-500">Select two citizens to compare their companies, output and workers.</p>
          ) : (
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                  <tr>
                    <th className="text-left px-3 py-2">Metric</th>
                    <th className="text-right px-3 py-2">{slots.a ? nameOfPlayer(snapshot, names, slots.a) : 'Citizen A'}</th>
                    <th className="text-right px-3 py-2">{slots.b ? nameOfPlayer(snapshot, names, slots.b) : 'Citizen B'}</th>
                  </tr>
                </thead>
                <tbody>
                  <CompareRow label="Production / day" a={playerA?.dailyPp} b={playerB?.dailyPp} format={pp} higher crown />
                  <CompareRow label="Profit / day" a={playerA?.dailyProfit} b={playerB?.dailyProfit} format={money} higher crown />
                  <CompareRow label="Company production rank" a={mapsA.production} b={mapsB.production} crown />
                  <CompareRow label="Company profit rank" a={mapsA.profit} b={mapsB.profit} crown />
                  <CompareRow label="Best company profit / day" a={bestCompanyProfit(playerA)} b={bestCompanyProfit(playerB)} format={money} crown />
                  <CompareRow label="Best worker production rank" a={mapsA.workerProduction} b={mapsB.workerProduction} crown />
                  <CompareRow label="Best worker earn rank" a={mapsA.workerProfit} b={mapsB.workerProfit} crown />
                  <CompareRow label="Companies" a={playerA?.companyCount} b={playerB?.companyCount} />
                  <CompareRow label="Workers" a={playerA?.workerCount} b={playerB?.workerCount} />
                </tbody>
              </table>
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-3">
            {[
              { key: 'A', player: playerA, workers: workersA, current: currentWorkerA, set: setWorkerA, value: workerA },
              { key: 'B', player: playerB, workers: workersB, current: currentWorkerB, set: setWorkerB, value: workerB }
            ].map((side) => (
              <div key={side.key} className="border border-slate-200 rounded-xl p-3 bg-white">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Users className="w-3 h-3" />
                    {side.player ? `Workers of ${nameOfPlayer(snapshot, names, side.player.id)}` : `Worker ${side.key}`}
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">{side.workers.length} workers</span>
                </div>
                <select
                  value={side.value || ''}
                  onChange={(e) => side.set(e.target.value || null)}
                  disabled={!side.workers.length}
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-800 disabled:bg-slate-50 disabled:text-slate-400"
                >
                  {side.workers.length === 0 && <option value="">No workers</option>}
                  {side.workers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} · {pp(w.dailyPp)} PP/day · {money(w.dailyProfit)}/day
                    </option>
                  ))}
                </select>
                {side.current && (
                  <div className="mt-2 text-[11px] text-slate-600 space-y-1">
                    <div className="flex items-center gap-2">
                      <span>{getCountryFlag(side.current.nationalityCode)}</span>
                      <span className="font-bold text-slate-900">{side.current.name}</span>
                      <span className="text-slate-400">
                        {side.current.age ?? '?'} yrs · {side.current.sex === 'female' ? 'Female' : 'Male'}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {ITEM_NAMES[side.current.itemCode] || side.current.itemCode || '—'}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          {currentWorkerA && currentWorkerB && (
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
              <div className="px-3 py-2 bg-slate-50 text-[10px] font-black uppercase tracking-wider text-slate-500">
                Worker head to head
              </div>
              <table className="w-full text-xs">
                <thead className="text-slate-500 uppercase text-[10px]">
                  <tr>
                    <th className="text-left px-3 py-2">Stat</th>
                    <th className="text-right px-3 py-2">{currentWorkerA.name}</th>
                    <th className="text-right px-3 py-2">{currentWorkerB.name}</th>
                  </tr>
                </thead>
                <tbody>
                  <CompareRow label="Production / day" a={currentWorkerA.dailyPp} b={currentWorkerB.dailyPp} format={pp} higher crown />
                  <CompareRow label="Output value / day" a={currentWorkerA.dailyValue} b={currentWorkerB.dailyValue} format={money} higher crown />
                  <CompareRow label="Earns owner / day" a={currentWorkerA.dailyProfit} b={currentWorkerB.dailyProfit} format={money} higher crown />
                  <CompareRow label="Wage / day" a={currentWorkerA.dailyWage} b={currentWorkerB.dailyWage} format={money} />
                  <CompareRow label="Age" a={currentWorkerA.age} b={currentWorkerB.age} />
                  <CompareRow label="Potential" a={currentWorkerA.potential} b={currentWorkerB.potential} />
                  <CompareRow label="Happiness" a={currentWorkerA.happiness} b={currentWorkerB.happiness} />
                  <CompareRow label="Retires in (days)" a={currentWorkerA.retireInDays} b={currentWorkerB.retireInDays} />
                  <CompareRow label="Traits" a={currentWorkerA.traits?.length || 0} b={currentWorkerB.traits?.length || 0} />
                </tbody>
              </table>
            </div>
          )}

          <p className="text-[10px] text-slate-400 px-1">
            Values come from the game API: production is PP per day, profit uses the game money-per-PP metric minus wages.
            A crown shows the better side on performance metrics only.
          </p>
        </>
      )}
    </div>
  );
}
