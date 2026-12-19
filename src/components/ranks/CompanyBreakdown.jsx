import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Plus, Minus } from 'lucide-react';
import { RECIPES } from '../../data/gameData';
import { getCompanyTheme } from '../../data/companyThemes';
import { buildCompanyBreakdown } from '../../services/rankEngine';
import { openUserProfile } from '../../services/userProfileStore';

const ITEM_NAMES = RECIPES.reduce((acc, r) => {
  acc[r.id] = r.name;
  return acc;
}, {});

// One colour per product, by profit size, so every chart uses the same colour.
const PALETTE = [
  '#0f766e', '#f59e0b', '#3b82f6', '#ef4444', '#8b5cf6', '#10b981',
  '#ec4899', '#f97316', '#06b6d4', '#84cc16', '#a855f7', '#64748b',
  '#14b8a6', '#eab308', '#6366f1', '#f43f5e', '#d946ef', '#22c55e',
  '#fb7185', '#0ea5e9', '#a3e635', '#8b5cf6', '#e11d48', '#475569',
  '#2dd4bf', '#c084fc', '#facc15', '#fb923c'
];

const PRODUCT_COLUMNS = [
  { key: 'product', label: 'Product', align: 'left' },
  { key: 'count', label: 'Companies', align: 'right' },
  { key: 'avgProfit', label: 'Avg / day', align: 'right' },
  { key: 'medianProfit', label: 'Median / day', align: 'right' },
  { key: 'totalProfit', label: 'Total / day', align: 'right' },
  { key: 'totalRevenue', label: 'Revenue / day', align: 'right' },
  { key: 'margin', label: 'Margin', align: 'right' },
  { key: 'workers', label: 'Workers', align: 'right' },
  { key: 'totalPp', label: 'PP / day', align: 'right' },
  { key: 'best', label: 'Best company', align: 'left' }
];

function productName(code) {
  if (!code || code === 'unknown') return 'Unknown';
  return ITEM_NAMES[code] || code;
}

function fmt(value, digits = 2) {
  const v = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  const sign = v < 0 ? '-' : '';
  return `${sign}${Math.abs(v).toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  })}`;
}

function fmtInt(value) {
  const v = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return v.toLocaleString();
}

