import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Users, Zap, Coins, TrendingUp, ArrowDown, ArrowUp, Smile,
  AlertTriangle, Clock, GraduationCap, X, FlaskConical
} from 'lucide-react';
import WorkforceInsights from './WorkforceInsights';
import LabsAnswers from './LabsAnswers';

function toolRarityColor(pct) {
  if (pct >= 46) return 'text-red-600';
  if (pct >= 31) return 'text-amber-600';
  if (pct >= 21) return 'text-purple-600';
  if (pct >= 13) return 'text-blue-600';
  if (pct >= 7) return 'text-green-600';
  return 'text-gray-500';
}

// Tool condition: green is healthy, orange is worn, red is close to broken.
function toolConditionColor(pct) {
  if (pct >= 60) return 'text-emerald-600 font-bold';
  if (pct >= 40) return 'text-amber-600 font-bold';
  return 'text-rose-600 font-bold';
}
import { getCountryFlag } from '../../data/wareraCountries';
import { RECIPES } from '../../data/gameData';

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

// Game stats can arrive as long decimals (72.0299999). Show them short.
function stat(value, digits = 1) {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return '—';
  return String(Number(number.toFixed(digits)));
}

// Money: green when it grows, red when it falls, blue when it is zero.
function tone(value) {
  const v = typeof value === 'number' ? value : 0;
  if (v > 0) return 'text-emerald-700';
  if (v < 0) return 'text-rose-600';
  return 'text-blue-600';
}

// A trait mark: green = it works now, grey = it does not, red = a bad trait.
function traitMark(info, status) {
  if (!info) return { dot: 'bg-slate-300', label: 'No effect' };
  if (info.isNegative || status === 'negative') return { dot: 'bg-rose-500', label: 'Negative trait' };
  if (status === 'active') return { dot: 'bg-emerald-500', label: 'Active now' };
  if (status === 'idle') return { dot: 'bg-slate-300', label: 'Not active now' };
  return { dot: 'bg-sky-400', label: 'Personal effect' };
}

function traitStatus(worker, info, coworkersCount) {
  if (!info) return 'neutral';
  if (info.isNegative) return 'negative';
  const toolObj = worker.toolItem || worker.tool || null;
  const toolState = typeof toolObj?.state === 'number' ? toolObj.state : null;
  const hasTool = Boolean(toolObj) && (toolState === null || toolState > 0);
  if (info.code === 'handy') return hasTool ? 'active' : 'idle';
  if (info.code === 'improviser') return hasTool ? 'idle' : 'active';
  if (info.isCoworkerLinked) return coworkersCount > 0 ? 'active' : 'idle';
  return 'neutral';
}

function SortHeader({ label, k, sortKey, sortDir, onSort, align = 'right', className = '' }) {
  const active = sortKey === k;
  return (
    <th
      className={`px-3 py-2 cursor-pointer select-none whitespace-nowrap ${align === 'right' ? 'text-right' : 'text-left'} ${className}`}
      onClick={() => onSort(k)}
      title={`Sort by ${label.toLowerCase()}`}
    >
      <span className={`inline-flex items-center gap-1 ${active ? 'text-slate-900 font-bold' : 'text-slate-500'}`}>
        {label}
        {active && (sortDir === 'desc' ? <ArrowDown className="w-3 h-3" /> : <ArrowUp className="w-3 h-3" />)}
      </span>
    </th>
  );
}

const SORT_VALUE = {
  name: (w) => (w.name || '').toLowerCase(),
  country: (w) => (w.countryName || '').toLowerCase(),
  company: (w) => (w.companyName || '').toLowerCase(),
  age: (w) => (typeof w.age === 'number' ? w.age : -1),
  wage: (w) => w.dailyWage || 0,
  profit: (w) => w.dailyProfit || 0,
  production: (w) => w.dailyPp || 0,
  baseProd: (w) => w.basePp || 0,
  bonusProd: (w) => w.bonusPp || 0,
  bonus: (w) => w.productionBonus || 0,
  wagePp: (w) => w.wagePerPp || 0,
  happiness: (w) => (typeof w.happiness === 'number' ? w.happiness : -1),
  potential: (w) => (typeof w.potential === 'number' ? w.potential : -1),
  trained: (w) => w.trainedProduction || 0,
  tool: (w) => w.toolBonus || 0,
  retire: (w) => (typeof w.retireInDays === 'number' ? w.retireInDays : 99999)
};

