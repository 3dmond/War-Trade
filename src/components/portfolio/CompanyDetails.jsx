import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Hourglass,
  Cog,
  Gauge,
  Banknote,
  HandCoins,
  Coins,
  User,
  Boxes,
  ShieldCheck,
  MapPin,
  Building2,
  Database
} from 'lucide-react';
import ItemIcon from '../common/ItemIcon';
import CompanyWorkforce from './CompanyWorkforce';
import { isCompanyDisabled } from '../../data/marketMath';
import { STORAGE_UPGRADE_TIERS } from '../../data/gameData';

const MONEY = 'text-emerald-600';
const COST = 'text-rose-500';
const ZERO = 'text-blue-500';

// One rule for every money value: green above zero, red below zero, blue at zero.
const moneyTone = (value) => (Number(value) > 0 ? MONEY : Number(value) < 0 ? COST : ZERO);

function clampi(value, min, max) {
  return Math.min(max, Math.max(min, Number(value) || 0));
}

function Section({ index, label, aside, children }) {
  const hasHead = Boolean(index || label || aside);
  return (
    <section className="border-t border-slate-100 py-5 sm:py-8">
      {hasHead ? (
        <div className="flex items-baseline justify-between gap-4">
          <div className="flex items-baseline gap-3 sm:gap-4 min-w-0">
            <span className="text-[10px] font-mono text-[color:var(--company-accent)] shrink-0 font-bold">{index}</span>
            {label ? (
              <h2 className="text-[10px] sm:text-[11px] uppercase tracking-[0.2em] font-black text-slate-400 truncate">
                {label}
              </h2>
            ) : null}
          </div>
          {aside ? <div className="shrink-0">{aside}</div> : null}
        </div>
      ) : null}
      <div className={hasHead ? 'mt-7 sm:mt-10' : ''}>{children}</div>
    </section>
  );
}

function Label({ children }) {
  return (
    <p className="text-[9px] sm:text-[10px] uppercase tracking-[0.16em] text-slate-700 font-bold leading-snug">
      {children}
    </p>
  );
}

/* Centered stat: icon on top, label, then the number. Fixed slots keep every row aligned. */
function Stat({ icon, label, value, sub, tone = 'text-slate-900', size = 'text-2xl sm:text-3xl' }) {
  return (
    <div className="flex flex-col items-center text-center min-w-0 h-full">
      <div className="h-8 flex items-center justify-center text-slate-700">{icon || null}</div>
      <div className="mt-2 h-[26px] sm:h-[28px] flex items-start justify-center w-full">
        <Label>{label}</Label>
      </div>
      <div className={`mt-2 h-[26px] sm:h-[30px] flex items-center justify-center font-black tracking-tight font-sans leading-none tabular-nums ${size} ${tone}`}>{value}</div>
      <div className="mt-1 h-[15px] flex items-start justify-center text-[10px] sm:text-[11px] text-slate-400 font-mono leading-snug w-full">
        {sub || null}
      </div>
    </div>
  );
}

function Btc({ children }) {
  return (
    <>
      {children}
      <span className="text-[10px] font-bold ml-1">BTC</span>
    </>
  );
}

function ConcreteBlocks({ count = 0 }) {
  const total = Math.max(0, Math.round(Number(count) || 0));
  const shown = Math.min(total, 6);
  return (
    <div className="flex flex-wrap items-center justify-center gap-1 mt-2">
      {Array.from({ length: shown }).map((_, i) => (
        <ItemIcon key={i} itemCode="concrete" size={13} />
      ))}
      {total > shown ? (
        <span className="text-[9px] font-mono font-bold text-slate-400 ml-0.5">+{total - shown}</span>
      ) : null}
    </div>
  );
}

/* Big centered stat used by the storage section. Fixed slots keep both blocks aligned. */
function BigStat({ icon, label, value, sub }) {
  return (
    <div className="flex flex-col items-center text-center h-full">
      <div className="h-8 flex items-center justify-center">{icon}</div>
      <div className="mt-2 h-[26px] sm:h-[28px] flex items-start justify-center w-full">
        <Label>{label}</Label>
      </div>
      <div className="mt-2 h-[36px] sm:h-[44px] flex items-center justify-center text-3xl sm:text-4xl font-black tracking-tight leading-none tabular-nums">
        {value}
      </div>
      <div className="mt-1 h-[15px] flex items-start justify-center text-[10px] font-mono text-slate-400">
        {sub}
      </div>
    </div>
  );
}

