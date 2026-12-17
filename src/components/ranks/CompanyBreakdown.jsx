import React, { useMemo } from 'react';
import { RECIPES } from '../../data/gameData';
import { getCompanyTheme } from '../../data/companyThemes';
import { buildCompanyBreakdown } from '../../services/rankEngine';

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

function Donut({ segments, centerLabel, centerValue, centerUnit, centerTone = 'text-slate-900', emptyText, ariaLabel, valueDigits = 0, valueTone = null }) {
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
              key={s.label}
              cx="21"
              cy="21"
              r="15.9155"
              fill="none"
              stroke={s.color}
              strokeWidth="6"
              strokeDasharray={`${s.share} ${100 - s.share}`}
              strokeDashoffset={-s.offset}
            />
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
          <div key={s.label} className="flex items-center gap-2 text-[11px]">
            <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: s.color }} />
            <span className="truncate flex-1 text-slate-600 font-medium" title={s.label}>{s.label}</span>
            <span className="font-mono font-bold text-slate-800 tabular-nums whitespace-nowrap w-11 text-right">
              {s.share.toFixed(1)}%
            </span>
            <span className={`font-mono text-slate-400 tabular-nums whitespace-nowrap w-16 text-right ${valueTone ? valueTone(s.value) : ''}`}>
              {fmt(s.value, valueDigits)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function CompanyBreakdown({ rows = [], rangeLabel = '', companyName, showCards = false }) {
  const data = useMemo(() => buildCompanyBreakdown(rows), [rows]);

  const colorFor = useMemo(() => {
    const map = new Map();
    data.products.forEach((p, i) => map.set(p.itemCode, PALETTE[i % PALETTE.length]));
    return (code) => map.get(code) || PALETTE[PALETTE.length - 1];
  }, [data.products]);

  if (data.totalCompanies === 0) return null;

  // All products, sorted by average profit (highest first).
  const avgProducts = data.products.slice().sort((a, b) => b.avgProfit - a.avgProfit);
  const avgMaxPos = avgProducts.reduce((max, p) => Math.max(max, p.avgProfit), 0);
  const avgMaxNeg = avgProducts.reduce((max, p) => Math.max(max, -p.avgProfit), 0);
  const avgRange = avgMaxPos + avgMaxNeg || 1;
  const avgPosShare = avgMaxPos / avgRange;
  const avgNegShare = avgMaxNeg / avgRange;

  const profitPie = buildPie(data.products, 'totalProfit', colorFor);
  const countPie = buildPie(data.products, 'count', colorFor);
  const revenuePie = buildPie(data.products, 'totalRevenue', colorFor);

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

  return (
    <div className="mt-2 space-y-3">
      {showCards ? (
        /* Overview: metric cards first, workforce at the top. */
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2">
          {cards.map((c) => (
            <div key={c.label} className="bg-white border border-slate-200/80 rounded-xl px-3 py-2.5 shadow-xs min-w-0">
              <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400 truncate">{c.label}</div>
              <div className={`text-sm sm:text-base font-black font-mono tabular-nums truncate ${c.tone}`}>{c.value}</div>
              <div className={`text-[9px] font-mono truncate ${c.subTone}`}>{c.sub}</div>
            </div>
          ))}
        </div>
      ) : (
        /* Top ranges: total workforce strip at the top. */
        <div className="bg-white border border-slate-200/80 rounded-xl px-3 py-2 shadow-xs flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">Total workforce</span>
          <span className="text-sm font-black font-mono text-slate-900 tabular-nums">{fmtInt(data.totalWorkers)}</span>
          <span className="text-[10px] font-mono text-slate-400">workers</span>
          <span className="text-[10px] font-mono text-slate-500">{fmt(data.totalPp, 0)} PP/day</span>
          <span className="text-[10px] font-mono text-slate-400 ml-auto">
            {rangeLabel} · {fmtInt(data.totalCompanies)} companies
          </span>
        </div>
      )}

      {/* Charts: three pies across on wide screens, then the full-width bar chart. */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
        <Panel title="Companies by product" hint="share of companies" className="flex flex-col">
          <Donut
            segments={countPie.segments}
            centerLabel="Companies"
            centerValue={fmtInt(data.totalCompanies)}
            centerUnit={rangeLabel}
            emptyText="No companies in this range."
            ariaLabel="Companies by product"
            valueDigits={0}
          />
        </Panel>

        <Panel title="Profit share by product" hint="share of positive profit" className="flex flex-col">
          <Donut
            segments={profitPie.segments}
            centerLabel="Profit"
            centerValue={fmt(data.totalProfit, 0)}
            centerUnit="BTC/day"
            centerTone={moneyTone(data.totalProfit)}
            valueTone={moneyTone}
            emptyText="No positive profit in this range."
            ariaLabel="Profit share by product"
          />
        </Panel>

        <Panel title="Revenue / day by product" hint="share of total revenue" className="xl:order-3">
          <Donut
            segments={revenuePie.segments}
            centerLabel="Revenue"
            centerValue={fmt(data.totalRevenue, 0)}
            centerUnit="BTC/day"
            centerTone={moneyTone(data.totalRevenue)}
            valueTone={moneyTone}
            emptyText="No revenue in this range."
            ariaLabel="Revenue share by product"
          />
        </Panel>

        <Panel title="Average profit / day by product" hint="all products" className="xl:col-span-3 xl:order-4">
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
                  <div
                    key={p.itemCode}
                    className="flex-1 min-w-0 flex flex-col items-center"
                    title={`${productName(p.itemCode)}: ${fmt(p.avgProfit)} BTC/day average across ${fmtInt(p.count)} companies`}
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
                              className="w-3/5 max-w-7 rounded-t-sm transition-all"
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
                              className="w-3/5 max-w-7 rounded-b-sm transition-all"
                              style={{ height: `${(negH / avgNegShare)}%`, backgroundColor: color }}
                            />
                          )}
                        </div>
                      )}
                    </div>
                    <span className="mt-1.5 w-full text-center text-[9px] leading-tight text-slate-500 font-medium break-normal">
                      {productName(p.itemCode)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </Panel>

      </div>

      {/* Product detail grid: the last item in the breakdown. */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-3 sm:p-4 shadow-xs min-w-0">
        <div className="overflow-x-auto">
          <div className="min-w-[860px]">
            <div className="grid grid-cols-[160px_84px_92px_92px_96px_96px_86px_72px_72px_1fr] gap-2 px-2 pb-2 border-b border-slate-200 text-[9px] font-bold uppercase tracking-wide text-slate-400">
              <span>Product</span>
              <span className="text-right">Companies</span>
              <span className="text-right">Avg / day</span>
              <span className="text-right">Median / day</span>
              <span className="text-right">Total / day</span>
              <span className="text-right">Revenue / day</span>
              <span className="text-right">Margin</span>
              <span className="text-right">Workers</span>
              <span className="text-right">PP / day</span>
              <span>Best company</span>
            </div>
            <div className="divide-y divide-slate-100">
              {data.products.map((p) => {
                const marginPct = p.margin === null ? null : Math.max(0, Math.min(1, p.margin));
                return (
                  <div
                    key={p.itemCode}
                    className="grid grid-cols-[160px_84px_92px_92px_96px_96px_86px_72px_72px_1fr] items-center gap-2 px-2 py-1.5 text-[11px]"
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
                      {p.best && companyName ? companyName(p.best.id) : p.best ? p.best.id : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