function statRows(worker) {
  const raw = worker._raw || {};
  const base = raw.base || {};
  const trained = raw.trained || {};
  const build = (label, now, gained) => {
    const current = typeof now === 'number' ? now : 0;
    const delta = typeof gained === 'number' ? gained : 0;
    return { label, started: Math.max(0, current - delta), gained: delta, now: current };
  };
  return [
    build('Production', base.production ?? worker.baseProduction, trained.production ?? worker.trainedProduction),
    build('Luck', base.luck ?? worker.luck, trained.luck),
    build('Responsibility', base.responsibility ?? worker.responsibility, trained.responsibility)
  ];
}

function WorkerRows({ rows }) {
  return (
    <tbody className="font-mono">
      {rows.map((w, idx) => {
        const retireSoon = typeof w.retireInDays === 'number' && w.retireInDays <= 10;
        return (
          <tr
            key={w.rowKey}
            className={`border-t border-slate-100 ${
              w.disabled ? 'opacity-55 saturate-50 bg-slate-50/80' : 'hover:bg-slate-50/70'
            }`}
            title={w.disabled ? 'Company is disabled' : ''}
          >
            <td className="px-3 py-1.5 text-slate-400">{idx + 1}</td>
            <td className="px-3 py-1.5">
              <div className="font-sans font-bold text-slate-900 truncate max-w-[150px] leading-tight">{w.name}</div>
              <div className="text-[10px] text-slate-400 font-mono">
                {w.age ?? '?'} yrs · {String(w.gender) === 'female' ? 'F' : 'M'}
                {w.disabled && <span className="text-rose-500"> · disabled</span>}
              </div>
            </td>
            <td className="px-3 py-1.5 text-slate-700">
              <span className="mr-1">{w.flagEmoji}</span>
              <span className="font-sans">{w.countryName}</span>
            </td>
            <td className="px-3 py-1.5">
              <div className="font-sans text-slate-800 truncate max-w-[150px]">{w.companyName}</div>
              <div className="text-[10px] text-slate-400">{ITEM_NAMES[w.itemCode] || w.itemCode || '—'}</div>
            </td>
            <td className="px-3 py-1.5 text-right text-slate-600">{w.age ?? '—'}</td>
            <td className={`px-3 py-1.5 text-right font-bold ${tone(-w.dailyWage)}`}>-{money(w.dailyWage)}</td>
            <td className={`px-3 py-1.5 text-right font-bold ${tone(w.dailyProfit)}`}>
              {money(w.dailyProfit)}
              {w.dailyProfit < 0 && (
                <span className="block text-[9px] font-bold uppercase text-rose-500">loses money</span>
              )}
            </td>
            <td className="px-3 py-1.5 text-right font-bold text-slate-900">{pp(w.dailyPp)}</td>
            <td className="px-3 py-1.5 text-right text-slate-600">{pp(w.basePp)}</td>
            <td className={`px-3 py-1.5 text-right font-bold ${w.bonusPp > 0 ? 'text-blue-600' : w.bonusPp < 0 ? 'text-rose-600' : 'text-slate-500'}`}>
              {w.bonusPp > 0 ? '+' : ''}{pp(w.bonusPp)}
            </td>
            <td className={`px-3 py-1.5 text-right font-bold ${w.productionBonus < 0 ? 'text-rose-600' : 'text-orange-700'}`}>
              {w.productionBonus >= 0 ? '+' : ''}{Math.round(w.productionBonus)}%
            </td>
            <td className="px-3 py-1.5 text-right text-slate-600" title={`Game value per PP: ${w.valuePerPp.toFixed(4)}`}>
              {w.wagePerPp > 0 ? w.wagePerPp.toFixed(3) : '—'}
            </td>
            <td className="px-3 py-1.5 text-right text-slate-600">
              {w.happiness !== null ? (
                <span className="inline-flex items-center gap-1">
                  <Smile className={`w-3 h-3 ${w.happiness >= 50 ? 'text-emerald-500' : 'text-rose-500'}`} />
                  {stat(w.happiness)}
                </span>
              ) : '—'}
            </td>
            <td className="px-3 py-1.5 text-right text-slate-600">
              {w.potential !== null ? `${stat(w.potential)}/${stat(w.potentialMax || 8)}` : '—'}
            </td>
            <td className="px-3 py-1.5 text-right text-slate-600">
              {w.trainedProduction > 0 ? `+${stat(w.trainedProduction)}` : '—'}
            </td>
            <td className="px-3 py-1.5 text-right">
              {typeof w.retireInDays === 'number' ? (
                <span className={`inline-flex items-center gap-1 ${retireSoon ? 'text-amber-600 font-bold' : 'text-slate-600'}`}>
                  {retireSoon && <Clock className="w-3 h-3" />}
                  {w.retireInDays}d
                </span>
              ) : <span className="text-slate-300">—</span>}
            </td>
            <td className="px-3 py-1.5">
              {w.toolBonus > 0 ? (
                <span
                  className={`inline-flex items-center gap-1 font-sans text-[11px] ${toolRarityColor(w.toolBonus)}`}
                  title={`AnvilBreaker · +${w.toolBonus}% production${w.toolPct !== null ? ` · ${w.toolPct}% condition` : ''}`}
                >
                  <span className="text-sm">⚒️</span>
                  <span className="font-mono font-bold">+{w.toolBonus}%</span>
                  {w.toolPct !== null && (
                    <span className={`text-[10px] font-mono ${toolConditionColor(w.toolPct)}`}>
                      {w.toolPct}%
                    </span>
                  )}
                </span>
              ) : (
                <span className={`inline-flex items-center gap-1 text-[11px] font-sans ${w.toolBroken ? 'text-rose-600' : 'text-slate-400'}`}>
                  <span className="text-sm">⚒️</span>
                  {w.toolBroken ? 'Broken' : 'None'}
                </span>
              )}
            </td>
            <td className="px-3 py-1.5 text-right">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onBase?.(w); }}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-slate-200 text-[10px] font-sans font-semibold text-slate-600 hover:bg-slate-50 hover:border-slate-300"
                title="Compare base stats with current stats"
              >
                <GraduationCap className="w-3 h-3" /> Base
              </button>
            </td>
          </tr>
        );
      })}
    </tbody>
  );
}

