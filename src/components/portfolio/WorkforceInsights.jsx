import React, { useMemo, useState } from 'react';
import { getCountryFlagTheme } from '../../data/countryFlagColors';

// Small helpers for the charts. Numbers stay short, so bars stay readable.
function short(value, digits = 0) {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return '0';
  return Number(number.toFixed(digits)).toLocaleString(undefined, {
    maximumFractionDigits: digits
  });
}

function percent(part, whole) {
  if (!whole) return 0;
  return Math.round((part / whole) * 100);
}

function binValues(values, count, digits = 0) {
  const list = values.filter((v) => Number.isFinite(v));
  if (list.length === 0) return [];
  const min = Math.min(...list);
  const max = Math.max(...list);
  if (min === max) return [{ label: short(min, digits), range: short(min, digits), min, max, count: list.length }];
  const width = (max - min) / count;
  const bins = Array.from({ length: count }, (_, i) => ({
    label: i === 0
      ? short(min, digits)
      : short(min + i * width, digits),
    range: `${short(min + i * width, digits)}–${short(min + (i + 1) * width, digits)}`,
    min: min + i * width,
    max: i === count - 1 ? max : min + (i + 1) * width,
    count: 0
  }));
  list.forEach((value) => {
    let index = Math.floor((value - min) / width);
    if (index >= count) index = count - 1;
    if (index < 0) index = 0;
    bins[index].count += 1;
  });
  return bins;
}

function Card({ title, hint, value, accent = 'from-amber-400 to-amber-600', children }) {
  return (
    <div className="group relative bg-white border border-slate-200/80 rounded-2xl p-3.5 shadow-xs transition-all duration-300 hover:shadow-lg hover:-translate-y-0.5 h-full flex flex-col overflow-visible">
      <div className={`absolute inset-x-0 top-0 h-0.5 bg-gradient-to-r ${accent} opacity-70`} />
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div className="text-[12px] font-bold uppercase tracking-wider text-slate-800 leading-tight truncate">
            {title}
          </div>
        </div>
        {value !== undefined && (
          <div className="text-right shrink-0">
            <div className="text-sm font-black text-slate-900 leading-none font-mono">{value}</div>
          </div>
        )}
      </div>
      <div className="flex-1 flex flex-col justify-center">
        {children}
      </div>
    </div>
  );
}