export default function CompanyDetails({ company, theme, onBack, onOpenPlayer }) {
  const baseSpeed = Number(company?.totalCombinedPph || 0);
  const baseRemaining = Number(company?.remainingPpToFull ?? Math.max(0, (company?.storageCapacity || 0) - (company?.currentStoredPp || 0)));
  const baseFull = company?.isStorageFull || (company?.currentFillPct || 0) >= 100;

  // Live countdown: keep a base point from the last data refresh and tick locally every second.
  const baseRef = useRef({ remaining: baseRemaining, speed: baseSpeed, at: Date.now() });
  const [, setTick] = useState(0);

  useEffect(() => {
    baseRef.current = { remaining: baseRemaining, speed: baseSpeed, at: Date.now() };
  }, [baseRemaining, baseSpeed]);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const liveBase = baseRef.current;
  const secondsLeft = baseFull || liveBase.speed <= 0
    ? 0
    : Math.max(0, (liveBase.remaining / liveBase.speed) * 3600 - (Date.now() - liveBase.at) / 1000);

  if (!company) return null;

  const storageMaxLevel = STORAGE_UPGRADE_TIERS[STORAGE_UPGRADE_TIERS.length - 1]?.level || company.storageLevel || 1;
  const isFull = company.isStorageFull || (company.currentFillPct || 0) >= 100;
  const fillPct = clampi(company.currentFillPct, 0, 100);
  const itemCode = company.itemCode;
  const disabled = isCompanyDisabled(company);

  const speedPph = Number(company.totalCombinedPph || 0);
  const timedSeconds = isFull || speedPph <= 0
    ? 0
    : (secondsLeft > 0 ? secondsLeft : Math.max(0, Number(company.totalMinutesUntilFull || 0) * 60));
  const leftDays = Math.floor(timedSeconds / 86400);
  const leftHours = Math.floor((timedSeconds % 86400) / 3600);
  const leftMinutes = Math.floor((timedSeconds % 3600) / 60);
  const leftSeconds = Math.floor(timedSeconds % 60);
  const pad = (v) => String(v).padStart(2, '0');

  const timeLeftText = isFull
    ? 'Full'
    : speedPph <= 0
      ? 'Paused'
      : leftDays > 0
        ? `${leftDays}d ${leftHours}h ${pad(leftMinutes)}m ${pad(leftSeconds)}s`
        : `${leftHours}h ${pad(leftMinutes)}m ${pad(leftSeconds)}s`;
  const remainingPp = Number(company.remainingPpToFull ?? Math.max(0, (company.storageCapacity || 0) - (company.currentStoredPp || 0)));
  const enginePph = Number(company.effectiveEnginePph || 0);

  const margin = Number(company.baseNetMarginPct || 0);

  const grossRevenue = Number(company.grossRevenue || 0);
  const laborExpense = Number(company.dailyLaborExpense || 0);
  const netProfit = Number(company.baseNetProfit || 0);
  const costShare = grossRevenue > 0 ? clampi((laborExpense / grossRevenue) * 100, 0, 100) : 0;

  const modifiers = [
    Number(company.depositBonusPct || 0) > 0 ? `Deposit +${Number(company.depositBonusPct).toFixed(1)}%` : null,
    Number(company.countryBonusPct || 0) > 0 ? `Core region +${Number(company.countryBonusPct).toFixed(1)}%` : null,
    Number(company.ethicBonusPct || 0) > 0 ? `Ethic +${Number(company.ethicBonusPct).toFixed(1)}%` : null
  ].filter(Boolean);

  const accentColor = theme?.accentColor || '#475569';

  return (
    <div
      className={`max-w-[1120px] mx-auto px-3 sm:px-5 pb-6 sm:pb-8 animate-in fade-in duration-200 font-sans ${theme?.pageWash || ''}`}
      style={{ '--company-accent': accentColor }}
    >
      {/* Product theme accent line: the same green / blue / purple / grey as the product. */}
      <div
        className="h-1 w-full rounded-full mb-3"
        style={{ background: `linear-gradient(90deg, ${accentColor}, transparent)` }}
      />

      {/* Back */}
      <button
        type="button"
        onClick={onBack}
        className={`group inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] font-bold transition py-1.5 px-3 rounded-lg ${theme?.backButton || 'text-slate-400 hover:text-slate-900'}`}
      >
        <ArrowLeft className="w-3.5 h-3.5 group-hover:-translate-x-0.5 transition-transform" />
        All facilities
      </button>

      {/* HERO */}
      <header className={`mt-2 pt-4 sm:pt-6 pb-4 sm:pb-6 border-l-4 pl-4 sm:pl-6 ${theme?.heroBorder || 'border-slate-300'}`}>
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-8 lg:gap-12">
          <div className="min-w-0">
            {disabled ? (
              <p className="text-[9px] uppercase tracking-[0.24em] text-rose-400 font-bold mb-2">Closed</p>
            ) : null}
            <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-slate-900 leading-[1.03] break-words">
              {company.name}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] sm:text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-3 h-3 text-rose-400" />
                {company.regionName}{company.countryCode ? ` · ${company.countryCode}` : ''}
                {company.mainCity ? ` · ${company.mainCity}` : ''}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ItemIcon itemCode={itemCode} size={12} />
                <span className={`px-2 py-0.5 rounded uppercase tracking-[0.14em] text-[10px] font-bold ${theme?.pillTag || 'text-slate-700'}`}>
                  {company.recipe?.name || itemCode}
                </span>
                {theme?.label ? (
                  <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide ${theme?.badgeBg || 'bg-slate-100 text-slate-700'}`}>
                    {theme.label}
                  </span>
                ) : null}
              </span>
              {Number(company.totalBonusPct || 0) > 0 ? (
                <span className="font-mono text-slate-400">+{Number(company.totalBonusPct || 0).toFixed(1)}%</span>
              ) : null}
            </div>
          </div>

          <div className="lg:text-right shrink-0">
            <Label>Total asset valuation</Label>
            <p className={`mt-2 text-4xl sm:text-6xl font-black tracking-tight leading-none ${moneyTone(company.totalCalculatedWorth)}`}>
              {Number(company.totalCalculatedWorth || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}
              <span className="text-sm sm:text-base font-bold ml-1.5">BTC</span>
            </p>
          </div>
        </div>
      </header>

      {/* 01 · ASSETS */}
      <Section
        index="01"
        aside={
          <span className="text-[10px] font-mono text-slate-400">
            Engine Lv.{company.engineLevel} · Storage Lv.{company.storageLevel}/{storageMaxLevel}
          </span>
        }
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 sm:gap-x-10 gap-y-6">
          <div className="flex flex-col h-full">
            <Stat
              icon={<Building2 className="w-6 h-6" />}
              label="Building structure"
              value={<Btc>{Number(company.concreteInvestedVal || 0).toFixed(0)}</Btc>}
              sub={`${company.concreteInvested || 0} concrete`}
              tone={moneyTone(company.concreteInvestedVal)}
            />
            <ConcreteBlocks count={company.concreteInvested} />
          </div>

          <Stat
            icon={<Cog className="w-6 h-6" />}
            label={`Engine ×${company.engineLevel}`}
            value={<Btc>{Number(company.steelInEngine || 0).toFixed(0)}</Btc>}
            sub={`${company.engineTier?.steel || 0} steel · ${Number(company.engineTier?.ppPerHour || 0).toFixed(1)} PP/h`}
            tone={moneyTone(company.steelInEngine)}
          />

          <Stat
            icon={<Database className="w-6 h-6" />}
            label={`Storage ${company.storageLevel}/${storageMaxLevel}`}
            value={<Btc>{Number(company.steelInStorage || 0).toFixed(0)}</Btc>}
            sub={`${company.storageTier?.steel || 0} steel · ${company.storageCapacity} PP`}
            tone={moneyTone(company.steelInStorage)}
          />

          <Stat
            icon={<ItemIcon itemCode={itemCode} size={26} />}
            label="Ready yield"
            value={Number(company.uncollectedUnits || 0).toFixed(1)}
            sub={
              <span className={`${moneyTone(company.uncollectedValueCoins)} font-semibold`}>
                Worth {Number(company.uncollectedValueCoins || 0).toFixed(0)} BTC
              </span>
            }
          />
        </div>

        {modifiers.length > 0 ? (
          <p className="mt-8 text-[10px] font-mono text-slate-400 text-center">
            {modifiers.join(' · ')}
          </p>
        ) : null}

        {/* Daily flow */}
        <div className="mt-6 sm:mt-8 grid grid-cols-2 lg:grid-cols-4 gap-x-6 sm:gap-x-10 gap-y-6">
          <Stat
            icon={<ItemIcon itemCode={itemCode} size={24} />}
            label="Output yield"
            value={Number(company.baseUnits || 0).toFixed(1)}
            sub="units a day"
            size="text-xl sm:text-2xl"
          />
          <Stat
            icon={<Banknote className="w-6 h-6" />}
            label="Gross revenue"
            value={<span className="text-amber-600"><Btc>+{grossRevenue.toFixed(2)}</Btc></span>}
            size="text-xl sm:text-2xl"
          />
          <Stat
            icon={<HandCoins className="w-6 h-6" />}
            label="Salaries paid"
            value={<Btc>-{laborExpense.toFixed(2)}</Btc>}
            tone={moneyTone(-laborExpense)}
            size="text-xl sm:text-2xl"
          />
          <div className="flex flex-col h-full">
            <Stat
              icon={<Coins className="w-6 h-6" />}
              label="Net profit"
              value={<Btc>{netProfit >= 0 ? '+' : ''}{netProfit.toFixed(2)}</Btc>}
              tone={moneyTone(netProfit)}
              size="text-xl sm:text-2xl"
            />
            <p className={`mt-1 text-[10px] font-mono text-center ${moneyTone(margin)}`}>
              {margin.toFixed(1)}% margin
            </p>
            {Number(company.totalCostAvoided || 0) > 0 ? (
              <p className={`mt-1 text-[10px] font-mono text-center ${moneyTone(company.adjustedNetProfit)}`}>
                +{Number(company.adjustedNetProfit || 0).toFixed(2)} with insourcing
              </p>
            ) : null}
          </div>
        </div>
      </Section>

      {/* 02 · STORAGE: no title, the countdown speaks first */}
      <Section>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-10 sm:gap-12">
          <BigStat
            icon={<Hourglass className={`w-6 h-6 ${isFull ? 'text-rose-500' : 'text-amber-500'}`} />}
            label="Time until storage is full"
            value={<span className={isFull ? 'text-rose-600' : 'text-slate-900'}>{timeLeftText}</span>}
            sub={`${remainingPp.toFixed(1)} PP of space left`}
          />

          <BigStat
            icon={<Gauge className="w-6 h-6 text-sky-500" />}
            label="Production speed"
            value={
              <span className="text-slate-900">
                {speedPph.toFixed(2)}
                <span className="text-xs sm:text-sm font-bold text-slate-400 ml-1.5">PP/h</span>
              </span>
            }
            sub={`${(speedPph * 24).toFixed(1)} PP a day`}
          />
        </div>

        <div className="mt-8 sm:mt-10">
          <div className="h-[5px] w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${isFull ? 'bg-rose-500' : 'bg-gradient-to-r from-sky-500 to-emerald-500'}`}
              style={{ width: `${fillPct}%` }}
            />
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400">
            <span>{fillPct.toFixed(0)}% filled</span>
            <span className="inline-flex items-center gap-1.5 text-slate-500">
              <ItemIcon itemCode={itemCode} size={11} />
              {Number(company.currentStoredPp || 0).toFixed(0)} / {company.storageCapacity} PP · ready yield {Number(company.uncollectedUnits || 0).toFixed(1)} units
            </span>
          </div>
        </div>
      </Section>

      {/* 03 · ENGINE */}
      <Section
        index="02"
        label="Engine"
        aside={
          <span className="text-[10px] font-mono font-bold text-slate-700">+{enginePph.toFixed(2)} PP/h</span>
        }
      >
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-20">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-[11px] text-slate-600">
                <Cog className="w-3.5 h-3.5 text-slate-500" />
                Automated engine Lv.{company.engineLevel || 0}
              </span>
              <span className="text-[10px] font-mono text-slate-400">{Number(company.engineTier?.ppPerHour || 0).toFixed(2)} base</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-[11px] text-slate-600">
                <Boxes className="w-3.5 h-3.5 text-slate-500" />
                Base hardware
              </span>
              <span className="text-[10px] font-mono font-bold text-slate-700">{Number(company.engineTier?.ppPerHour || 0).toFixed(2)} PP/h</span>
            </div>
            {Number(company.ownerMgmtBonusPct || 0) > 0 ? (
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[11px] text-slate-600">
                  <User className="w-3.5 h-3.5 text-slate-500" />
                  Owner management
                </span>
                <span className="text-[10px] font-mono font-bold text-emerald-600">+{Number(company.ownerMgmtBonusPct).toFixed(1)}%</span>
              </div>
            ) : null}
            {Number(company.managerBonusPct || 0) > 0 ? (
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[11px] text-slate-600">
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
                  Facility manager
                </span>
                <span className="text-[10px] font-mono font-bold text-emerald-600">+{Number(company.managerBonusPct).toFixed(1)}%</span>
              </div>
            ) : null}
            {Number(company.regionalBonusPct || 0) > 0 ? (
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-[11px] text-slate-600">
                  <MapPin className="w-3.5 h-3.5 text-slate-500" />
                  Regional modifier
                </span>
                <span className="text-[10px] font-mono font-bold text-emerald-600">+{Number(company.regionalBonusPct).toFixed(1)}%</span>
              </div>
            ) : null}
          </div>

          <div>
            <div>
              <Label>Engine total</Label>
              <p className="mt-2 text-3xl sm:text-4xl font-black tracking-tight font-mono leading-none text-slate-900">
                +{enginePph.toFixed(2)}
                <span className="text-[11px] font-bold text-slate-400 ml-1.5">PP/h</span>
              </p>
              <p className="mt-2 text-[10px] font-mono text-slate-400">{(enginePph * 24).toFixed(1)} PP a day</p>
            </div>
          </div>
        </div>
      </Section>

      {/* 04 · WORKFORCE */}
      <Section index="03" label="Workforce">
        <CompanyWorkforce
          workers={company.enrichedWorkers || []}
          manager={company.manager}
          managerPay={company.managerPay}
          company={company}
          onOpenPlayer={onOpenPlayer}
        />
      </Section>

      {/* 05 · UNIT ECONOMICS */}
      <Section
        index="04"
        aside={
          <span className={`text-[10px] font-mono font-bold ${moneyTone(margin)}`}>
            {margin.toFixed(1)}% margin
          </span>
        }
      >
        <div className="grid grid-cols-3 gap-x-4 sm:gap-x-10 gap-y-10">
          <Stat
            icon={<Banknote className="w-6 h-6" />}
            label="Gross revenue"
            value={<span className="text-amber-600"><Btc>+{grossRevenue.toFixed(2)}</Btc></span>}
            sub="a day"
            size="text-lg sm:text-2xl"
          />
          <Stat
            icon={<HandCoins className="w-6 h-6" />}
            label="Salaries paid"
            value={<Btc>-{laborExpense.toFixed(2)}</Btc>}
            sub="a day"
            tone={moneyTone(-laborExpense)}
            size="text-lg sm:text-2xl"
          />
          <Stat
            icon={<Coins className="w-6 h-6" />}
            label="Net profit"
            value={<Btc>{netProfit >= 0 ? '+' : ''}{netProfit.toFixed(2)}</Btc>}
            sub="a day"
            tone={moneyTone(netProfit)}
            size="text-lg sm:text-2xl"
          />
        </div>

        {/* Revenue line: green profit, red salaries. The page ends here. */}
        <div className="mt-10 sm:mt-12">
          <div className="h-2 w-full rounded-full overflow-hidden flex bg-slate-100">
            <div className="h-full bg-emerald-500" style={{ width: `${100 - costShare}%` }} />
            <div className="h-full bg-rose-400" style={{ width: `${costShare}%` }} />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-[10px] font-mono text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Profit {(100 - costShare).toFixed(0)}%
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
              Salaries {costShare.toFixed(0)}%
            </span>
          </div>
        </div>
      </Section>
    </div>
  );
}