// Popup with the workers of one chart group. Columns match the roster table.
function DistributionModal({ group, onClose, onBase }) {
  const [sortKey, setSortKey] = useState(group.sortKey || 'production');
  const [sortDir, setSortDir] = useState('desc');
  const [sortTouched, setSortTouched] = useState(false);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = 'unset';
    };
  }, [onClose]);

  const sorted = useMemo(() => {
    const base = (group.workers || []).slice();
    if (!sortKey || !sortDir) return base;
    const getValue = SORT_VALUE[sortKey] || SORT_VALUE.production;
    const direction = sortDir === 'desc' ? -1 : 1;
    return base.sort((a, b) => {
      const av = getValue(a);
      const bv = getValue(b);
      if (typeof av === 'string' || typeof bv === 'string') {
        return String(av).localeCompare(String(bv)) * direction;
      }
      return (av - bv) * direction;
    });
  }, [group, sortKey, sortDir]);

  // First click sorts descending, second ascending, third clears. A new column
  // always starts again at descending.
  const handleSort = (key) => {
    if (key !== sortKey) {
      setSortKey(key);
      setSortDir('desc');
      setSortTouched(true);
      return;
    }
    if (!sortTouched) {
      setSortDir('desc');
      setSortTouched(true);
      return;
    }
    if (sortDir === 'desc') {
      setSortDir('asc');
      return;
    }
    setSortKey(null);
    setSortDir(null);
    setSortTouched(false);
  };

  const modalScrollRef = useRef(null);

  useEffect(() => {
    if (modalScrollRef.current) {
      modalScrollRef.current.scrollTop = 0;
      modalScrollRef.current.scrollLeft = 0;
    }
  }, []);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-[1360px] max-h-[90vh] rounded-2xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-4 py-3 bg-slate-50 border-b border-slate-200 shrink-0">
          <div className="min-w-0">
            <div className="font-bold text-slate-900 truncate">{group.title}</div>
            <div className="text-[11px] text-slate-500 font-mono">
              {sorted.length} {sorted.length === 1 ? 'worker' : 'workers'} · click a column head to sort
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 flex items-center justify-center shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div ref={modalScrollRef} className="flex-1 overflow-auto">
          <table className="workers-table w-full text-xs min-w-[1240px]">
            <WorkerHead sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
            <WorkerRows rows={sorted} onBase={onBase} />
            <WorkerFoot rows={sorted} />
          </table>
        </div>
      </div>
    </div>
  );
}

