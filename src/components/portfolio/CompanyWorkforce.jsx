import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ChevronRight,
  Clock,
  Banknote,
  Coins,
  Gauge,
  Wrench,
  Sparkles,
  Smile,
  Cog,
  ArrowRight,
  ShieldCheck
} from 'lucide-react';
import ItemIcon from '../common/ItemIcon';
import { getTraitInfo } from '../../data/employeeTraits';
import { getWorkerIndividualBonusBreakdown } from '../../data/marketMath';
import { getCountryFlag, getCountryName } from '../../data/wareraCountries';
import GoldCoin from '../common/GoldCoin';
import { openUserProfile } from '../../services/userProfileStore';

/**
 * Gender aware "no profile picture" icon: a plain silhouette with no plate.
 * Male is blue, female is pink.
 */
export function FaceAvatar({ gender = 'male', size = 44, className = '' }) {
  const isFemale = String(gender).toLowerCase() === 'female';
  const tone = isFemale ? '#ec4899' : '#3b82f6';
  const hairTone = isFemale ? '#be185d' : tone;

  return (
    <div
      className={`shrink-0 ${className}`}
      style={{ width: size, height: size }}
      title={isFemale ? 'Female worker' : 'Male worker'}
    >
      <svg viewBox="0 0 64 64" fill="none" className="w-full h-full">
        {isFemale ? (
          <g>
            <path d="M18 62 C18 46, 25 40, 32 40 C39 40, 46 46, 46 62 Z" fill={tone} />
            <ellipse cx="32" cy="27" rx="11" ry="13" fill={tone} />
            <path
              d="M20 27 C19 13, 45 13, 44 27 C44 34, 42 40, 39 43 C38 37, 37 34, 35 33 C28 33, 26 37, 25 43 C22 40, 20 34, 20 27 Z"
              fill={hairTone}
            />
          </g>
        ) : (
          <g>
            <path d="M17 62 C17 46, 24 39, 32 39 C40 39, 47 46, 47 62 Z" fill={tone} />
            <ellipse cx="32" cy="26" rx="12" ry="13.5" fill={tone} />
          </g>
        )}
      </svg>
    </div>
  );
}

/**
 * Shows the worker's official game profile picture when it is available,
 * and falls back to the gender silhouette otherwise.
 */
function ProfileAvatar({ avatarUrl, gender = 'male', size = 44 }) {
  const [failed, setFailed] = useState(false);
  if (!avatarUrl || failed) {
    return <FaceAvatar gender={gender} size={size} />;
  }
  return (
    <img
      src={avatarUrl}
      alt=""
      onError={() => setFailed(true)}
      className="rounded-full object-cover shrink-0"
      style={{ width: size, height: size }}
    />
  );
}

function money(value, digits = 2) {
  const n = Number.isFinite(Number(value)) ? Number(value) : 0;
  return `${n >= 0 ? '' : '-'}${Math.abs(n).toFixed(digits)}`;
}

// One rule for every money value: green above zero, red below zero, blue at zero.
function moneyTone(value) {
  const n = Number(value) || 0;
  return n > 0 ? 'text-emerald-600' : n < 0 ? 'text-rose-500' : 'text-blue-500';
}

function rateOf(worker, company) {
  if (typeof worker?.ratePerPp === 'number') return worker.ratePerPp;
  if (typeof company?.ratePerPp === 'number') return company.ratePerPp;
  return 0;
}

/**
 * Resolves the money and speed figures for one worker. Every card, popup and
 * row uses this function, so the numbers stay the same everywhere.
 */