// Vertical columns. A click keeps one column selected and shows its detail.
function Columns({ items, tone = 'from-sky-400 to-indigo-500', unit = 'workers', onPick }) {
  const [picked, setPicked] = useState(null);
  const max = Math.max(1, ...items.map((i) => i.count));
  const chosen = picked !== null ? items[picked] : null;
  // Trend line points: one point above the middle of each bar, on the same
  // 0-100 height scale as the bars, so the line follows the distribution.
  const points = items.length > 1
    ? items.map((item, index) => {
        const x = ((index + 0.5) / items.length) * 100;
        const y = 100 - (item.count / max) * 100;
        return { x, y };
      })
    : [];
  // Smooth curve through the bar tops, so the trend line flows continuously.
  const linePath = points.length > 1
    ? (() => {
        let d = `M ${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`;
        for (let i = 0; i < points.length - 1; i++) {
          const p0 = points[i === 0 ? 0 : i - 1];
          const p1 = points[i];
          const p2 = points[i + 1];
          const p3 = points[i + 2 < points.length ? i + 2 : points.length - 1];
          const cp1x = p1.x + (p2.x - p0.x) / 6;
          const cp1y = p1.y + (p2.y - p0.y) / 6;
          const cp2x = p2.x - (p3.x - p1.x) / 6;
          const cp2y = p2.y - (p3.y - p1.y) / 6;
          d += ` C ${cp1x.toFixed(2)},${cp1y.toFixed(2)} ${cp2x.toFixed(2)},${cp2y.toFixed(2)} ${p2.x.toFixed(2)},${p2.y.toFixed(2)}`;
        }
        return d;
      })()
    : '';
  return (
    <div className="flex flex-col h-full mt-1.5">
      <div className="relative flex items-end gap-1 flex-1 min-h-[96px] sm:min-h-[120px] max-h-[200px]">
        {items.map((item, index) => {
          const height = Math.max(4, Math.round((item.count / max) * 100));
          const active = picked === index;
          return (
            <button
              key={`${item.label}-${index}`}
              type="button"
              onMouseEnter={() => setPicked(index)}
              onMouseLeave={() => setPicked(null)}
              onFocus={() => setPicked(index)}
              onBlur={() => setPicked(null)}
              onClick={() => {
                setPicked(active ? null : index);
                onPick?.(item);
              }}
              className="flex-1 min-w-0 flex flex-col justify-end h-full rounded-md focus:outline-none"
              title={`${item.range || item.label}: ${item.count} ${unit}`}
            >
              <span
                className={`w-full rounded-t-md bg-gradient-to-t ${tone} transition-all duration-300 ${active ? 'opacity-100 shadow-md ring-2 ring-slate-900/10' : 'opacity-75 group-hover:opacity-95'}`}
                style={{ height: `${height}%` }}
              />
            </button>
          );
        })}
        {items.length > 1 && (
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 w-full h-full overflow-visible"
            aria-hidden="true"
          >
            <path
              d={linePath}
              fill="none"
              stroke="#0f172a"
              strokeOpacity="0.55"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
      </div>
      <div className="flex gap-1 mt-1">
        {items.map((item, index) => (
          <div key={`label-${index}`} className="flex-1 min-w-0 text-center text-[8px] font-mono text-slate-400 truncate">
            {item.label}
          </div>
        ))}
      </div>
      <div className="mt-1.5 min-h-[16px] flex items-center justify-center">
        <span className="text-[9px] font-mono text-slate-500 text-center break-words">
          {chosen
            ? `${chosen.range || chosen.label} · ${chosen.count} ${unit}`
            : 'Tap a bar for details · line shows the trend'}
        </span>
      </div>
    </div>
  );
}

// Nationalities as compact cells: flag, country name and worker count, with
// the nation's flag colors as the cell background. Click one for details.
function NationTable({ items, onPick }) {
  return (
    <div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1">
        {items.map((item) => {
          const theme = getCountryFlagTheme(item.code);
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onPick?.(item)}
              title={`${item.label}: ${item.count} workers · click for details`}
              style={{ background: theme.gradient, borderColor: theme.borderColor }}
              className="relative overflow-hidden min-w-0 flex items-center gap-1.5 rounded-md border px-2 py-1.5 shadow-xs transition-all duration-300 animate-flag-wave hover:shadow-md focus:outline-none focus:ring-2 focus:ring-amber-300/60 cursor-pointer"
            >
              <span className="animate-flag-sheen" />
              <span className="relative z-10 shrink-0 text-sm leading-none animate-flag-flutter drop-shadow-xs">{item.flag}</span>
              <span className="relative z-10 min-w-0 flex-1 font-sans text-[10px] font-black uppercase tracking-wide text-[#1a1102] leading-tight truncate drop-shadow-[0_1px_1px_rgba(255,255,255,0.65)]">{item.label}</span>
              <span className="relative z-10 shrink-0 text-[10px] font-mono font-bold text-[#1a1102]">{item.count}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-1.5 text-center text-[9px] font-mono text-slate-400">Click a country for details</div>
    </div>
  );
}

// Sex split as a ring.
function Ring({ male, female, onPick }) {
  const total = male + female;
  const share = total > 0 ? male / total : 0;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative w-[112px] h-[112px] sm:w-[148px] sm:h-[148px] shrink-0 mx-auto">
        <svg viewBox="0 0 92 92" className="w-full h-full -rotate-90">
          <circle cx="46" cy="46" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="12" />
          <circle
            cx="46" cy="46" r={radius} fill="none" stroke="#38bdf8" strokeWidth="16"
            strokeDasharray={`${share * circumference} ${circumference}`}
            strokeLinecap="round"
            className="transition-all duration-700 cursor-pointer"
            onClick={() => onPick?.({ label: 'Male' })}
          />
          <circle
            cx="46" cy="46" r={radius} fill="none" stroke="#f472b6" strokeWidth="16"
            strokeDasharray={`${(1 - share) * circumference} ${circumference}`}
            strokeDashoffset={-share * circumference}
            strokeLinecap="round"
            className="transition-all duration-700 cursor-pointer"
            onClick={() => onPick?.({ label: 'Female' })}
          />
          {/* Wider, invisible hit areas so the whole slice is clickable */}
          <circle
            cx="46" cy="46" r={radius} fill="none" stroke="rgba(0,0,0,0.001)" strokeWidth="24"
            strokeDasharray={`${share * circumference} ${circumference}`}
            strokeLinecap="round"
            pointerEvents="stroke"
            className="cursor-pointer"
            onClick={() => onPick?.({ label: 'Male' })}
          />
          <circle
            cx="46" cy="46" r={radius} fill="none" stroke="rgba(0,0,0,0.001)" strokeWidth="24"
            strokeDasharray={`${(1 - share) * circumference} ${circumference}`}
            strokeDashoffset={-share * circumference}
            strokeLinecap="round"
            pointerEvents="stroke"
            className="cursor-pointer"
            onClick={() => onPick?.({ label: 'Female' })}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-base font-black text-slate-900 leading-none">{total}</span>
          <span className="text-[8px] uppercase tracking-wider text-slate-400">workers</span>
        </div>
      </div>
      <div className="space-y-1.5 text-[11px] font-mono w-full">
        <button
          type="button"
          onClick={() => onPick?.({ label: 'Male', count: male })}
          className="w-full flex items-center justify-between gap-2 text-left rounded-md px-1 py-0.5 -mx-1 hover:bg-sky-50 focus:outline-none focus:ring-2 focus:ring-sky-300/60"
        >
          <span className="flex items-center gap-1.5 text-sky-700 font-semibold"><span className="text-xs leading-none">♂</span> Male</span>
          <span className="font-bold text-slate-900">{male} <span className="text-slate-400 font-normal">({percent(male, total)}%)</span></span>
        </button>
        <button
          type="button"
          onClick={() => onPick?.({ label: 'Female', count: female })}
          className="w-full flex items-center justify-between gap-2 text-left rounded-md px-1 py-0.5 -mx-1 hover:bg-pink-50 focus:outline-none focus:ring-2 focus:ring-pink-300/60"
        >
          <span className="flex items-center gap-1.5 text-pink-600 font-semibold"><span className="text-xs leading-none">♀</span> Female</span>
          <span className="font-bold text-slate-900">{female} <span className="text-slate-400 font-normal">({percent(female, total)}%)</span></span>
        </button>
      </div>
    </div>
  );
}

// Pie for a small set of parts. A slice is hovered to show its share.
function Pie({ items, unit = 'workers', onPick }) {
  const [hover, setHover] = useState(null);
  const total = items.reduce((sum, item) => sum + item.count, 0);
  const radius = 42;
  const center = 50;
  let turn = 0;
  const slices = items.map((item, index) => {
    const sweep = total > 0 ? (item.count / total) * 360 : 0;
    const start = turn;
    turn += sweep;
    if (sweep <= 0) return { ...item, index, path: null, full: false };
    const point = (deg) => {
      const rad = ((deg - 90) * Math.PI) / 180;
      return [center + radius * Math.cos(rad), center + radius * Math.sin(rad)];
    };
    const [x1, y1] = point(start);
    const [x2, y2] = point(start + sweep);
    const large = sweep > 180 ? 1 : 0;
    const path = sweep >= 359.99
      ? null
      : `M ${center} ${center} L ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)} Z`;
    return { ...item, index, path, full: sweep >= 359.99 };
  });
  const picked = hover !== null ? items[hover] : null;

  return (
    <div className="flex flex-col items-center gap-3">
      <svg viewBox="0 0 100 100" className="w-[112px] h-[112px] sm:w-[148px] sm:h-[148px] shrink-0 mx-auto" role="img" aria-label="Tools">
        {slices.map((slice) => {
          const active = hover === slice.index;
          return slice.full ? (
            <circle key={slice.label} cx="50" cy="50" r={radius} fill={slice.color} opacity={active ? 1 : 0.9} />
          ) : slice.path ? (
            <path
              key={slice.label}
              d={slice.path}
              fill={slice.color}
              opacity={active ? 1 : 0.9}
              className="transition-opacity duration-200 cursor-pointer"
              onMouseEnter={() => setHover(slice.index)}
              onMouseLeave={() => setHover(null)}
              onClick={() => {
                setHover(slice.index);
                onPick?.(slice);
              }}
            >
              <title>{`${slice.label}: ${slice.count} ${unit}`}</title>
            </path>
          ) : null;
        })}
      </svg>
      <div className="space-y-1.5 text-[10px] font-mono min-w-0 flex-1">
        {items.map((item, index) => (
          <button
            key={item.label}
            type="button"
            onMouseEnter={() => setHover(index)}
            onMouseLeave={() => setHover(null)}
            onClick={() => {
              setHover(index);
              onPick?.(item);
            }}
            className="w-full flex items-center justify-between gap-2 text-left focus:outline-none"
          >
            <span className={`flex items-center gap-1.5 min-w-0 ${hover === index ? 'font-bold text-slate-900' : 'text-slate-600'}`}>
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: item.color }} />
              <span className="truncate">{item.label}</span>
            </span>
            <span className="shrink-0 text-slate-400">{item.count} <span className="text-slate-300">({percent(item.count, total)}%)</span></span>
          </button>
        ))}
        <div className="pt-0.5 text-[9px] text-slate-400 min-h-[12px] break-words">
          {picked ? `${picked.label} · ${picked.count} ${unit}` : 'Click a slice for details'}
        </div>
      </div>
    </div>
  );
}

// Put the matching workers on each bin, so a click can open the list.
function attachWorkers(bins, list, get) {
  return bins.map((bin) => ({
    ...bin,
    workers: list.filter((w) => {
      const value = get(w);
      return typeof value === 'number' && value >= bin.min && value <= bin.max;
    })
  }));
}

export default function WorkforceInsights({ rows = [], onPick }) {
  const active = useMemo(() => rows.filter((w) => !w.disabled), [rows]);

  const data = useMemo(() => {
    const total = active.length;
    const maleRows = active.filter((w) => String(w.gender) !== 'female');
    const femaleRows = active.filter((w) => String(w.gender) === 'female');
    const male = maleRows.length;
    const female = femaleRows.length;

    // Nationalities: one cell per country, biggest groups first.
    const nationMap = new Map();
    active.forEach((w) => {
      const key = w.countryName || 'Unknown';
      const item = nationMap.get(key) || {
        label: key,
        code: (w.countryCode || '').toUpperCase() || '—',
        flag: w.flagEmoji || '🌐',
        count: 0,
        workers: []
      };
      item.count += 1;
      item.workers.push(w);
      nationMap.set(key, item);
    });
    const nations = [...nationMap.values()].sort((a, b) => b.count - a.count);

    // Ages in bands starting at 18.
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
    ].map((band) => {
      const members = active.filter((w) => typeof w.age === 'number' && w.age >= band.min && w.age <= band.max);
      return { label: band.label, range: `${band.label} years`, count: members.length, workers: members };
    });

    const wages = active.map((w) => w.dailyWage).filter((v) => typeof v === 'number' && v > 0);
    const wageBins = attachWorkers(binValues(wages, 5, 1), active, (w) => w.dailyWage);
    const wageAvg = wages.length ? wages.reduce((a, b) => a + b, 0) / wages.length : 0;
    const wageSorted = [...wages].sort((a, b) => a - b);
    const wageMedian = wageSorted.length
      ? wageSorted[Math.floor(wageSorted.length / 2)]
      : 0;

    const production = active.map((w) => w.dailyPp).filter((v) => typeof v === 'number');
    const productionBins = attachWorkers(binValues(production, 5, 0), active, (w) => w.dailyPp);
    const productionAvg = production.length
      ? production.reduce((a, b) => a + b, 0) / production.length
      : 0;

    const jobBands = [
      { label: '<40', min: -Infinity, max: 39.999, tone: 'from-rose-400 to-rose-600' },
      { label: '40s', min: 40, max: 49.999, tone: 'from-orange-300 to-orange-500' },
      { label: '50s', min: 50, max: 59.999, tone: 'from-amber-300 to-amber-500' },
      { label: '60s', min: 60, max: 69.999, tone: 'from-lime-300 to-lime-500' },
      { label: '70s', min: 70, max: 79.999, tone: 'from-emerald-300 to-emerald-500' },
      { label: '80+', min: 80, max: Infinity, tone: 'from-teal-300 to-teal-600' }
    ];
    const happinessBands = jobBands.map((band) => {
      const members = active.filter((w) => typeof w.happiness === 'number' && w.happiness >= band.min && w.happiness <= band.max);
      return { label: band.label, tone: band.tone, range: `${band.label}% happiness`, count: members.length, workers: members };
    });
    const happinessValues = active.map((w) => w.happiness).filter((v) => typeof v === 'number');
    const happinessAvg = happinessValues.length
      ? happinessValues.reduce((a, b) => a + b, 0) / happinessValues.length
      : 0;

    const luckValue = (w) => {
      if (typeof w.luck === 'number') return w.luck;
      const base = w._raw?.base?.luck || 0;
      const trained = w._raw?.trained?.luck || 0;
      return base + trained;
    };
    const luckBands = [
      { label: '0', min: 0, max: 0.999 },
      { label: '1–2', min: 1, max: 2.999 },
      { label: '3–4', min: 3, max: 4.999 },
      { label: '5–6', min: 5, max: 6.999 },
      { label: '7–8', min: 7, max: 8.999 },
      { label: '9+', min: 9, max: Infinity }
    ].map((band) => {
      const members = active.filter((w) => {
        const value = luckValue(w);
        return value >= band.min && value <= band.max;
      });
      return { label: band.label, range: `Luck ${band.label}`, count: members.length, workers: members };
    });
    const luckAvg = active.length
      ? active.reduce((sum, w) => sum + luckValue(w), 0) / active.length
      : 0;

    // Distribution of the total production bonus, in ten-point bands.
    const bonusBands = [
      { label: '0–9', min: 0, max: 9.999 },
      { label: '10–19', min: 10, max: 19.999 },
      { label: '20–29', min: 20, max: 29.999 },
      { label: '30–39', min: 30, max: 39.999 },
      { label: '40–49', min: 40, max: 49.999 },
      { label: '50+', min: 50, max: Infinity }
    ].map((band) => {
      const members = active.filter((w) => (w.productionBonus || 0) >= band.min && (w.productionBonus || 0) <= band.max);
      return { label: band.label, range: `${band.label}% bonus`, count: members.length, workers: members };
    });
    const bonusAvg = active.length
      ? active.reduce((sum, w) => sum + (w.productionBonus || 0), 0) / active.length
      : 0;

    // Tool condition, as pie slices.
    const workingRows = active.filter((w) => !w.toolBroken && w.toolBonus > 0);
    const brokenRows = active.filter((w) => w.toolBroken);
    const noToolRows = active.filter((w) => !w.toolBroken && !(w.toolBonus > 0));
    const working = workingRows.length;
    const toolParts = [
      { label: 'Working tool', count: working, color: '#10b981', workers: workingRows },
      { label: 'Broken tool', count: brokenRows.length, color: '#f43f5e', workers: brokenRows },
      { label: 'No tool', count: noToolRows.length, color: '#94a3b8', workers: noToolRows }
    ];

    return {
      total, male, female, maleRows, femaleRows, nations, nationCount: nations.length, ageBands,
      wageBins, wageAvg, wageMedian,
      productionBins, productionAvg, happinessBands, happinessAvg,
      luckBands, luckAvg, bonusBands, bonusAvg, toolParts, working
    };
  }, [active]);

  if (data.total === 0) {
    return (
      <div className="bg-white border border-slate-200/80 rounded-xl p-6 text-center text-xs text-slate-500">
        <Users className="w-6 h-6 text-slate-300 mx-auto mb-2" />
        No active workers to show.
      </div>
    );
  }

  // A click on a bar, slice or cell opens the workers in that group.
  const openGroup = (title, workers, sortKey = 'production') => {
    if (!workers || workers.length === 0) return;
    onPick?.({ title, workers, sortKey });
  };
  const pickBin = (label, suffix, sortKey) => (item) =>
    openGroup(`${label} · ${item.range || item.label}${suffix || ''}`, item.workers, sortKey);
  const sexRows = { Male: data.maleRows, Female: data.femaleRows };

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
        <Card
          title="Nationalities"
          accent="from-sky-400 to-indigo-500"
        >
          <NationTable
            items={data.nations}
            onPick={(item) => openGroup(`Nationality · ${item.label}`, item.workers, 'name')}
          />
        </Card>

        <Card
          title="Sex split"
          value={`${percent(data.male, data.total)} / ${percent(data.female, data.total)}`}
          accent="from-sky-400 to-pink-500"
        >
          <Pie
            items={[
              { label: 'Male', count: data.male, color: '#38bdf8' },
              { label: 'Female', count: data.female, color: '#f472b6' }
            ]}
            onPick={(item) => openGroup(`Sex · ${item.label}`, sexRows[item.label], 'name')}
          />
        </Card>

        <Card
          title="Age spread"
          value={`${short(data.ageBands.reduce((sum, b) => sum + b.count, 0))}`}
          accent="from-indigo-400 to-violet-600"
        >
          <Columns items={data.ageBands} tone="from-indigo-400 to-violet-600" onPick={pickBin('Age', '', 'age')} />
        </Card>

        <Card
          title="Wages / day"
          value={`${short(data.wageAvg, 2)}`}
          accent="from-amber-300 to-amber-600"
        >
          <Columns items={data.wageBins} tone="from-amber-300 to-amber-600" onPick={pickBin('Wages / day', ' BTC', 'wage')} />
          <div className="mt-1 text-[10px] font-mono text-slate-500">
            Avg <b className="text-slate-800">{short(data.wageAvg, 2)}</b> · Median <b className="text-slate-800">{short(data.wageMedian, 2)}</b> BTC
          </div>
        </Card>

        <Card
          title="Production / day"
          value={`${short(data.productionAvg)} PP`}
          accent="from-emerald-400 to-teal-600"
        >
          <Columns items={data.productionBins} tone="from-emerald-400 to-teal-600" onPick={pickBin('Production / day', ' PP', 'production')} />
          <div className="mt-1 text-[10px] font-mono text-slate-500">
            Average <b className="text-slate-800">{short(data.productionAvg)} PP</b> per worker
          </div>
        </Card>

        <Card
          title="Happiness"
          value={`${short(data.happinessAvg)}%`}
          accent="from-lime-300 to-emerald-600"
        >
          <Columns items={data.happinessBands} tone="from-lime-300 to-emerald-600" unit="workers" onPick={pickBin('Happiness', '', 'happiness')} />
          <div className="mt-1 text-[10px] font-mono text-slate-500">
            Average morale <b className="text-slate-800">{short(data.happinessAvg)}%</b>
          </div>
        </Card>

        <Card
          title="Luck"
          value={short(data.luckAvg, 1)}
          accent="from-violet-400 to-fuchsia-600"
        >
          <Columns items={data.luckBands} tone="from-violet-400 to-fuchsia-600" onPick={pickBin('Luck', '', 'production')} />
          <div className="mt-1 text-[10px] font-mono text-slate-500">
            Average luck <b className="text-slate-800">{short(data.luckAvg, 1)}</b>
          </div>
        </Card>

        <Card
          title="Production bonus"
          value={`+${short(data.bonusAvg)}%`}
          accent="from-amber-300 to-rose-500"
        >
          <Columns items={data.bonusBands} tone="from-amber-300 to-rose-500" unit="workers" onPick={pickBin('Production bonus', '', 'bonus')} />
          <div className="mt-1 text-[10px] font-mono text-slate-500">
            Average bonus <b className="text-slate-800">+{short(data.bonusAvg)}%</b>
          </div>
        </Card>

        <Card
          title="Tools"
          value={`${percent(data.working, data.total)}%`}
          accent="from-slate-400 to-slate-700"
        >
          <Pie items={data.toolParts} onPick={(item) => openGroup(`Tools · ${item.label}`, item.workers, 'tool')} />
        </Card>
      </div>
    </div>
  );
}