// Table head. Both the roster table and the distribution popup use it.
function WorkerHead({ sortKey, sortDir, onSort }) {
  return (
    <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
      <tr>
        <th className="text-left px-3 py-2 w-9">#</th>
        <SortHeader label="Worker" k="name" sortKey={sortKey} sortDir={sortDir} onSort={onSort} align="left" />
        <SortHeader label="Country" k="country" sortKey={sortKey} sortDir={sortDir} onSort={onSort} align="left" />
        <SortHeader label="Company" k="company" sortKey={sortKey} sortDir={sortDir} onSort={onSort} align="left" />
        <SortHeader label="Age" k="age" sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
        <SortHeader label="Wage / day" k="wage" sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
        <SortHeader label="Profit / day" k="profit" sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
        <SortHeader label="Production / day" k="production" sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
        <SortHeader label="Base Prod / day" k="baseProd" sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
        <SortHeader label="Bonus Prod / day" k="bonusProd" sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
        <SortHeader label="PP bonus" k="bonus" sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
        <SortHeader label="Wage / PP" k="wagePp" sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
        <SortHeader label="Happiness" k="happiness" sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
        <SortHeader label="Potential" k="potential" sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
        <SortHeader label="Trained" k="trained" sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
        <SortHeader label="Retires" k="retire" sortKey={sortKey} sortDir={sortDir} onSort={onSort} />
        <SortHeader label="Tool" k="tool" sortKey={sortKey} sortDir={sortDir} onSort={onSort} align="left" />
        <th className="text-right px-3 py-2">Base</th>
      </tr>
    </thead>
  );
}