export function getWorkerFigures(worker, company) {
  const ratePerPp = rateOf(worker, company);
  const hourlyOutputPp = Number(worker?.hourlyOutputPp ?? (worker?.dailyOutputPp ? worker.dailyOutputPp / 24 : 0)) || 0;
  const dailyOutputPp = Number(worker?.dailyOutputPp ?? hourlyOutputPp * 24) || 0;
  const hourlyWage = Number(worker?.hourlyWage ?? worker?.wage ?? 0) || 0;
  const dailyWage = Number(worker?.dailyWage ?? hourlyWage * 24) || 0;
  const hourlyRevenue = hourlyOutputPp * ratePerPp;
  const dailyRevenue = Number(worker?.dailyProductionValue ?? dailyOutputPp * ratePerPp) || 0;
  const dailyProfit = Number(worker?.dailyProfit ?? (dailyRevenue - dailyWage)) || 0;
  const margin = dailyRevenue > 0 ? (dailyProfit / dailyRevenue) * 100 : 0;
  const breakdown = worker?.individualBonusBreakdown
    || getWorkerIndividualBonusBreakdown(worker, company || {}, company?.ownerMgmtBonusPct || 0);

  return {
    ratePerPp,
    hourlyOutputPp,
    dailyOutputPp,
    hourlyWage,
    dailyWage,
    hourlyRevenue,
    dailyRevenue,
    dailyProfit,
    margin,
    breakdown
  };
}

/* ------------------------------------------------------------------ */
/* Shared popup shell                                                  */
/* ------------------------------------------------------------------ */

