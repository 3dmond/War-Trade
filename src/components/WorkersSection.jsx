import React, { useMemo, useState } from 'react';
import {
  Users, Zap, Coins, TrendingUp, ArrowDown, ArrowUp, Smile, Wrench,
  Search, X, AlertTriangle, Clock, GraduationCap
} from 'lucide-react';
import { getTraitInfo } from '../data/employeeTraits';
import { getCountryFlag } from '../data/wareraCountries';
import { AiRobotAvatar } from './EmployeeFifaCard';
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
  const hasTool = Boolean(worker.toolItem || worker.tool);
  if (info.code === 'handy') return hasTool ? 'active' : 'idle';
  if (info.code === 'improviser') return hasTool ? 'idle' : 'active';
  if (info.isCoworkerLinked) return coworkersCount > 0 ? 'active' : 'idle';
  return 'neutral';
}

function SortHeader({ label, k, sortKey, sortDir, onSort, align = 'right', className = '' }) {
  const active = sortKey === k;
  return (
    <th
      className={`px-3 py-2.5 cursor-pointer select-none whitespace-nowrap ${align === 'right' ? 'text-right' : 'text-left'} ${className}`}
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
  wagePp: (w) => w.wagePerPp || 0,
  happiness: (w) => (typeof w.happiness === 'number' ? w.happiness : -1),
  potential: (w) => (typeof w.potential === 'number' ? w.potential : -1),
  retire: (w) => (typeof w.retireInDays === 'number' ? w.retireInDays : 99999)
};

const ASC_KEYS = new Set(['name', 'country', 'company', 'retire']);
const TEXT_KEYS = new Set(['name', 'country', 'company']);

const QUICK_FILTERS = [
  { id: 'all', label: 'All workers' },
  { id: 'loss', label: 'Loses money' },
  { id: 'retire', label: 'Retires soon' },
  { id: 'worn', label: 'Worn tool' }
];

export default function WorkersSection({ companies = [] }) {
  const [sortKey, setSortKey] = useState('profit');
  const [sortDir, setSortDir] = useState('desc');
  const [traitFilter, setTraitFilter] = useState('all');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [quick, setQuick] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState([]);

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
          dailyWage,
          dailyValue,
          dailyProfit,
          valuePerPp,
          wagePerPp,
          retireInDays: typeof w.retireInDays === 'number'
            ? w.retireInDays
            : (typeof w._raw?.retireInDays === 'number' ? w._raw.retireInDays : null),
          happiness: typeof w.happiness === 'number' ? w.happiness : null,
          potential: typeof w.potential === 'number' ? w.potential : null,
          potentialMax: w.potentialMax || null,
          baseProduction: w.baseProduction ?? w.individualBonusBreakdown?.baseProdStat ?? null,
          trainedProduction: w.trainedProduction ?? null,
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

  const companySummary = useMemo(() => {
    const map = new Map();
    rows.forEach((w) => {
      if (!map.has(w.companyId)) {
        map.set(w.companyId, {
          id: w.companyId,
          name: w.companyName,
          regionName: w.regionName,
          itemCode: w.itemCode,
          disabled: w.disabled,
          workers: 0,
          pp: 0,
          wages: 0,
          profit: 0
        });
      }
      const row = map.get(w.companyId);
      row.workers += 1;
      row.pp += w.dailyPp;
      row.wages += w.dailyWage;
      row.profit += w.dailyProfit;
    });
    return Array.from(map.values()).sort((a, b) => {
      if (a.disabled !== b.disabled) return a.disabled ? 1 : -1;
      return b.profit - a.profit;
    });
  }, [rows]);

  const traitOptions = useMemo(() => {
    const map = new Map();
    rows.forEach((w) => {
      (Array.isArray(w.traits) ? w.traits : []).forEach((t) => {
        const info = getTraitInfo(t);
        if (!info?.code || map.has(info.code)) return;
        map.set(info.code, { code: info.code, name: info.name, icon: info.icon });
      });
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [rows]);

  const visibleRows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const filtered = rows.filter((w) => {
      if (companyFilter !== 'all' && w.companyId !== companyFilter) return false;
      if (needle && !`${w.name} ${w.companyName} ${w.countryName}`.toLowerCase().includes(needle)) return false;
      if (traitFilter !== 'all' && !(Array.isArray(w.traits) ? w.traits : []).some((t) => getTraitInfo(t).code === traitFilter)) return false;
      if (quick === 'loss' && !(w.dailyProfit < 0)) return false;
      if (quick === 'retire' && !(typeof w.retireInDays === 'number' && w.retireInDays <= 10)) return false;
      if (quick === 'worn' && !(w.toolPct !== null && w.toolPct < 30)) return false;
      return true;
    });

    const getValue = SORT_VALUE[sortKey] || SORT_VALUE.profit;
    const direction = sortDir === 'desc' ? -1 : 1;
    return filtered.slice().sort((a, b) => {
      // Disabled companies always sit below the active ones.
      if (a.disabled !== b.disabled) return a.disabled ? 1 : -1;
      const av = getValue(a);
      const bv = getValue(b);
      if (typeof av === 'string' || typeof bv === 'string') {
        return String(av).localeCompare(String(bv)) * direction;
      }
      return (av - bv) * direction;
    });
  }, [rows, sortKey, sortDir, traitFilter, companyFilter, quick, search]);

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

  const handleSort = (key) => {
    if (key === sortKey) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
      return;
    }
    setSortKey(key);
    setSortDir(ASC_KEYS.has(key) ? 'asc' : 'desc');
  };

  const toggleSelected = (rowKey) => {
    setSelected((list) => {
      if (list.includes(rowKey)) return list.filter((k) => k !== rowKey);
      return [...list, rowKey].slice(-2);
    });
  };

  const compare = selected
    .map((key) => rows.find((w) => w.rowKey === key))
    .filter(Boolean);
  const anyFilter = search.trim() !== '' || companyFilter !== 'all' || traitFilter !== 'all' || quick !== 'all';

  return (
    <div className="space-y-3 animate-in fade-in duration-150">
      {/* Summary */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] font-mono text-slate-600">
        <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-slate-500" /> Workers
        </span>
        <span>Active <b className="text-slate-900">{totals.count.toLocaleString()}</b></span>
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

      {/* Filters */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-2.5 flex flex-wrap items-center gap-2 text-[11px]">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search worker or company"
            className="pl-7 pr-2 py-1 rounded-md border border-slate-200 bg-white text-slate-800 w-[190px]"
          />
        </div>

        <select
          value={companyFilter}
          onChange={(e) => setCompanyFilter(e.target.value)}
          className="px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-800 font-medium max-w-[190px]"
        >
          <option value="all">All companies</option>
          {companySummary.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}{c.regionName ? ` • ${c.regionName}` : ''}
            </option>
          ))}
        </select>

        <select
          value={traitFilter}
          onChange={(e) => setTraitFilter(e.target.value)}
          className="px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-800 font-medium max-w-[190px]"
        >
          <option value="all">All traits</option>
          {traitOptions.map((t) => (
            <option key={t.code} value={t.code}>{t.icon} {t.name}</option>
          ))}
        </select>

        <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
          {QUICK_FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setQuick(f.id)}
              className={`px-2 py-1 rounded-md font-semibold transition ${
                quick === f.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {anyFilter && (
          <button
            type="button"
            onClick={() => { setSearch(''); setCompanyFilter('all'); setTraitFilter('all'); setQuick('all'); }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold"
          >
            <X className="w-3 h-3" /> Clear
          </button>
        )}

        <span className="ml-auto text-slate-400">
          {visibleRows.length.toLocaleString()} of {rows.length.toLocaleString()} workers
        </span>
      </div>

      {/* Per-company subtotal rows */}
      <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200/80 text-[10px] font-bold uppercase tracking-wider text-slate-600 font-mono">
          Company totals
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[640px]">
            <thead className="bg-white text-slate-400 uppercase text-[10px] tracking-wide">
              <tr>
                <th className="text-left px-3 py-1.5">Company</th>
                <th className="text-right px-3 py-1.5">Workers</th>
                <th className="text-right px-3 py-1.5">Production / day</th>
                <th className="text-right px-3 py-1.5">Wages / day</th>
                <th className="text-right px-3 py-1.5">Profit / day</th>
                <th className="text-right px-3 py-1.5">Avg profit</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {companySummary.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setCompanyFilter(companyFilter === c.id ? 'all' : c.id)}
                  className={`border-t border-slate-100 cursor-pointer transition-colors ${
                    c.disabled ? 'opacity-55 saturate-50 bg-slate-50/80' : ''
                  } ${companyFilter === c.id ? 'bg-amber-50' : (c.disabled ? '' : 'hover:bg-slate-50/70')}`}
                  title="Click to show only this company"
                >
                  <td className="px-3 py-1.5">
                    <span className="font-sans font-bold text-slate-900">{c.name}</span>
                    {c.regionName && <span className="text-[10px] text-slate-400 ml-1.5">{c.regionName}</span>}
                    <span className="text-[10px] text-slate-400 ml-1.5">{ITEM_NAMES[c.itemCode] || c.itemCode}</span>
                    {c.disabled && <span className="text-[10px] text-rose-500 ml-1.5">disabled</span>}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-600">{c.workers}</td>
                  <td className="px-3 py-1.5 text-right text-slate-700">{pp(c.pp)}</td>
                  <td className="px-3 py-1.5 text-right text-slate-600">-{money(c.wages)}</td>
                  <td className={`px-3 py-1.5 text-right font-bold ${tone(c.profit)}`}>{money(c.profit)}</td>
                  <td className={`px-3 py-1.5 text-right ${tone(c.workers ? c.profit / c.workers : 0)}`}>
                    {money(c.workers ? c.profit / c.workers : 0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Roster */}
      <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs min-w-[1260px]">
            <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
              <tr>
                <th className="text-left px-3 py-2.5 w-10">#</th>
                <SortHeader label="Worker" k="name" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} align="left" />
                <SortHeader label="Country" k="country" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} align="left" />
                <SortHeader label="Company" k="company" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} align="left" />
                <SortHeader label="Age" k="age" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                <SortHeader label="Wage / day" k="wage" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                <SortHeader label="Profit / day" k="profit" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                <SortHeader label="Production / day" k="production" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                <SortHeader label="Wage / PP" k="wagePp" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                <SortHeader label="Happiness" k="happiness" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                <SortHeader label="Potential" k="potential" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                <SortHeader label="Retires" k="retire" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                <th className="text-left px-3 py-2.5">Traits</th>
                <th className="text-left px-3 py-2.5">Tool / training</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {visibleRows.map((w, idx) => {
                const isSelected = selected.includes(w.rowKey);
                const traits = (Array.isArray(w.traits) ? w.traits : []).map((t) => getTraitInfo(t));
                const retireSoon = typeof w.retireInDays === 'number' && w.retireInDays <= 10;
                return (
                  <tr
                    key={w.rowKey}
                    onClick={() => toggleSelected(w.rowKey)}
                    className={`border-t border-slate-100 cursor-pointer transition-colors ${
                      w.disabled ? 'opacity-55 saturate-50 bg-slate-50/80' : ''
                    } ${
                      isSelected
                        ? 'bg-amber-50 ring-1 ring-inset ring-amber-300'
                        : (w.disabled ? '' : 'hover:bg-slate-50/70')
                    }`}
                    title={w.disabled ? 'Company is disabled' : 'Click to select for comparison'}
                  >
                    <td className="px-3 py-2.5 text-slate-400">{idx + 1}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-full overflow-hidden shrink-0 bg-slate-100 border border-slate-200">
                          <AiRobotAvatar gender={w.gender} />
                        </div>
                        <div className="min-w-0">
                          <div className="font-sans font-bold text-slate-900 truncate max-w-[150px]">{w.name}</div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {w.age ?? '?'} yrs · {String(w.gender) === 'female' ? 'F' : 'M'}
                            {w.disabled && <span className="text-rose-500"> · disabled</span>}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      <span className="mr-1">{w.flagEmoji}</span>
                      <span className="font-sans">{w.countryName}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-sans text-slate-800 truncate max-w-[160px]">{w.companyName}</div>
                      <div className="text-[10px] text-slate-400">{ITEM_NAMES[w.itemCode] || w.itemCode || '—'}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-600">{w.age ?? '—'}</td>
                    <td className="px-3 py-2.5 text-right text-slate-600">-{money(w.dailyWage)}</td>
                    <td className={`px-3 py-2.5 text-right font-bold ${tone(w.dailyProfit)}`}>
                      {money(w.dailyProfit)}
                      {w.dailyProfit < 0 && (
                        <span className="block text-[9px] font-bold uppercase text-rose-500">loses money</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-bold text-slate-900">{pp(w.dailyPp)}</td>
                    <td className="px-3 py-2.5 text-right text-slate-600" title={`Game value per PP: ${w.valuePerPp.toFixed(4)}`}>
                      {w.wagePerPp > 0 ? w.wagePerPp.toFixed(3) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-600">
                      {w.happiness !== null ? (
                        <span className="inline-flex items-center gap-1">
                          <Smile className={`w-3 h-3 ${w.happiness >= 50 ? 'text-emerald-500' : 'text-rose-500'}`} />
                          {w.happiness}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-600">
                      {w.potential !== null ? `${w.potential}/${w.potentialMax || 8}` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {typeof w.retireInDays === 'number' ? (
                        <span className={`inline-flex items-center gap-1 ${retireSoon ? 'text-amber-600 font-bold' : 'text-slate-600'}`}>
                          {retireSoon && <Clock className="w-3 h-3" />}
                          {w.retireInDays}d
                        </span>
                      ) : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="px-3 py-2.5">
                      {traits.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {traits.map((t, i) => {
                            const status = traitStatus(w, t, w.coworkersCount);
                            const mark = traitMark(t, status);
                            return (
                              <span
                                key={`${t.code}-${i}`}
                                title={`${t.name} — ${mark.label}. ${t.description}`}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-sans font-semibold ${t.badgeClass}`}
                              >
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${mark.dot}`} />
                                <span className="text-[11px] leading-none">{t.icon}</span>
                                <span className="hidden xl:inline">{t.name}</span>
                              </span>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-col gap-0.5">
                        {w.toolName ? (
                          <span
                            className={`inline-flex items-center gap-1 font-sans text-[11px] ${w.toolPct !== null && w.toolPct < 30 ? 'text-rose-600 font-bold' : 'text-slate-600'}`}
                            title={w.toolState !== null ? `Tool state ${w.toolState} / ${w.toolPct}%` : 'Equipped tool'}
                          >
                            <Wrench className="w-3 h-3 text-slate-400" />
                            <span className="truncate max-w-[110px]">{w.toolName}</span>
                            {w.toolPct !== null && <span className="text-[10px] font-mono">{w.toolPct}%</span>}
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-sans">No tool</span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[10px] text-slate-400 font-sans" title="Base production → trained production">
                          <GraduationCap className="w-3 h-3" />
                          {w.baseProduction ?? '—'} → {w.trainedProduction ?? '—'}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {visibleRows.length === 0 && (
          <div className="p-8 text-center text-slate-500 text-xs">
            <Users className="w-7 h-7 text-slate-300 mx-auto mb-2" />
            No workers match these filters. Clear the filters, or hire workers in a company.
          </div>
        )}
      </div>

      {/* Two-worker compare */}
      {compare.length === 2 && (
        <div className="bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 font-mono">
              Compare two workers
            </span>
            <button
              type="button"
              onClick={() => setSelected([])}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-900"
            >
              <X className="w-3 h-3" /> Clear
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[520px] font-mono">
              <thead className="bg-white text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="text-left px-3 py-1.5">Measure</th>
                  {compare.map((w) => (
                    <th key={w.rowKey} className="text-right px-3 py-1.5 text-slate-700 font-sans normal-case">
                      {w.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  { label: 'Company', value: (w) => w.companyName, text: true },
                  { label: 'Country', value: (w) => `${w.flagEmoji} ${w.countryName}`, text: true },
                  { label: 'Age', value: (w) => w.age ?? '—' },
                  { label: 'Production PP/day', value: (w) => pp(w.dailyPp) },
                  { label: 'Wage / day', value: (w) => `-${money(w.dailyWage)}` },
                  { label: 'Profit / day', value: (w) => money(w.dailyProfit), money: true },
                  { label: 'Wage / PP', value: (w) => (w.wagePerPp > 0 ? w.wagePerPp.toFixed(3) : '—') },
                  { label: 'Happiness', value: (w) => w.happiness ?? '—' },
                  { label: 'Potential', value: (w) => (w.potential !== null ? `${w.potential}/${w.potentialMax || 8}` : '—') },
                  { label: 'Retires in', value: (w) => (typeof w.retireInDays === 'number' ? `${w.retireInDays}d` : '—') },
                  { label: 'Traits', value: (w) => ((w.traits || []).map((t) => getTraitInfo(t)).map((t) => `${t.icon} ${t.name}`).join(', ') || '—'), text: true },
                  { label: 'Tool', value: (w) => (w.toolName ? `${w.toolName}${w.toolPct !== null ? ` (${w.toolPct}%)` : ''}` : 'No tool'), text: true }
                ].map((row) => (
                  <tr key={row.label} className="border-t border-slate-100">
                    <td className="px-3 py-1.5 text-slate-500 font-sans">{row.label}</td>
                    {compare.map((w) => (
                      <td
                        key={w.rowKey}
                        className={`px-3 py-1.5 text-right ${row.text ? 'font-sans text-slate-800' : 'text-slate-800'} ${row.money ? `font-bold ${tone(w.dailyProfit)}` : ''}`}
                      >
                        {row.value(w)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="text-[10px] text-slate-400 px-1">
        Profit uses the game value per PP minus the wage. A green trait mark means the trait works now. Disabled companies stay at the bottom. Click up to two rows to compare them.
      </div>
    </div>
  );
}