// Table footer totals for summable worker columns.
function WorkerFoot({ rows }) {
  if (!rows || rows.length === 0) return null;
  let totalWage = 0;
  let totalProfit = 0;
  let totalPp = 0;
  let totalBasePp = 0;
  let totalBonusPp = 0;
  for (const w of rows) {
    totalWage += Number(w.dailyWage) || 0;
    totalProfit += Number(w.dailyProfit) || 0;
    totalPp += Number(w.dailyPp) || 0;
    totalBasePp += Number(w.basePp) || 0;
    totalBonusPp += Number(w.bonusPp) || 0;
  }
  return (
    <tfoot className="font-mono bg-slate-50/90 border-t-2 border-slate-200 text-slate-900">
      <tr>
        <td className="px-3 py-2 text-[10px] font-sans font-bold uppercase tracking-wide text-slate-500">Total</td>
        <td className="px-3 py-2 text-[11px] font-sans font-bold text-slate-700">
          {rows.length} {rows.length === 1 ? 'worker' : 'workers'}
        </td>
        <td className="px-3 py-2 text-slate-400">—</td>
        <td className="px-3 py-2 text-slate-400">—</td>
        <td className="px-3 py-2 text-right text-slate-400">—</td>
        <td className={`px-3 py-2 text-right font-bold ${tone(-totalWage)}`}>-{money(totalWage)}</td>
        <td className={`px-3 py-2 text-right font-bold ${tone(totalProfit)}`}>{money(totalProfit)}</td>
        <td className="px-3 py-2 text-right font-bold text-slate-900">{pp(totalPp)}</td>
        <td className="px-3 py-2 text-right font-semibold text-slate-700">{pp(totalBasePp)}</td>
        <td className={`px-3 py-2 text-right font-bold ${totalBonusPp > 0 ? 'text-blue-600' : totalBonusPp < 0 ? 'text-rose-600' : 'text-slate-500'}`}>
          {totalBonusPp > 0 ? '+' : ''}{pp(totalBonusPp)}
        </td>
        <td className="px-3 py-2 text-right text-slate-400">—</td>
        <td className="px-3 py-2 text-right text-slate-400">—</td>
        <td className="px-3 py-2 text-right text-slate-400">—</td>
        <td className="px-3 py-2 text-right text-slate-400">—</td>
        <td className="px-3 py-2 text-right text-slate-400">—</td>
        <td className="px-3 py-2 text-right text-slate-400">—</td>
        <td className="px-3 py-2 text-slate-400">—</td>
        <td className="px-3 py-2 text-right text-slate-400">—</td>
      </tr>
    </tfoot>
  );
}