function PopupShell({ title, subtitle, onClose, children, maxWidth = 'max-w-lg' }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-6 bg-slate-950/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} max-h-[88vh] overflow-y-auto bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 animate-in fade-in slide-in-from-bottom-2 duration-150`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 bg-white/95 backdrop-blur border-b border-slate-100">
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold text-slate-900 font-sans truncate">{title}</h3>
            {subtitle ? <p className="text-[11px] text-slate-500 font-mono mt-0.5">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-4 sm:px-5 py-4">{children}</div>
      </div>
    </div>,
    document.body
  );
}

function BreakdownRow({ icon, label, value, tone = 'text-slate-900', hint }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 border-b border-slate-100 last:border-0">
      <span className="flex items-center gap-2 text-[11px] text-slate-600 font-sans min-w-0">
        {icon}
        <span className="truncate">{label}</span>
      </span>
      <span className={`text-[11px] font-mono font-bold text-right shrink-0 ${tone}`}>
        {value}
        {hint ? <span className="block text-[9px] font-normal text-slate-400 font-sans">{hint}</span> : null}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Metric breakdown popup                                              */
/* ------------------------------------------------------------------ */

function MetricBreakdownPopup({ metric, worker, company, itemCode, onClose }) {
  const f = getWorkerFigures(worker, company);
  const b = f.breakdown;
  const itemName = company?.recipe?.name || itemCode || 'output';

  const config = {
    output: {
      title: 'Hourly Output Breakdown',
      subtitle: `${worker?.name || worker?.username || 'Worker'} · ${f.hourlyOutputPp.toFixed(2)} PP/h`,
      rows: [
        { label: 'Base production', value: `${(b.baseProdStat ?? 0).toFixed(2)} PROD`, hint: `${(b.baseHourlyPp ?? 0).toFixed(2)} PP/h` },
        { label: 'Tool (AnvilBreaker)', value: `${b.toolBonus > 0 ? '+' : ''}${Number(b.toolBonus || 0).toFixed(1)}%`, tone: b.toolBonus >= 0 ? 'text-emerald-600' : 'text-rose-500' },
        { label: 'Traits', value: `${b.traitBonus > 0 ? '+' : ''}${Number(b.traitBonus || 0).toFixed(1)}%`, tone: b.traitBonus >= 0 ? 'text-emerald-600' : 'text-rose-500' },
        { label: 'Morale', value: `${b.hapBonus > 0 ? '+' : ''}${Number(b.hapBonus || 0).toFixed(1)}%`, tone: b.hapBonus >= 0 ? 'text-emerald-600' : 'text-rose-500' },
        { label: 'Specialization', value: `${b.specBonus > 0 ? '+' : ''}${Number(b.specBonus || 0).toFixed(1)}%`, tone: b.specBonus >= 0 ? 'text-emerald-600' : 'text-rose-500' },
        { label: 'Owner management', value: `${b.mgmtBonus > 0 ? '+' : ''}${Number(b.mgmtBonus || 0).toFixed(1)}%`, tone: b.mgmtBonus >= 0 ? 'text-emerald-600' : 'text-rose-500' },
        { label: 'Facility manager', value: `${b.managerBonus > 0 ? '+' : ''}${Number(b.managerBonus || 0).toFixed(1)}%`, tone: b.managerBonus >= 0 ? 'text-emerald-600' : 'text-rose-500' },
        { label: 'Region bonus', value: `${b.regionalBonus > 0 ? '+' : ''}${Number(b.regionalBonus || 0).toFixed(1)}%`, tone: b.regionalBonus >= 0 ? 'text-emerald-600' : 'text-rose-500' },
        { label: 'Total bonus', value: `${b.totalBonus > 0 ? '+' : ''}${Number(b.totalBonus || 0).toFixed(1)}%`, tone: 'text-slate-900' }
      ]
    },
    wage: {
      title: 'Hourly Wage Breakdown',
      subtitle: `${worker?.name || worker?.username || 'Worker'} · ${f.hourlyWage.toFixed(4)} BTC/h`,
      rows: [
        { label: 'Hourly wage', value: `-${money(f.hourlyWage, 4)} BTC/h`, tone: moneyTone(-f.hourlyWage) },
        { label: 'Daily wage', value: `-${money(f.dailyWage, 3)} BTC/day`, tone: moneyTone(-f.dailyWage), hint: 'hourly × 24' },
        { label: 'Weekly wage', value: `-${money(f.dailyWage * 7, 2)} BTC/week`, tone: moneyTone(-f.dailyWage * 7) },
        { label: 'Monthly wage', value: `-${money(f.dailyWage * 30, 2)} BTC/month`, tone: moneyTone(-f.dailyWage * 30) },
        { label: 'Happiness', value: worker?.happiness != null ? `${Number(worker.happiness).toFixed(0)}%` : '50%', hint: worker?.happinessBreakdown ? 'affects morale bonus' : undefined }
      ]
    },
    revenue: {
      title: 'Hourly Revenue Breakdown',
      subtitle: `${worker?.name || worker?.username || 'Worker'} · ${f.hourlyRevenue.toFixed(3)} BTC/h`,
      rows: [
        { label: `Output (${itemName})`, value: `${f.hourlyOutputPp.toFixed(2)} PP/h` },
        { label: 'Game value per PP', value: `${f.ratePerPp.toFixed(4)} BTC`, hint: 'nets out raw materials' },
        { label: 'Hourly revenue', value: `+${money(f.hourlyRevenue, 4)} BTC/h`, tone: moneyTone(f.hourlyRevenue) },
        { label: 'Daily revenue', value: `+${money(f.dailyRevenue, 3)} BTC/day`, tone: moneyTone(f.dailyRevenue) },
        { label: 'Daily output', value: `${f.dailyOutputPp.toFixed(1)} PP/day` }
      ]
    },
    profit: {
      title: 'Net Daily Profit Breakdown',
      subtitle: `${worker?.name || worker?.username || 'Worker'} · ${money(f.dailyProfit, 3)} BTC/day`,
      rows: [
        { label: 'Daily revenue', value: `+${money(f.dailyRevenue, 3)} BTC`, tone: moneyTone(f.dailyRevenue) },
        { label: 'Daily wage', value: `-${money(f.dailyWage, 3)} BTC`, tone: moneyTone(-f.dailyWage) },
        { label: 'Net daily profit', value: `${f.dailyProfit >= 0 ? '+' : ''}${money(f.dailyProfit, 3)} BTC`, tone: moneyTone(f.dailyProfit) },
        { label: 'Profit margin', value: `${f.margin.toFixed(1)}%`, tone: moneyTone(f.margin) },
        { label: 'Monthly profit', value: `${f.dailyProfit >= 0 ? '+' : ''}${money(f.dailyProfit * 30, 2)} BTC` }
      ]
    }
  }[metric];

  if (!config) return null;

  return (
    <PopupShell title={config.title} subtitle={config.subtitle} onClose={onClose} maxWidth="max-w-md">
      <div>
        {config.rows.map((row) => (
          <BreakdownRow key={row.label} label={row.label} value={row.value} tone={row.tone} hint={row.hint} />
        ))}
      </div>
    </PopupShell>
  );
}

/* ------------------------------------------------------------------ */
/* Trait breakdown popup                                               */
/* ------------------------------------------------------------------ */

function TraitBreakdownPopup({ trait, worker, company, onClose }) {
  const info = getTraitInfo(trait?.code || trait);
  const f = getWorkerFigures(worker, company);

  return (
    <PopupShell
      title={`${info.icon || '★'} ${info.name}`}
      subtitle={`${info.categoryLabel || 'Trait'}${info.isNegative ? ' · negative' : ''}`}
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <div className="space-y-3">
        <p className="text-xs text-slate-600 font-sans leading-relaxed">
          {info.description || 'No description for this trait.'}
        </p>
        <div>
          <BreakdownRow label="Worker" value={worker?.name || worker?.username || 'Worker'} />
          <BreakdownRow label="Trait group" value={info.categoryLabel || 'General'} />
          <BreakdownRow
            label="Trait output bonus"
            value={`${f.breakdown.traitBonus > 0 ? '+' : ''}${Number(f.breakdown.traitBonus || 0).toFixed(1)}% total`}
            tone={f.breakdown.traitBonus >= 0 ? 'text-emerald-600' : 'text-rose-500'}
            hint="sum of all this worker's traits"
          />
          <BreakdownRow
            label="Hourly output with traits"
            value={`${f.hourlyOutputPp.toFixed(2)} PP/h`}
          />
        </div>
      </div>
    </PopupShell>
  );
}

/* ------------------------------------------------------------------ */
/* Worker detail popup                                                 */
/* ------------------------------------------------------------------ */

export function WorkerDetailPopup({ worker, company, onClose }) {
  const [sub, setSub] = useState(null);
  const f = getWorkerFigures(worker, company);
  const itemCode = worker?.companyItemCode || company?.itemCode;
  const traits = Array.isArray(worker?.traits) ? worker.traits : [];
  const countryCode = worker?.countryCode || company?.countryCode;
  const flag = countryCode ? getCountryFlag(countryCode) : null;

  const metrics = [
    {
      key: 'output',
      label: 'Hourly Output',
      value: `${f.hourlyOutputPp.toFixed(2)} PP/h`,
      sub: `${f.dailyOutputPp.toFixed(1)} PP/day`,
      tone: 'text-slate-900',
      icon: <Gauge className="w-3.5 h-3.5 text-sky-500" />
    },
    {
      key: 'wage',
      label: 'Hourly Wage',
      value: `-${money(f.hourlyWage, 3)} BTC`,
      sub: `-${money(f.dailyWage, 2)} /day`,
      tone: moneyTone(-f.hourlyWage),
      icon: <Banknote className="w-3.5 h-3.5 text-rose-500" />
    },
    {
      key: 'revenue',
      label: 'Hourly Revenue',
      value: `+${money(f.hourlyRevenue, 3)} BTC`,
      sub: `+${money(f.dailyRevenue, 2)} /day`,
      tone: moneyTone(f.hourlyRevenue),
      icon: <Coins className="w-3.5 h-3.5 text-emerald-500" />
    },
    {
      key: 'profit',
      label: 'Net Daily Profit',
      value: `${f.dailyProfit >= 0 ? '+' : ''}${money(f.dailyProfit, 2)} BTC`,
      sub: `${f.margin.toFixed(0)}% margin`,
      tone: moneyTone(f.dailyProfit),
      icon: <Sparkles className="w-3.5 h-3.5 text-amber-500" />
    }
  ];

  return (
    <>
      <PopupShell title="Worker Details" subtitle="Tap any metric or trait for the full breakdown" onClose={onClose}>
        <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
          <ProfileAvatar avatarUrl={worker?.avatarUrl} gender={worker?.gender} size={56} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h4 className="text-sm font-extrabold text-slate-900 font-sans truncate">
                {worker?.name || worker?.username || 'Worker'}
              </h4>
              {flag ? <span className="text-xs">{flag}</span> : null}
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-500 font-mono mt-0.5 flex-wrap">
              {worker?.age != null ? <span>Age {worker.age}</span> : <span>Age unknown</span>}
              <span>•</span>
              <span>{traits.length} trait{traits.length === 1 ? '' : 's'}</span>
              {worker?.happiness != null ? (
                <>
                  <span>•</span>
                  <span className="flex items-center gap-0.5"><Smile className="w-3 h-3" />{Number(worker.happiness).toFixed(0)}%</span>
                </>
              ) : null}
            </div>
          </div>
          <div className="text-right shrink-0">
            <span className="text-[9px] uppercase tracking-wide text-slate-400 font-bold block">Profit / day</span>
            <span className={`text-sm font-black font-mono ${moneyTone(f.dailyProfit)}`}>
              {f.dailyProfit >= 0 ? '+' : ''}{money(f.dailyProfit, 2)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-4">
          {metrics.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setSub(m.key)}
              className="group text-left p-2.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-white hover:border-slate-300 hover:shadow-sm transition"
            >
              <span className="flex items-center justify-between gap-1">
                <span className="flex items-center gap-1 text-[10px] text-slate-500 font-sans">{m.icon}{m.label}</span>
                <ChevronRight className="w-3 h-3 text-slate-300 group-hover:text-slate-500 transition" />
              </span>
              <span className={`block text-xs font-black font-mono mt-1 ${m.tone}`}>{m.value}</span>
              <span className="block text-[9.5px] text-slate-400 font-mono">{m.sub}</span>
            </button>
          ))}
        </div>

        <div className="pt-4">
          <div className="flex items-center justify-between pb-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Traits</span>
            <span className="text-[10px] font-mono text-slate-400">tap for details</span>
          </div>
          {traits.length === 0 ? (
            <p className="text-[11px] text-slate-400 italic font-sans">No traits on this worker.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {traits.map((t, idx) => {
                const info = getTraitInfo(t?.code || t);
                return (
                  <button
                    key={`${info.code}-${idx}`}
                    type="button"
                    onClick={() => setSub({ trait: t })}
                    className={`px-2 py-1 rounded-lg border text-[10.5px] font-bold transition hover:brightness-95 ${info.badgeClass || 'bg-slate-100 text-slate-800 border-slate-300'}`}
                  >
                    <span className="mr-1">{info.icon || '★'}</span>
                    {info.name}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[9px] uppercase tracking-wide text-slate-400 font-bold block">Output good</span>
            <span className="flex items-center gap-1.5 mt-1">
              <ItemIcon itemCode={itemCode} size={14} />
              <span className="text-[11px] font-bold text-slate-800 truncate">{company?.recipe?.name || itemCode}</span>
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-[9px] uppercase tracking-wide text-slate-400 font-bold block">Value per PP</span>
            <span className="text-[11px] font-mono font-bold text-slate-800 block mt-1">{f.ratePerPp.toFixed(4)} BTC</span>
          </div>
        </div>
      </PopupShell>

      {typeof sub === 'string' ? (
        <MetricBreakdownPopup
          metric={sub}
          worker={worker}
          company={company}
          itemCode={itemCode}
          onClose={() => setSub(null)}
        />
      ) : null}

      {sub && typeof sub === 'object' && sub.trait ? (
        <TraitBreakdownPopup
          trait={sub.trait}
          worker={worker}
          company={company}
          onClose={() => setSub(null)}
        />
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Manager detail popup                                                */
/* ------------------------------------------------------------------ */

function ManagerDetailPopup({ manager, managerPay, company, onClose, onOpenPlayer }) {
  const hourlyWage = Number(manager?.hourlyWage ?? 0) || 0;
  const dailyWage = Number(manager?.dailyWage ?? managerPay ?? hourlyWage * 24) || 0;
  const boost = Number(manager?.productionBonusPercent ?? (manager?.managementLevel ? manager.managementLevel * 2 : (company?.managerBonusPct || 0))) || 0;
  const enginePph = Number(company?.engineTier?.ppPerHour || 0) || 0;
  const extraPph = enginePph * (boost / 100);
  const countryCode = manager?.countryCode || company?.countryCode;
  const flag = countryCode ? getCountryFlag(countryCode) : null;

  return (
    <PopupShell title="Facility Manager" subtitle="Tap a row for the full breakdown" onClose={onClose} maxWidth="max-w-md">
      <div className="flex items-center gap-3 pb-4 border-b border-slate-100">
        <ProfileAvatar avatarUrl={manager?.avatarUrl} gender={manager?.gender || 'male'} size={56} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h4 className="text-sm font-extrabold text-slate-900 font-sans truncate">
              {manager?.userId ? (
                <button
                  type="button"
                  onClick={() => openUserProfile({
                    userId: manager.userId,
                    user: {
                      ...manager,
                      username: manager.username || manager.name,
                      avatarUrl: manager.avatarUrl
                    },
                    managementLevel: manager.managementLevel
                  })}
                  title="View player profile"
                  className="hover:text-amber-700 hover:underline underline-offset-2"
                >
                  {manager?.username || manager?.name || 'Facility Manager'}
                </button>
              ) : (
                manager?.username || manager?.name || 'Facility Manager'
              )}
            </h4>
            {flag ? <span className="text-xs">{flag}</span> : null}
          </div>
          <p className="text-[11px] text-slate-500 font-mono mt-0.5">
            Management Lv.{manager?.managementLevel || 1}{manager?.level ? ` · Player Lv.${manager.level}` : ''}
          </p>
        </div>
        <div className="text-right shrink-0">
          <span className="text-[9px] uppercase tracking-wide text-slate-400 font-bold block">Cost / day</span>
          <span className={`text-sm font-black font-mono ${moneyTone(-dailyWage)}`}>-{money(dailyWage, 2)}</span>
        </div>
      </div>

      <div className="pt-3">
        <BreakdownRow icon={<ShieldCheck className="w-3.5 h-3.5 text-amber-500" />} label="Production boost" value={`+${boost.toFixed(1)}%`} tone="text-emerald-600" hint="added to the engine speed" />
        <BreakdownRow icon={<Cog className="w-3.5 h-3.5 text-slate-500" />} label="Engine base speed" value={`${enginePph.toFixed(2)} PP/h`} />
        <BreakdownRow icon={<Gauge className="w-3.5 h-3.5 text-sky-500" />} label="Boost adds" value={`+${extraPph.toFixed(2)} PP/h`} tone="text-amber-700" hint={`+${(extraPph * 24).toFixed(1)} PP/day`} />
        <BreakdownRow icon={<Clock className="w-3.5 h-3.5 text-slate-500" />} label="Hourly wage" value={`-${money(hourlyWage, 4)} BTC/h`} tone={moneyTone(-hourlyWage)} />
        <BreakdownRow icon={<Banknote className="w-3.5 h-3.5 text-rose-500" />} label="Daily wage" value={`-${money(dailyWage, 3)} BTC/day`} tone={moneyTone(-dailyWage)} />
      </div>
    </PopupShell>
  );
}

/* ------------------------------------------------------------------ */
/* Compact workforce cards                                             */
/* ------------------------------------------------------------------ */



/**
 * Main workforce roster: compact face cards for line workers and the manager.
 * A click opens the detailed popup.
 */
export default function CompanyWorkforce({ workers = [], manager = null, managerPay = 0, company, onOpenPlayer }) {
  const [openWorker, setOpenWorker] = useState(null);
  const [managerOpen, setManagerOpen] = useState(false);

  useEffect(() => {
    setOpenWorker(null);
    setManagerOpen(false);
  }, [company?.id]);

  const shown = (workers || []).slice(0, 3);
  const managerBoost = Number(
    manager?.productionBonusPercent
      ?? (manager?.managementLevel ? manager.managementLevel * 2 : (company?.managerBonusPct || 0))
  ) || 0;

  return (
    <div>
      {shown.length === 0 && !manager ? (
        <p className="py-6 text-center text-[11px] sm:text-[12px] text-slate-400 font-sans">
          No workforce in the facility
        </p>
      ) : (
        <div className="flex flex-col sm:flex-row items-center justify-center gap-6 sm:gap-8">
          {/* Manager · small square portrait, name and management share below */}
          {manager ? (
            <button
              type="button"
              onClick={() => setManagerOpen(true)}
              className="group flex flex-col items-center text-center shrink-0"
              title="Open facility manager details"
            >
              <ProfileAvatar avatarUrl={manager?.avatarUrl} gender={manager.gender || 'male'} size={64} />
              <span
                onClick={(e) => {
                  if (!manager?.userId) return;
                  e.stopPropagation();
                  openUserProfile({
                    userId: manager.userId,
                    user: {
                      ...manager,
                      username: manager.username || manager.name,
                      avatarUrl: manager.avatarUrl
                    },
                    managementLevel: manager.managementLevel
                  });
                }}
                className={`mt-2 max-w-[120px] text-[10px] sm:text-[11px] font-bold text-slate-800 font-sans truncate ${manager?.userId ? 'cursor-pointer hover:text-amber-700 hover:underline underline-offset-2' : ''}`}
              >
                {manager.username || manager.name || 'Facility Manager'}
              </span>
              <span className="mt-0.5 text-[10px] font-mono font-bold text-amber-700">
                {managerBoost > 0 ? '+' : ''}{managerBoost.toFixed(1)}% mgmt
              </span>
            </button>
          ) : null}

          {/* Straight split between the manager and the workers */}
          {manager && shown.length > 0 ? (
            <span
              aria-hidden="true"
              className="shrink-0 w-14 h-px sm:w-px sm:h-16 bg-slate-200"
            />
          ) : null}

          {/* Workers · always centred, three in one row */}
          {shown.length > 0 ? (
            <div className="flex items-start justify-center gap-2 sm:gap-3 w-full sm:w-auto">
            {shown.map((w, idx) => {
              const f = getWorkerFigures(w, company);
              const code = w.countryCode || null;
              const flag = w.flagEmoji || (code ? getCountryFlag(code) : '🌐');
              const country = w.countryName || (code ? getCountryName(code) : null) || 'Unknown';
              const bonus = Number(f.breakdown.totalBonus || 0);

              return (
                <button
                  key={w.userId || w.id || idx}
                  type="button"
                  onClick={() => setOpenWorker(w)}
                  className="group flex flex-col text-left h-full w-[31%] sm:w-[150px] max-w-[150px] shrink-0 rounded-xl bg-white shadow-sm hover:shadow-md transition px-2 sm:px-3 pt-2.5 pb-3"
                  title={`Open details for ${w.name || w.username || 'worker'}`}
                >
                  <div className="flex items-center pb-2 border-b border-slate-200/90 min-w-0">
                    <span className="text-[9px] sm:text-[11px] font-black uppercase tracking-[0.05em] text-slate-800 truncate font-sans">
                      {w.name || w.username || 'Worker'}
                    </span>
                  </div>

                  <div className="flex justify-center pt-4">
                    <ProfileAvatar avatarUrl={w?.avatarUrl} gender={w.gender} size={46} />
                  </div>

                  <div className="mt-3 flex items-center justify-center gap-1 text-[8.5px] sm:text-[10px] text-slate-500 font-sans min-w-0">
                    <span className="shrink-0">{flag}</span>
                    <span className="truncate">{country}</span>
                  </div>

                  <div className="mt-[3px] h-[14px] text-center text-[8px] sm:text-[10px] font-mono leading-[14px] truncate">
                    {bonus !== 0 ? (
                      <span className={moneyTone(bonus)}>{bonus > 0 ? '+' : ''}{bonus.toFixed(1)}% production</span>
                    ) : null}
                  </div>

                  <div className="relative mt-2">
                    <div className="h-px bg-slate-200" />
                    <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rotate-45 bg-slate-300 ring-2 ring-white" />
                  </div>

                  <div className="mt-3 flex items-center justify-center gap-1 sm:gap-1.5">
                    <GoldCoin size={13} />
                    <span className={`text-[10px] sm:text-[12px] font-black font-mono ${moneyTone(f.dailyProfit)}`}>
                      {f.dailyProfit > 0 ? '+' : ''}{money(f.dailyProfit, 2)}
                      <span className="text-[8px] sm:text-[9px] font-bold text-slate-400 ml-0.5">/day</span>
                    </span>
                  </div>
                </button>
              );
            })}
            </div>
          ) : null}
        </div>
      )}

      {openWorker ? (
        <WorkerDetailPopup
          worker={openWorker}
          company={company}
          onClose={() => setOpenWorker(null)}
        />
      ) : null}

      {managerOpen && manager ? (
        <ManagerDetailPopup
          manager={manager}
          managerPay={managerPay}
          company={company}
          onClose={() => setManagerOpen(false)}
          onOpenPlayer={onOpenPlayer}
        />
      ) : null}
    </div>
  );
}