function pct(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${(value * 100).toFixed(1)}%`;
}

// Default money colours used across the app: green above zero, red below zero,
// blue at zero. Every currency value uses these, always.
function moneyTone(value) {
  const v = typeof value === 'number' ? value : 0;
  if (v > 0) return 'text-emerald-700';
  if (v < 0) return 'text-rose-600';
  return 'text-blue-600';
}

// Bar colour in the vertical chart comes from the company theme, the same
// green / blue / purple / grey highlight used in the portfolio tables.
function productBarColor(itemCode) {
  return getCompanyTheme(itemCode || '').accentColor;
}

function productSortValue(product, key, companyName) {
  switch (key) {
    case 'product':
      return productName(product.itemCode).toLowerCase();
    case 'count':
      return product.count || 0;
    case 'avgProfit':
      return product.avgProfit || 0;
    case 'medianProfit':
      return product.medianProfit || 0;
    case 'totalProfit':
      return product.totalProfit || 0;
    case 'totalRevenue':
      return product.totalRevenue || 0;
    case 'margin':
      return typeof product.margin === 'number' ? product.margin : -Infinity;
    case 'workers':
      return product.workers || 0;
    case 'totalPp':
      return product.totalPp || 0;
    case 'best': {
      const best = product.best;
      if (!best) return '';
      return String(companyName ? companyName(best.id) : best.id || '').toLowerCase();
    }
    default:
      return 0;
  }
}

function Panel({ title, hint, children, className = '' }) {
  return (
    <div className={`bg-white border border-slate-200/80 rounded-xl p-3 sm:p-4 shadow-xs min-w-0 ${className}`}>
      {title && (
        <div className="flex items-baseline justify-between gap-2 mb-3">
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{title}</h3>
          {hint && <span className="text-[10px] text-slate-400 font-mono">{hint}</span>}
        </div>
      )}
      {children}
    </div>
  );
}

// Every positive product gets its own slice. Shares add up to 100% of the
// positive total.
function buildPie(products, valueKey, colorFor) {
  const positive = products
    .filter((p) => typeof p[valueKey] === 'number' && p[valueKey] > 0)
    .sort((a, b) => b[valueKey] - a[valueKey]);
  const total = positive.reduce((sum, p) => sum + p[valueKey], 0);
  let cursor = 0;
  const segments = positive.map((p) => {
    const share = total > 0 ? (p[valueKey] / total) * 100 : 0;
    const seg = {
      itemCode: p.itemCode,
      label: productName(p.itemCode),
      value: p[valueKey],
      color: colorFor(p.itemCode),
      share,
      offset: cursor
    };
    cursor += share;
    return seg;
  });
  return { segments, total };
}

function Donut({ segments, centerLabel, centerValue, centerUnit, centerTone = 'text-slate-900', emptyText, ariaLabel, valueDigits = 0, valueTone = null, onProductClick }) {
  if (segments.length === 0) {
    return <div className="py-8 text-center text-[11px] text-slate-400">{emptyText || 'No data in this range.'}</div>;
  }
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative w-36 h-36 shrink-0">
        {/* All text lives inside the SVG viewBox, so it scales with the circle
            and is squeezed to fit inside the ring's inner opening. */}
        <svg viewBox="0 0 42 42" className="w-full h-full -rotate-90" role="img" aria-label={ariaLabel}>
          <circle cx="21" cy="21" r="15.9155" fill="none" stroke="#f1f5f9" strokeWidth="6" />
          {segments.map((s) => (
            <circle
              key={s.itemCode}
              cx="21"
              cy="21"
              r="15.9155"
              fill="none"
              stroke={s.color}
              strokeWidth="6"
              strokeDasharray={`${s.share} ${100 - s.share}`}
              strokeDashoffset={-s.offset}
              className={onProductClick ? 'cursor-pointer' : ''}
              onClick={() => onProductClick?.(s.itemCode)}
            >
              <title>{`${s.label}: click to see its companies`}</title>
            </circle>
          ))}
          {/* Undo the -90deg chart rotation for the centre text. */}
          <g transform="rotate(90 21 21)" textAnchor="middle" fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace">
            {(() => {
              // Inner opening has radius 12.9 units (15.9155 - stroke 6 / 2).
              // Keep text within 21 units wide so it never touches the ring.
              const maxW = 21;
              const fit = (text, size) => {
                const str = String(text ?? '');
                return {
                  textLength: Math.min(maxW, Math.max(str.length * size * 0.62, 1)),
                  lengthAdjust: 'spacingAndGlyphs'
                };
              };
              const labelStr = String(centerLabel || '').toUpperCase();
              return (
                <>
                  <text x="21" y="18.3" fontSize="2.1" fontWeight="700" fill="#94a3b8" letterSpacing="0.15" {...fit(labelStr, 2.1)}>
                    {labelStr}
                  </text>
                  <text x="21" y="23.4" fontSize="4.6" fontWeight="900" fill="currentColor" className={centerTone} {...fit(centerValue, 4.6)}>
                    {centerValue}
                  </text>
                  {centerUnit && (
                    <text x="21" y="26.6" fontSize="1.9" fill="#94a3b8" {...fit(centerUnit, 1.9)}>
                      {centerUnit}
                    </text>
                  )}
                </>
              );
            })()}
          </g>
        </svg>
      </div>
      <div className="w-full min-w-0 max-h-52 overflow-auto space-y-1 pr-1">
        {segments.map((s) => (
          <button
            key={s.itemCode}
            type="button"
            onClick={() => onProductClick?.(s.itemCode)}
            title={`See companies making ${s.label}`}
            className="w-full flex items-center gap-2 text-[11px] text-left rounded px-1 -mx-1 hover:bg-slate-50 cursor-pointer"
          >
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: s.color }} />
            <span className="truncate flex-1 text-slate-600 font-medium" title={s.label}>{s.label}</span>
            <span className="font-mono font-bold text-slate-800 tabular-nums whitespace-nowrap w-11 text-right">
              {s.share.toFixed(1)}%
            </span>
            <span className={`font-mono text-slate-400 tabular-nums whitespace-nowrap w-16 text-right ${valueTone ? valueTone(s.value) : ''}`}>
              {fmt(s.value, valueDigits)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function SortHead({ column, sortKey, sortDir, onSort }) {
  const active = sortKey === column.key;
  const arrow = active ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '';
  return (
    <button
      type="button"
      onClick={() => onSort(column.key)}
      title={`Sort by ${column.label.toLowerCase()}`}
      className={`flex items-center gap-0.5 text-[9px] font-bold uppercase tracking-wide hover:text-slate-900 ${
        column.align === 'right' ? 'justify-end' : 'text-left'
      } ${active ? 'text-slate-900' : 'text-slate-400'}`}
    >
      {column.label}{arrow}
    </button>
  );
}

function ProductCompaniesModal({ productCode, rows, color, companyName, playerName, onClose, onOpenCompany, onOpenPlayer, onEnsureNames }) {
  const list = useMemo(() => (
    (Array.isArray(rows) ? rows : [])
      .filter((c) => (c.itemCode || 'unknown') === productCode)
      .slice()
      .sort((a, b) => (b.dailyProfit || 0) - (a.dailyProfit || 0))
  ), [rows, productCode]);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const totalProfit = list.reduce((sum, c) => sum + (typeof c.dailyProfit === 'number' ? c.dailyProfit : 0), 0);
  const totalRevenue = list.reduce((sum, c) => sum + (typeof c.dailyValue === 'number' ? c.dailyValue : 0), 0);
  const totalWorkers = list.reduce((sum, c) => sum + (typeof c.workerCount === 'number' ? c.workerCount : 0), 0);

  useEffect(() => {
    if (!onEnsureNames) return;
    const companyIds = [];
    const playerIds = [];
    (Array.isArray(rows) ? rows : [])
      .filter((c) => (c.itemCode || 'unknown') === productCode)
      .forEach((c) => {
        if (c.id) companyIds.push(c.id);
        if (c.ownerId) playerIds.push(c.ownerId);
      });
    onEnsureNames(playerIds, companyIds);
  }, [onEnsureNames, rows, productCode]);

  return createPortal(
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-5xl max-h-[88vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 px-4 py-3 bg-slate-50 border-b border-slate-200 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-3 h-3 rounded-sm shrink-0" style={{ backgroundColor: color }} />
              <h3 className="text-sm font-black text-slate-900 truncate">{productName(productCode)} companies</h3>
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span><b className="text-slate-800">{fmtInt(list.length)}</b> companies</span>
              <span><b className="text-slate-800">{fmtInt(totalWorkers)}</b> workers</span>
              <span>
                Revenue / day <b className="text-slate-800">{fmt(totalRevenue)}</b>
              </span>
              <span>
                Profit / day <b className={moneyTone(totalProfit)}>{fmt(totalProfit)}</b>
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 w-7 h-7 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 flex items-center justify-center"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto p-3 sm:p-4">
          <div className="overflow-x-auto">
            <div className="min-w-[760px]">
              <div className="grid grid-cols-[34px_1fr_1fr_70px_92px_100px_100px] gap-2 px-2 pb-2 border-b border-slate-200 text-[9px] font-bold uppercase tracking-wide text-slate-400">
                <span>#</span>
                <span>Company</span>
                <span>Owner</span>
                <span className="text-right">Workers</span>
                <span className="text-right">Production / day</span>
                <span className="text-right">Revenue / day</span>
                <span className="text-right">Profit / day</span>
              </div>
              <div className="divide-y divide-slate-100">
                {list.map((c, index) => {
                  const owner = playerName && c.ownerId ? playerName(c.ownerId) : (c.ownerId || '—');
                  const name = companyName ? companyName(c.id) : (c.id || '—');
                  return (
                    <div
                      key={c.id}
                      className="grid grid-cols-[34px_1fr_1fr_70px_92px_100px_100px] items-center gap-2 px-2 py-1.5 text-[11px]"
                    >
                      <span className="font-mono text-slate-400">{index + 1}</span>
                      <span className="min-w-0">
                        {onOpenCompany ? (
                          <button
                            type="button"
                            onClick={() => onOpenCompany(c.id)}
                            title={`Open ${name}`}
                            className="max-w-full truncate text-left font-bold text-slate-900 hover:text-amber-700 hover:underline underline-offset-2"
                          >
                            {name}
                          </button>
                        ) : (
                          <span className="block truncate font-bold text-slate-900">{name}</span>
                        )}
                      </span>
                      <span className="min-w-0">
                        {c.ownerId ? (
                          <button
                            type="button"
                            onClick={() => openUserProfile({ userId: c.ownerId, user: { username: owner } })}
                            title={`View ${owner}'s profile`}
                            className="max-w-full truncate text-left text-slate-700 hover:text-amber-700 hover:underline underline-offset-2"
                          >
                            {owner}
                          </button>
                        ) : (
                          <span className="block truncate text-slate-700">{owner}</span>
                        )}
                      </span>
                      <span className="text-right font-mono text-slate-600 tabular-nums">{fmtInt(c.workerCount)}</span>
                      <span className="text-right font-mono text-slate-700 tabular-nums">{fmt(c.dailyPp, 1)}</span>
                      <span className={`text-right font-mono tabular-nums ${moneyTone(c.dailyValue)}`}>{fmt(c.dailyValue)}</span>
                      <span className={`text-right font-mono font-bold tabular-nums ${moneyTone(c.dailyProfit)}`}>{fmt(c.dailyProfit)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

function LossCompaniesModal({ rows, companyName, playerName, onClose, onOpenCompany, onOpenPlayer }) {
  const [sortKey, setSortKey] = useState('dailyProfit');
  const [sortDir, setSortDir] = useState('asc');
  const [sortTouched, setSortTouched] = useState(false);
  const list = useMemo(() => (Array.isArray(rows) ? rows : []).filter((c) => (typeof c.dailyProfit === 'number' ? c.dailyProfit : 0) < 0), [rows]);
  const sorted = useMemo(() => {
    if (!sortKey || !sortDir) return list.slice();
    const dir = sortDir === 'asc' ? 1 : -1;
    return list.slice().sort((a, b) => {
      let av, bv;
      switch (sortKey) {
        case 'company': av = (companyName ? companyName(a.id) : a.id || '').toLowerCase(); bv = (companyName ? companyName(b.id) : b.id || '').toLowerCase(); break;
        case 'owner': av = (playerName && a.ownerId ? playerName(a.ownerId) : a.ownerId || '').toLowerCase(); bv = (playerName && b.ownerId ? playerName(b.ownerId) : b.ownerId || '').toLowerCase(); break;
        case 'workers': av = a.workerCount || 0; bv = b.workerCount || 0; break;
        case 'production': av = a.dailyPp || 0; bv = b.dailyPp || 0; break;
        case 'revenue': av = a.dailyValue || 0; bv = b.dailyValue || 0; break;
        case 'profit': av = a.dailyProfit || 0; bv = b.dailyProfit || 0; break;
        default: av = 0; bv = 0;
      }
      if (typeof av === 'string') return String(av).localeCompare(String(bv)) * dir;
      return (av - bv) * dir;
    });
  }, [list, sortKey, sortDir, companyName, playerName]);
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
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = 'unset'; };
  }, [onClose]);
  const SortH = ({ k, label, align = 'right' }) => (
    <button type="button" onClick={() => handleSort(k)} className={`text-[9px] font-bold uppercase tracking-wide hover:text-slate-900 ${align === 'right' ? 'text-right w-full' : 'text-left'} ${sortKey === k ? 'text-slate-900' : 'text-slate-400'}`}>{label}{sortKey === k ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''}</button>
  );
  return createPortal(
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2 sm:p-4" onClick={onClose}>
      <div className="bg-white w-full max-w-5xl max-h-[88vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 px-4 py-3 bg-slate-50 border-b border-slate-200 shrink-0">
          <div>
            <h3 className="text-sm font-black text-slate-900">Loss-making companies</h3>
            <div className="text-[11px] font-mono text-slate-500">{sorted.length} companies · click a column to sort</div>
          </div>
          <button type="button" onClick={onClose} className="w-7 h-7 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 flex items-center justify-center" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex-1 overflow-auto p-3 sm:p-4">
          <div className="overflow-x-auto">
            <div className="min-w-[760px]">
              <div className="grid grid-cols-[34px_1fr_1fr_70px_92px_100px_100px] gap-2 px-2 pb-2 border-b border-slate-200 items-center">
                <span className="text-[9px] font-bold uppercase tracking-wide text-slate-400">#</span>
                <SortH k="company" label="Company" align="left" />
                <SortH k="owner" label="Owner" align="left" />
                <SortH k="workers" label="Workers" />
                <SortH k="production" label="Production / day" />
                <SortH k="revenue" label="Revenue / day" />
                <SortH k="profit" label="Profit / day" />
              </div>
              <div className="divide-y divide-slate-100">
                {sorted.map((c, index) => {
                  const owner = playerName && c.ownerId ? playerName(c.ownerId) : (c.ownerId || '—');
                  const name = companyName ? companyName(c.id) : (c.id || '—');
                  return (
                    <div key={c.id} className="grid grid-cols-[34px_1fr_1fr_70px_92px_100px_100px] items-center gap-2 px-2 py-1.5 text-[11px]">
                      <span className="font-mono text-slate-400">{index + 1}</span>
                      <span className="min-w-0">{onOpenCompany ? <button type="button" onClick={() => onOpenCompany(c.id)} className="max-w-full truncate text-left font-bold text-slate-900 hover:text-amber-700 hover:underline underline-offset-2">{name}</button> : <span className="block truncate font-bold text-slate-900">{name}</span>}</span>
                      <span className="min-w-0">{c.ownerId ? <button type="button" onClick={() => openUserProfile({ userId: c.ownerId, user: { username: owner } })} className="max-w-full truncate text-left text-slate-700 hover:text-amber-700 hover:underline underline-offset-2">{owner}</button> : <span className="block truncate text-slate-700">{owner}</span>}</span>
                      <span className="text-right font-mono text-slate-600 tabular-nums">{fmtInt(c.workerCount)}</span>
                      <span className="text-right font-mono text-slate-700 tabular-nums">{fmt(c.dailyPp, 1)}</span>
                      <span className={`text-right font-mono tabular-nums ${moneyTone(c.dailyValue)}`}>{fmt(c.dailyValue)}</span>
                      <span className={`text-right font-mono font-bold tabular-nums ${moneyTone(c.dailyProfit)}`}>{fmt(c.dailyProfit)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

function WorkforceModal({ workers, onClose }) {
  const ageBands = [
    { label: '18-24', min: 18, max: 24 },
    { label: '25-29', min: 25, max: 29 },
    { label: '30-34', min: 30, max: 34 },
    { label: '35-39', min: 35, max: 39 },
    { label: '40-44', min: 40, max: 44 },
    { label: '45-49', min: 45, max: 49 },
    { label: '50-54', min: 50, max: 54 },
    { label: '55-59', min: 55, max: 59 },
    { label: '60+', min: 60, max: 200 }
  ];
  const male = workers.filter((w) => String(w.sex || w.gender) !== 'female').length;
  const female = workers.filter((w) => String(w.sex || w.gender) === 'female').length;
  const total = workers.length || 1;
  const bands = ageBands.map((b) => ({
    ...b,
    count: workers.filter((w) => typeof w.age === 'number' && w.age >= b.min && w.age <= b.max).length
  }));
  const max = Math.max(1, ...bands.map((b) => b.count));
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = 'unset'; };
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2 sm:p-4" onClick={onClose}>
      <div className="bg-white w-full max-w-3xl max-h-[88vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 px-4 py-3 bg-slate-50 border-b border-slate-200 shrink-0">
          <div>
            <h3 className="text-sm font-black text-slate-900">Workforce</h3>
            <div className="text-[11px] font-mono text-slate-500">{workers.length} workers</div>
          </div>
          <button type="button" onClick={onClose} className="w-7 h-7 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 flex items-center justify-center" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex-1 overflow-auto p-4 space-y-4">
          <div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-2">Gender split</div>
            <div className="flex items-center gap-4">
              <div className="text-sm font-mono">Male {male} ({Math.round(male / total * 100)}%)</div>
              <div className="text-sm font-mono">Female {female} ({Math.round(female / total * 100)}%)</div>
            </div>
            <div className="mt-2 h-2 w-full rounded-full overflow-hidden bg-slate-100 flex">
              <div className="h-full bg-sky-400" style={{ width: `${male / total * 100}%` }} />
              <div className="h-full bg-pink-400" style={{ width: `${female / total * 100}%` }} />
            </div>
          </div>
          <div>
            <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-2">Age spread</div>
            <div className="flex items-end gap-1 h-32">
              {bands.map((b) => (
                <div key={b.label} className="flex-1 flex flex-col items-center justify-end h-full">
                  <div className="w-full bg-indigo-400 rounded-t" style={{ height: `${Math.max(4, (b.count / max) * 100)}%` }} />
                  <div className="text-[8px] font-mono text-slate-400 mt-1 truncate w-full text-center">{b.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

function DistModal({ title, threshold, countAbove, total, onClose }) {
  const abovePct = total > 0 ? (countAbove / total) * 100 : 0;
  const belowPct = 100 - abovePct;
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = 'unset'; };
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2 sm:p-4" onClick={onClose}>
      <div className="bg-white w-full max-w-md max-h-[88vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 px-4 py-3 bg-slate-50 border-b border-slate-200 shrink-0">
          <div>
            <h3 className="text-sm font-black text-slate-900">{title}</h3>
            <div className="text-[11px] font-mono text-slate-500">threshold {fmt(threshold)}</div>
          </div>
          <button type="button" onClick={onClose} className="w-7 h-7 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 flex items-center justify-center" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-4 space-y-3">
          <div className="text-xs font-mono text-slate-600">{countAbove} of {total} companies above ({abovePct.toFixed(1)}%)</div>
          <div className="flex items-end gap-2 h-32">
            <div className="flex-1 flex flex-col items-center justify-end h-full">
              <div className="w-full bg-emerald-500 rounded-t" style={{ height: `${Math.max(4, abovePct)}%` }} />
              <div className="text-[9px] font-mono text-slate-400 mt-1">Above</div>
            </div>
            <div className="flex-1 flex flex-col items-center justify-end h-full">
              <div className="w-full bg-rose-400 rounded-t" style={{ height: `${Math.max(4, belowPct)}%` }} />
              <div className="text-[9px] font-mono text-slate-400 mt-1">Below</div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

function SplitModal({ title, rows, valueKey, topPct, setTopPct, onClose }) {
  const sorted = useMemo(() => (Array.isArray(rows) ? rows : []).slice().sort((a, b) => (b[valueKey] || 0) - (a[valueKey] || 0)), [rows, valueKey]);
  const n = sorted.length || 1;
  const topCount = Math.max(1, Math.round(n * (topPct / 100)));
  const topRows = sorted.slice(0, topCount);
  const restRows = sorted.slice(topCount);
  const metric = (arr, key) => arr.length ? arr.reduce((s, c) => s + (c[key] || 0), 0) / arr.length : 0;
  const medianOf = (arr, key) => {
    if (!arr.length) return 0;
    const vals = arr.map((c) => c[key] || 0).sort((a, b) => a - b);
    const mid = Math.floor(vals.length / 2);
    return vals.length % 2 ? vals[mid] : (vals[mid - 1] + vals[mid]) / 2;
  };
  const topProfitAvg = metric(topRows, 'dailyProfit');
  const restProfitAvg = metric(restRows, 'dailyProfit');
  const topProfitMedian = medianOf(topRows, 'dailyProfit');
  const restProfitMedian = medianOf(restRows, 'dailyProfit');
  const topTotal = topRows.reduce((s, c) => s + (c[valueKey] || 0), 0);
  const restTotal = restRows.reduce((s, c) => s + (c[valueKey] || 0), 0);
  const pieTotal = Math.abs(topTotal) + Math.abs(restTotal) || 1;
  const topShare = Math.abs(topTotal) / pieTotal;
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = 'unset'; };
  }, [onClose]);
  const adjust = (delta) => setTopPct((p) => Math.min(100, Math.max(1, p + delta)));
  const setFromInput = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return;
    setTopPct(Math.min(100, Math.max(1, Math.round(n))));
  };
  return createPortal(
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-2 sm:p-4" onClick={onClose}>
      <div className="bg-white w-full max-w-2xl max-h-[88vh] rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 px-4 py-3 bg-slate-50 border-b border-slate-200 shrink-0">
          <div>
            <h3 className="text-sm font-black text-slate-900">{title}</h3>
            <div className="text-[11px] font-mono text-slate-500">Top {topPct}% vs rest {100 - topPct}%</div>
          </div>
          <button type="button" onClick={onClose} className="w-7 h-7 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 flex items-center justify-center" aria-label="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex-1 overflow-auto p-4 space-y-4">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono text-slate-500">Top share</span>
            <button type="button" onClick={() => adjust(-1)} className="w-7 h-7 rounded border border-slate-300 bg-white flex items-center justify-center"><Minus className="w-3 h-3" /></button>
            <input type="number" min="1" max="100" value={topPct} onChange={(e) => setFromInput(e.target.value)} className="w-14 px-1 py-0.5 rounded border border-slate-300 bg-white text-center font-mono text-xs" />
            <span className="font-mono text-slate-500">%</span>
            <button type="button" onClick={() => adjust(1)} className="w-7 h-7 rounded border border-slate-300 bg-white flex items-center justify-center"><Plus className="w-3 h-3" /></button>
            <span className="text-[10px] font-mono text-slate-400 ml-auto">Rest {100 - topPct}%</span>
          </div>
          <div className="grid grid-cols-2 gap-3 text-[11px] font-mono">
            <div className="bg-slate-50 rounded-xl p-3">
              <div className="text-[9px] font-bold uppercase text-slate-400">Top {topPct}%</div>
              <div className="text-slate-800">Companies {topRows.length}</div>
              <div className="text-slate-800">Avg profit {fmt(topProfitAvg)}</div>
              <div className="text-slate-800">Median profit {fmt(topProfitMedian)}</div>
            </div>
            <div className="bg-slate-50 rounded-xl p-3">
              <div className="text-[9px] font-bold uppercase text-slate-400">Rest {100 - topPct}%</div>
              <div className="text-slate-800">Companies {restRows.length}</div>
              <div className="text-slate-800">Avg profit {fmt(restProfitAvg)}</div>
              <div className="text-slate-800">Median profit {fmt(restProfitMedian)}</div>
            </div>
          </div>
          <div className="flex flex-col items-center gap-2">
            <svg viewBox="0 0 42 42" className="w-32 h-32 -rotate-90">
              <circle cx="21" cy="21" r="15.9155" fill="none" stroke="#f1f5f9" strokeWidth="6" />
              <circle cx="21" cy="21" r="15.9155" fill="none" stroke="#2563eb" strokeWidth="6" strokeDasharray={`${topShare * 100} ${100 - topShare * 100}`} />
              {Math.abs(restTotal) > 0 && (
                <circle cx="21" cy="21" r="15.9155" fill="none" stroke="#dc2626" strokeWidth="6" strokeDasharray={`${(1 - topShare) * 100} ${topShare * 100}`} strokeDashoffset={-topShare * 100} />
              )}
            </svg>
            <div className="text-[10px] font-mono text-slate-500 flex gap-3">
              <span><span className="inline-block w-2 h-2 bg-blue-600 mr-1" />{fmt(topTotal)}</span>
              <span><span className="inline-block w-2 h-2 bg-red-600 mr-1" />{fmt(restTotal)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function CompanyBreakdown({
  rows = [],
  allRows = [],
  workers = [],
  rangeLabel = '',
  companyName,
  playerName,
  showCards = false,
  onOpenCompany,
  onOpenPlayer,
  onEnsureNames
}) {
  const [sortKey, setSortKey] = useState('totalProfit');
  const [sortDir, setSortDir] = useState('desc');
  const [sortTouched, setSortTouched] = useState(false);
  const [openProduct, setOpenProduct] = useState(null);
  const [openModal, setOpenModal] = useState(null);
  const [splitTopPct, setSplitTopPct] = useState(20);

  const data = useMemo(() => buildCompanyBreakdown(rows), [rows]);
  const fullData = useMemo(() => {
    if (!Array.isArray(allRows) || allRows.length === 0 || allRows === rows) return data;
    return buildCompanyBreakdown(allRows);
  }, [allRows, rows, data]);

  const colorFor = useMemo(() => {
    const map = new Map();
    data.products.forEach((p, i) => map.set(p.itemCode, PALETTE[i % PALETTE.length]));
    return (code) => map.get(code) || PALETTE[PALETTE.length - 1];
  }, [data.products]);

  if (data.totalCompanies === 0) return null;

  // All products, sorted by average profit (highest first) for the bar chart.
  const avgProducts = data.products.slice().sort((a, b) => b.avgProfit - a.avgProfit);
  const avgMaxPos = avgProducts.reduce((max, p) => Math.max(max, p.avgProfit), 0);
  const avgMaxNeg = avgProducts.reduce((max, p) => Math.max(max, -p.avgProfit), 0);
  const avgRange = avgMaxPos + avgMaxNeg || 1;
  const avgPosShare = avgMaxPos / avgRange;
  const avgNegShare = avgMaxNeg / avgRange;

  // Product grid order follows the chosen column and direction.
  const sortedProducts = !sortKey || !sortDir
    ? data.products.slice()
    : data.products.slice().sort((a, b) => {
        const av = productSortValue(a, sortKey, companyName);
        const bv = productSortValue(b, sortKey, companyName);
        if (typeof av === 'string' || typeof bv === 'string') {
          return String(av).localeCompare(String(bv)) * (sortDir === 'asc' ? 1 : -1);
        }
        return (av - bv) * (sortDir === 'asc' ? 1 : -1);
      });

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

  const profitPie = buildPie(data.products, 'totalProfit', colorFor);
  const countPie = buildPie(data.products, 'count', colorFor);

  const cards = [
    {
      label: 'Workforce',
      value: fmtInt(data.totalWorkers),
      sub: `${fmt(data.totalPp, 0)} PP/day`,
      tone: 'text-slate-900',
      subTone: 'text-slate-400'
    },
    {
      label: 'Companies',
      value: fmtInt(data.totalCompanies),
      sub: data.lossCount > 0 ? `${fmtInt(data.lossCount)} loss-making` : 'none loss-making',
      tone: 'text-slate-900',
      subTone: data.lossCount > 0 ? 'text-amber-600' : 'text-slate-400'
    },
    {
      label: 'Total profit / day',
      value: fmt(data.totalProfit),
      sub: `margin ${pct(data.margin)}`,
      tone: moneyTone(data.totalProfit),
      subTone: 'text-slate-400'
    },
    {
      label: 'Average profit / day',
      value: fmt(data.avgProfit),
      sub: 'per company',
      tone: moneyTone(data.avgProfit),
      subTone: 'text-slate-400'
    },
    {
      label: 'Median profit / day',
      value: fmt(data.medianProfit),
      sub: 'per company',
      tone: moneyTone(data.medianProfit),
      subTone: 'text-slate-400'
    },
    {
      label: 'Revenue / day',
      value: fmt(data.totalRevenue),
      sub: `wages ${fmt(data.totalWage)}`,
      tone: moneyTone(data.totalRevenue),
      subTone: 'text-slate-400'
    }
  ];

  const openProductModal = (code) => {
    if (!code) return;
    setOpenProduct(code);
  };

  return (
    <div className="mt-2 space-y-3">
      {showCards ? (
        /* Overview: metric cards first, workforce at the top. */
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
          {cards.map((c) => {
            const clickable = true;
            const onClick = () => {
              if (c.label === 'Workforce') setOpenModal('workforce');
              else if (c.label === 'Companies') setOpenModal('loss');
              else if (c.label === 'Total profit / day') { setSplitTopPct(20); setOpenModal('splitProfit'); }
              else if (c.label === 'Average profit / day') setOpenModal('avgDist');
              else if (c.label === 'Median profit / day') setOpenModal('medianDist');
              else if (c.label === 'Revenue / day') { setSplitTopPct(20); setOpenModal('splitRevenue'); }
            };
            return (
            <button
              key={c.label}
              type="button"
              onClick={onClick}
              className="text-left bg-white border border-slate-200/80 rounded-xl px-3 py-2.5 shadow-xs min-w-0 hover:border-amber-300 hover:shadow-sm transition"
            >
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400 truncate">{c.label}</div>
              <div className={`text-sm sm:text-base font-black font-mono tabular-nums truncate ${c.tone}`}>{c.value}</div>
              <div className={`text-[9px] font-mono truncate ${c.subTone}`}>{c.sub}</div>
            </button>
            );
          })}
        </div>
      ) : (
        /* Top ranges: total workforce strip at the top. */
        <button type="button" onClick={() => setOpenModal('workforce')} className="w-full text-left bg-white border border-slate-200/80 rounded-xl px-3 py-2 shadow-xs flex flex-wrap items-center gap-x-3 gap-y-1 hover:border-amber-300">
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Total workforce</span>
          <span className="text-sm font-black font-mono text-slate-900 tabular-nums">{fmtInt(data.totalWorkers)}</span>
          <span className="text-[10px] font-mono text-slate-400">workers</span>
          <span className="text-[10px] font-mono text-slate-500">{fmt(data.totalPp, 0)} PP/day</span>
          <span className="text-[10px] font-mono text-slate-400 ml-auto">
            {rangeLabel} · {fmtInt(data.totalCompanies)} companies
          </span>
        </button>
      )}


      {/* Charts: three pies across on wide screens, then the full-width bar chart. */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        <Panel title="Companies by product" hint="click a slice or name" className="flex flex-col">
          <Donut
            segments={countPie.segments}
            centerLabel="Companies"
            centerValue={fmtInt(data.totalCompanies)}
            centerUnit={rangeLabel}
            emptyText="No companies in this range."
            ariaLabel="Companies by product"
            valueDigits={0}
            onProductClick={openProductModal}
          />
        </Panel>

        <Panel title="Profit share by product" hint="click a slice or name" className="flex flex-col">
          <Donut
            segments={profitPie.segments}
            centerLabel="Profit"
            centerValue={fmt(data.totalProfit, 0)}
            centerUnit="BTC/day"
            centerTone={moneyTone(data.totalProfit)}
            valueTone={moneyTone}
            emptyText="No positive profit in this range."
            ariaLabel="Profit share by product"
            onProductClick={openProductModal}
          />
        </Panel>

        <Panel title="Average profit / day by product" hint="all products · click a bar" className="xl:col-span-2">
          <div className="overflow-x-auto">
            {/* Columns share the full panel width, with a 56px minimum each,
                so bars fill the row on wide screens and scroll on narrow ones. */}
            <div
              className="flex items-stretch gap-1.5"
              style={{ minWidth: `${avgProducts.length * 56 + Math.max(avgProducts.length - 1, 0) * 6}px` }}
            >
              {avgProducts.map((p) => {
                const posH = avgMaxPos > 0 ? (Math.max(p.avgProfit, 0) / avgRange) * 100 : 0;
                const negH = avgMaxNeg > 0 ? (Math.max(-p.avgProfit, 0) / avgRange) * 100 : 0;
                const color = productBarColor(p.itemCode);
                return (
                  <button
                    key={p.itemCode}
                    type="button"
                    onClick={() => openProductModal(p.itemCode)}
                    className="flex-1 min-w-0 flex flex-col items-center cursor-pointer group focus:outline-none"
                    title={`${productName(p.itemCode)}: ${fmt(p.avgProfit)} BTC/day average across ${fmtInt(p.count)} companies. Click to see its companies.`}
                  >
                    <span className={`text-[8px] font-mono font-bold tabular-nums whitespace-nowrap mb-1 ${moneyTone(p.avgProfit)}`}>
                      {fmt(p.avgProfit, 1)}
                    </span>
                    <div className="w-full h-44 flex flex-col items-center">
                      {/* Positive area: bars grow up from the zero line. */}
                      {avgPosShare > 0 && (
                        <div className="w-full flex items-end justify-center" style={{ height: `${avgPosShare * 100}%` }}>
                          {p.avgProfit > 0 && (
                            <div
                              className="w-3/5 max-w-7 rounded-t-sm transition-all group-hover:opacity-80"
                              style={{ height: `${(posH / avgPosShare)}%`, backgroundColor: color }}
                            />
                          )}
                        </div>
                      )}
                      {/* Zero line */}
                      <div className="w-full border-t border-slate-200" />
                      {/* Negative area: bars grow down from the zero line. */}
                      {avgNegShare > 0 && (
                        <div className="w-full flex items-start justify-center" style={{ height: `${avgNegShare * 100}%` }}>
                          {p.avgProfit < 0 && (
                            <div
                              className="w-3/5 max-w-7 rounded-b-sm transition-all group-hover:opacity-80"
                              style={{ height: `${(negH / avgNegShare)}%`, backgroundColor: color }}
                            />
                          )}
                        </div>
                      )}
                    </div>
                    <span className="mt-1.5 w-full text-center text-[9px] leading-tight text-slate-500 font-medium break-normal group-hover:text-slate-900 group-hover:underline underline-offset-2">
                      {productName(p.itemCode)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </Panel>

      </div>

      {/* Product detail grid: the last item in the breakdown. Sortable; click
          a row or a product name to see its companies. */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-3 sm:p-4 shadow-xs min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
          <h3 className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Products</h3>
          <span className="text-[10px] text-slate-400 font-mono">Click a column to sort · click a product to see its companies</span>
        </div>
        <div className="overflow-x-auto">
          <div className="min-w-[860px]">
            <div className="grid grid-cols-[160px_84px_92px_92px_96px_96px_86px_72px_72px_1fr] items-center gap-2 px-2 pb-2 border-b border-slate-200">
              {PRODUCT_COLUMNS.map((column) => (
                <SortHead
                  key={column.key}
                  column={column}
                  sortKey={sortKey}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
              ))}
            </div>
            <div className="divide-y divide-slate-100">
              {sortedProducts.map((p) => {
                const marginPct = p.margin === null ? null : Math.max(0, Math.min(1, p.margin));
                return (
                  <div
                    key={p.itemCode}
                    onClick={() => openProductModal(p.itemCode)}
                    title={`See companies making ${productName(p.itemCode)}`}
                    className="grid grid-cols-[160px_84px_92px_92px_96px_96px_86px_72px_72px_1fr] items-center gap-2 px-2 py-1.5 text-[11px] cursor-pointer hover:bg-slate-50 transition-colors"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: colorFor(p.itemCode) }} />
                      <span className="truncate font-semibold text-slate-800" title={productName(p.itemCode)}>
                        {productName(p.itemCode)}
                      </span>
                    </span>
                    <span className="text-right font-mono text-slate-700 tabular-nums">
                      {fmtInt(p.count)}
                      <span className="block text-[9px] text-slate-400">{pct(p.share)}</span>
                    </span>
                    <span className={`text-right font-mono font-bold tabular-nums ${moneyTone(p.avgProfit)}`}>
                      {fmt(p.avgProfit)}
                    </span>
                    <span className={`text-right font-mono tabular-nums ${moneyTone(p.medianProfit)}`}>{fmt(p.medianProfit)}</span>
                    <span className={`text-right font-mono font-bold tabular-nums ${moneyTone(p.totalProfit)}`}>
                      {fmt(p.totalProfit)}
                    </span>
                    <span className={`text-right font-mono tabular-nums ${moneyTone(p.totalRevenue)}`}>{fmt(p.totalRevenue)}</span>
                    <span className="flex items-center justify-end gap-1.5">
                      <span className="block w-10 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <span
                          className={`block h-full rounded-full ${p.margin !== null && p.margin < 0 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                          style={{ width: `${marginPct === null ? 0 : Math.max(marginPct > 0 ? 4 : 0, marginPct * 100)}%` }}
                        />
                      </span>
                      <span className="font-mono text-slate-600 tabular-nums w-10 text-right">{pct(p.margin)}</span>
                    </span>
                    <span className="text-right font-mono text-slate-600 tabular-nums">{fmtInt(p.workers)}</span>
                    <span className="text-right font-mono text-slate-600 tabular-nums">{fmt(p.totalPp, 0)}</span>
                    <span className="truncate text-slate-600">
                      {p.best && onOpenCompany ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenCompany(p.best.id);
                          }}
                          title={`Open ${companyName ? companyName(p.best.id) : 'company'}`}
                          className="max-w-full truncate text-left text-slate-600 hover:text-amber-700 hover:underline underline-offset-2"
                        >
                          {companyName ? companyName(p.best.id) : p.best.id}
                        </button>
                      ) : (
                        p.best && companyName ? companyName(p.best.id) : p.best ? p.best.id : '—'
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {openModal === 'loss' && (
        <LossCompaniesModal
          rows={rows}
          companyName={companyName}
          playerName={playerName}
          onClose={() => setOpenModal(null)}
          onOpenCompany={onOpenCompany}
          onOpenPlayer={onOpenPlayer}
        />
      )}
      {openModal === 'workforce' && (
        <WorkforceModal workers={workers} onClose={() => setOpenModal(null)} />
      )}
      {openModal === 'avgDist' && (
        <DistModal
          title="Average profit / day"
          threshold={data.avgProfit}
          countAbove={rows.filter((c) => (c.dailyProfit || 0) > data.avgProfit).length}
          total={rows.length}
          onClose={() => setOpenModal(null)}
        />
      )}
      {openModal === 'medianDist' && (
        <DistModal
          title="Median profit / day"
          threshold={data.medianProfit}
          countAbove={rows.filter((c) => (c.dailyProfit || 0) > data.medianProfit).length}
          total={rows.length}
          onClose={() => setOpenModal(null)}
        />
      )}
      {openModal === 'splitProfit' && (
        <SplitModal
          title="Total profit / day"
          rows={rows}
          valueKey="dailyProfit"
          topPct={splitTopPct}
          setTopPct={setSplitTopPct}
          onClose={() => setOpenModal(null)}
        />
      )}
      {openModal === 'splitRevenue' && (
        <SplitModal
          title="Revenue / day"
          rows={rows}
          valueKey="dailyValue"
          topPct={splitTopPct}
          setTopPct={setSplitTopPct}
          onClose={() => setOpenModal(null)}
        />
      )}

      {openProduct ? (
        <ProductCompaniesModal
          productCode={openProduct}
          rows={rows}
          color={colorFor(openProduct)}
          companyName={companyName}
          playerName={playerName}
          onClose={() => setOpenProduct(null)}
          onOpenCompany={onOpenCompany}
          onOpenPlayer={onOpenPlayer}
          onEnsureNames={onEnsureNames}
        />
      ) : null}
    </div>
  );
}