function WorkerBaseModal({ worker, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = 'unset';
    };
  }, [onClose]);

  const stats = statRows(worker);
  const traits = (Array.isArray(worker.traits) ? worker.traits : []).map((t) => getTraitInfo(t));
  const contributions = worker.productionBonusData?.contributions || [];

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-lg rounded-2xl border border-slate-200 shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-4 py-3 bg-slate-50 border-b border-slate-200">
          <div className="min-w-0">
            <div className="font-bold text-slate-900 truncate">{worker.name}</div>
            <div className="text-[11px] text-slate-500">
              {worker.companyName} · {ITEM_NAMES[worker.itemCode] || worker.itemCode}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 flex items-center justify-center shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">Base → current</div>
            <table className="w-full font-mono">
              <thead className="text-[10px] text-slate-400 uppercase">
                <tr>
                  <th className="text-left py-1">Stat</th>
                  <th className="text-right py-1">Started</th>
                  <th className="text-right py-1">Trained</th>
                  <th className="text-right py-1">Now</th>
                </tr>
              </thead>
              <tbody>
                {stats.map((s) => (
                  <tr key={s.label} className="border-t border-slate-100">
                    <td className="py-1.5 text-slate-600 font-sans">{s.label}</td>
                    <td className="py-1.5 text-right text-slate-500">{stat(s.started)}</td>
                    <td className={`py-1.5 text-right ${s.gained > 0 ? 'text-emerald-600' : 'text-slate-400'}`}>
                      {s.gained > 0 ? `+${stat(s.gained)}` : '0'}
                    </td>
                    <td className="py-1.5 text-right font-bold text-slate-900">{stat(s.now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
            <div className="bg-slate-50 rounded-lg px-2.5 py-2 flex justify-between">
              <span className="text-slate-500 font-sans">Potential</span>
              <span className="text-slate-900 font-bold">{worker.potential !== null && worker.potential !== undefined ? stat(worker.potential) : '—'} / {worker.potentialMax ? stat(worker.potentialMax) : '—'}</span>
            </div>
            <div className="bg-slate-50 rounded-lg px-2.5 py-2 flex justify-between">
              <span className="text-slate-500 font-sans">PP bonus</span>
              <span className="text-emerald-700 font-bold">+{Math.round(worker.productionBonus || 0)}%</span>
            </div>
            <div className="bg-slate-50 rounded-lg px-2.5 py-2 flex justify-between">
              <span className="text-slate-500 font-sans">Tool</span>
              <span className={worker.toolBonus > 0 ? 'text-slate-900 font-bold' : (worker.toolBroken ? 'text-rose-600 font-bold' : 'text-slate-400')}>
                {worker.toolBonus > 0 ? `+${stat(worker.toolBonus)}%` : (worker.toolBroken ? 'Broken tool' : 'No tool')}
                {worker.toolPct !== null && !worker.toolBroken ? ` · ${stat(worker.toolPct)}%` : ''}
              </span>
            </div>
            <div className="bg-slate-50 rounded-lg px-2.5 py-2 flex justify-between">
              <span className="text-slate-500 font-sans">Retires</span>
              <span className="text-slate-900 font-bold">{typeof worker.retireInDays === 'number' ? `${worker.retireInDays}d` : '—'}</span>
            </div>
            <div className="bg-slate-50 rounded-lg px-2.5 py-2 flex justify-between">
              <span className="text-slate-500 font-sans">Output</span>
              <span className="text-slate-900 font-bold">{pp(worker.dailyPp)} PP/d</span>
            </div>
            <div className="bg-slate-50 rounded-lg px-2.5 py-2 flex justify-between">
              <span className="text-slate-500 font-sans">Profit / day</span>
              <span className={`font-bold ${tone(worker.dailyProfit)}`}>{money(worker.dailyProfit)}</span>
            </div>
          </div>

          {contributions.length > 0 && (
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">PP bonus sources</div>
              <div className="flex flex-wrap gap-1">
                {contributions.map((c, i) => (
                  <span key={`${c.source}-${i}`} className="px-1.5 py-0.5 rounded border border-slate-200 bg-slate-50 text-[10px] font-mono text-slate-700">
                    {c.source} +{Number(c.percent).toFixed(0)}%
                  </span>
                ))}
              </div>
            </div>
          )}

          {traits.length > 0 && (
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">Traits</div>
              <div className="flex flex-wrap gap-1">
                {traits.map((t, i) => (
                  <span
                    key={`${t.code}-${i}`}
                    title={`${t.name}: ${t.description}`}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-sans font-semibold ${t.badgeClass}`}
                  >
                    <span>{t.icon}</span> {t.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function WorkersSection({ companies = [] }) {
  const [sortKey, setSortKey] = useState('profit');
  const [sortDir, setSortDir] = useState('desc');
  const [sortTouched, setSortTouched] = useState(false);
  const [baseWorker, setBaseWorker] = useState(null);
  const [drill, setDrill] = useState(null);
  const [view, setView] = useState('roster');
  const tableScrollRef = useRef(null);

  useEffect(() => {
    if (tableScrollRef.current) {
      tableScrollRef.current.scrollTop = 0;
      tableScrollRef.current.scrollLeft = 0;
    }
  }, [view]);

  const rows = useMemo(() => {
    const list = [];
    (companies || []).forEach((c) => {
      const workers = c.enrichedWorkers || c.employees || [];
      const disabled = Boolean(c.isCompanyDisabled || c.disabled || c.companyDisabled);
      const coworkersCount = Math.max(0, workers.length - 1);

      workers.forEach((w, idx) => {
        const dailyPp = typeof w.dailyOutputPp === 'number'
          ? w.dailyOutputPp
          : (typeof w.hourlyOutputPp === 'number' ? w.hourlyOutputPp * 24 : 0);
        const dailyWage = typeof w.dailyWage === 'number'
          ? w.dailyWage
          : (typeof w.dailySalary === 'number' ? w.dailySalary : (typeof w.hourlyWage === 'number' ? w.hourlyWage * 24 : 0));
        const valuePerPp = typeof w.ratePerPp === 'number'
          ? w.ratePerPp
          : (typeof c.ratePerPp === 'number' ? c.ratePerPp : 0);
        const dailyValue = typeof w.dailyProductionValue === 'number'
          ? w.dailyProductionValue
          : dailyPp * valuePerPp;
        const dailyProfit = typeof w.dailyProfit === 'number' ? w.dailyProfit : dailyValue - dailyWage;
        const wagePerPp = dailyPp > 0 ? dailyWage / dailyPp : 0;
        const tool = w.toolItem || w.tool || null;
        const toolState = typeof tool?.state === 'number' ? tool.state : null;
        const toolMax = tool?.maxState || 100;
        const trainedProduction = typeof w.trainedProduction === 'number'
          ? w.trainedProduction
          : (typeof w._raw?.trained?.production === 'number' ? w._raw.trained.production : 0);
        const totalBonus = typeof w.productionBonus === 'number'
          ? w.productionBonus
          : (typeof w.productionBonusData?.total === 'number' ? w.productionBonusData.total : 0);
        const baseProdStat = typeof w.baseProduction === 'number' ? w.baseProduction : (w._raw?.base?.production ?? 0);
        const statTotal = w.breakdown?.production?.total ?? (baseProdStat + trainedProduction);
        const basePp = dailyPp > 0 && totalBonus > -90
          ? dailyPp / (1 + totalBonus / 100)
          : (statTotal > 0 ? statTotal * 6 : 0);
        const bonusPp = dailyPp - basePp;

        list.push({
          ...w,
          rowKey: `${c.id || c._id}-${w.id || w._id || idx}`,
          name: w.name || w.username || `Employee #${idx + 1}`,
          age: typeof w.age === 'number' ? w.age : null,
          gender: w.gender || w.sex || 'male',
          companyId: c.id || c._id,
          companyName: c.name,
          regionName: c.regionName || '',
          itemCode: c.itemCode,
          countryCode: w.nationalityCode || w.countryCode || null,
          countryName: w.countryName || w.nationalityName || 'Unknown',
          flagEmoji: w.flagEmoji || getCountryFlag(w.nationalityCode || w.countryCode) || '🌐',
          dailyPp,
          basePp,
          bonusPp,
          dailyWage,
          dailyValue,
          dailyProfit,
          valuePerPp,
          wagePerPp,
          productionBonus: typeof w.productionBonus === 'number'
            ? w.productionBonus
            : (typeof w.productionBonusData?.total === 'number' ? w.productionBonusData.total : 0),
          trainedProduction,
          baseProduction: typeof w.baseProduction === 'number' ? w.baseProduction : (w._raw?.base?.production ?? null),
          retireInDays: typeof w.retireInDays === 'number'
            ? w.retireInDays
            : (typeof w._raw?.retireInDays === 'number' ? w._raw.retireInDays : null),
          happiness: typeof w.happiness === 'number' ? w.happiness : null,
          potential: typeof w.potential === 'number' ? w.potential : null,
          potentialMax: w.potentialMax || null,
          toolBroken: toolState !== null && toolState <= 0,
          toolBonus: (toolState !== null && toolState <= 0)
            ? 0
            : (typeof w.toolStatus?.bonusPercent === 'number'
                ? w.toolStatus.bonusPercent
                : (typeof tool?.skills?.production === 'number' ? tool.skills.production : 0)),
          toolName: tool?.name || tool?.code || w.toolStatus?.name || null,
          toolState,
          toolPct: toolState !== null ? Math.round((toolState / toolMax) * 100) : null,
          coworkersCount,
          disabled
        });
      });
    });
    return list;
  }, [companies]);

  // No filter controls: every worker stays on screen. Column headers sort.
  const visibleRows = useMemo(() => {
    const base = rows.slice();
    if (!sortKey || !sortDir) return base;
    const getValue = SORT_VALUE[sortKey] || SORT_VALUE.profit;
    const direction = sortDir === 'desc' ? -1 : 1;
    return base.sort((a, b) => {
      // Disabled companies always sit below the active ones.
      if (a.disabled !== b.disabled) return a.disabled ? 1 : -1;
      const av = getValue(a);
      const bv = getValue(b);
      if (typeof av === 'string' || typeof bv === 'string') {
        return String(av).localeCompare(String(bv)) * direction;
      }
      return (av - bv) * direction;
    });
  }, [rows, sortKey, sortDir]);

  const totals = useMemo(() => {
    const active = rows.filter((w) => !w.disabled);
    return {
      count: active.length,
      prod: active.reduce((s, w) => s + w.dailyPp, 0),
      wages: active.reduce((s, w) => s + w.dailyWage, 0),
      profit: active.reduce((s, w) => s + w.dailyProfit, 0),
      losing: active.filter((w) => w.dailyProfit < 0).length
    };
  }, [rows]);

  // First click sorts descending, second ascending, third clears. A new column
  // always starts again at descending.
  const handleSort = (key) => {
    if (key !== sortKey) {
      setSortKey(key);
      setSortDir('desc');
      setSortTouched(true);
      return;
    }
    if (!sortTouched) {
      setSortDir('desc');
      setSortTouched(true);
      return;
    }
    if (sortDir === 'desc') {
      setSortDir('asc');
      return;
    }
    setSortKey(null);
    setSortDir(null);
    setSortTouched(false);
  };

  const modalScrollRef = useRef(null);

  useEffect(() => {
    if (modalScrollRef.current) {
      modalScrollRef.current.scrollTop = 0;
      modalScrollRef.current.scrollLeft = 0;
    }
  }, []);

  return (
    <div className="space-y-3 animate-in fade-in duration-150">
      {/* Roster | Visuals | Lab switch */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => setView('roster')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              view === 'roster' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" /> Roster
          </button>
          <button
            type="button"
            onClick={() => setView('visuals')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              view === 'visuals' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" /> Visuals
          </button>
          <button
            type="button"
            onClick={() => setView('labs')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              view === 'labs' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FlaskConical className="w-3.5 h-3.5" /> Lab
          </button>
        </div>
      </div>

      {view === 'labs' ? (
        <LabsAnswers rows={rows} companies={companies} />
      ) : (
      <>
      {view === 'visuals' && (
      <>
      {/* Summary */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[11px] font-mono text-slate-600">
        <span className="font-bold text-slate-900 text-xs">Active <span className="font-mono">{totals.count.toLocaleString()}</span></span>
        <span className="flex items-center gap-1">
          <Zap className="w-3 h-3 text-amber-500" />
          <b className="text-slate-900">{pp(totals.prod)}</b> PP/day
        </span>
        <span className="flex items-center gap-1">
          <Coins className="w-3 h-3 text-rose-400" />
          Wages <b className="text-rose-600">-{money(totals.wages)}</b>/day
        </span>
        <span className="flex items-center gap-1">
          <TrendingUp className="w-3 h-3 text-emerald-500" />
          Profit <b className={tone(totals.profit)}>{money(totals.profit)}</b>/day
        </span>
        {totals.losing > 0 && (
          <span className="text-rose-600 font-bold flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" /> {totals.losing} losing money
          </span>
        )}
      </div>

      {/* Visual summary of the crew */}
      <WorkforceInsights rows={rows} onPick={setDrill} />
      </>
      )}

      {view === 'roster' && (
      <>
      <div className="flex items-center justify-between gap-2 px-1 text-[10px] text-slate-400">
        <span>Click a column header to sort.</span>
        <span className="font-mono">{visibleRows.length.toLocaleString()} workers</span>
      </div>

      {/* Roster */}
      <div className="bg-transparent border-t border-x border-b-0 border-slate-200/80 rounded-t-xl overflow-hidden">
        <div ref={tableScrollRef} className="overflow-auto max-h-[calc(100vh-230px)]">
          <table className="workers-table w-full text-xs min-w-[1240px]">
            <WorkerHead sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
            <WorkerRows rows={visibleRows} />
            <WorkerFoot rows={visibleRows} />
          </table>
        </div>

        {visibleRows.length === 0 && (
          <div className="p-8 text-center text-slate-500 text-xs">
            <Users className="w-7 h-7 text-slate-300 mx-auto mb-2" />
            No workers to show yet.
          </div>
        )}
      </div>

      </>
      )}

      {drill && (
        <DistributionModal
          group={drill}
          onClose={() => setDrill(null)}
          onBase={setBaseWorker}
        />
      )}

      {baseWorker && <WorkerBaseModal worker={baseWorker} onClose={() => setBaseWorker(null)} />}
      </>
      )}
    </div>
  );
}
