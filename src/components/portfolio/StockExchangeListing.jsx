import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  ChevronRight, 
  CheckCircle2,
  Users,
  User,
  Clock,
  ArrowRight,
  TrendingUp,
  AlertTriangle,
  ExternalLink,
  Layers,
  Sliders,
  Table,
  Building2,
  Cpu,
  Coins,
  MapPin,
  RefreshCw,
  Loader2
} from 'lucide-react';
import ItemIcon from '../common/ItemIcon';
import MetricBreakdownModal from './MetricBreakdownModal';
import { api } from '../../services/wareraApi';
import { RECIPES } from '../../data/gameData';
import { getCountryFlag, getCountryName } from '../../data/wareraCountries';
import { getCompanyTheme } from '../../data/companyThemes';
import UserProfileCard from '../common/UserProfileCard';
import { openUserProfile } from '../../services/userProfileStore';
import { isCompanyDisabled } from '../../data/marketMath';

const PIPELINE_META = {
  iron: { name: 'Metallurgy Pipeline', rawName: 'Iron', endName: 'Steel', endCode: 'steel' },
  limestone: { name: 'Construction Pipeline', rawName: 'Limestone', endName: 'Concrete', endCode: 'concrete' },
  grain: { name: 'Farming & Food Pipeline', rawName: 'Grain', endName: 'Bread', endCode: 'bread' },
  livestock: { name: 'Livestock & Meat Pipeline', rawName: 'Livestock', endName: 'Steak', endCode: 'steak' },
  fish: { name: 'Fisheries Pipeline', rawName: 'Fish', endName: 'Cooked Fish', endCode: 'cookedFish' },
  lead: { name: 'Munitions Pipeline', rawName: 'Lead', endName: 'Ammunition', endCode: 'ammo' },
  petroleum: { name: 'Petroleum & Energy Pipeline', rawName: 'Petroleum', endName: 'Refined Oil', endCode: 'oil' },
  coca: { name: 'Pharmaceutical Pipeline', rawName: 'Coca Plant', endName: 'Cocain', endCode: 'cocain' },
  mysteriousPlant: { name: 'Pharmaceutical Pipeline', rawName: 'Mysterious Plant', endName: 'Cocain', endCode: 'cocain' },
  wood: { name: 'Forestry & Paper Pipeline', rawName: 'Wood', endName: 'Paper', endCode: 'paper' },
};

/**
 * Resolves row gradient colors:
 * - Raw material companies -> Grey gradient
 * - Ammo:
 *     small -> Green gradient
 *     medium -> Blue gradient
 *     heavy -> Purple gradient
 * - Cooked fish -> Purple gradient
 * - Concrete, steel, bread, paper, oil -> Green gradient
 * - Pill / Cocain -> Purple gradient
 * - Steak -> Blue gradient
 */
export function getCompanyRowGradient(company) {
  if (isCompanyDisabled(company)) {
    return 'opacity-60 saturate-40 bg-slate-100/90 hover:opacity-85 border-b border-slate-300 text-slate-500 shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)]';
  }
  return getCompanyTheme(company).rowGradient;
}

// Clickable table heading: one click descends, the next ascends, the next clears.
function SortHeader({ label, sortKey, sort, onSort, className = '', align = 'left' }) {
  const active = sort.key === sortKey;
  const arrow = !active ? '▾' : sort.dir === 'asc' ? '▲' : '▼';
  const justify = align === 'right' ? 'justify-end' : align === 'center' ? 'justify-center' : 'justify-start';

  return (
    <th className={`py-3 px-3 ${className}`}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        title={`Sort by ${label}`}
        className={`inline-flex w-full items-center gap-1 uppercase font-mono font-bold tracking-wider text-[11px] transition hover:text-slate-900 ${justify} ${active ? 'text-slate-900' : 'text-slate-700'}`}
      >
        <span className="whitespace-nowrap">{label}</span>
        <span className={`text-[8px] ${active ? 'text-slate-900' : 'text-slate-400'}`}>{arrow}</span>
      </button>
    </th>
  );
}

export default function StockExchangeListing({
  companies = [],
  user = null,
  dossier = null,
  portfolioTotals = {},
  ownerLabor = {},
  supplyChainLedger = [],
  prices = {},
  ppMoney = {},
  priceChanges24h = {},
  onSelectCompany,
  onRefreshLive,
  onInitialReady,
  isRefreshingLive = false,
  managementLevel = 0,
  maxHiringSlots = 4
}) {
  const [activeBreakdownMetric, setActiveBreakdownMetric] = useState(null);
  const tableScrollRef = useRef(null);

  useEffect(() => {
    if (tableScrollRef.current) {
      tableScrollRef.current.scrollTop = 0;
      tableScrollRef.current.scrollLeft = 0;
    }
  }, []); // 'valuation' | 'revenue' | 'rawCosts' | 'salaries' | 'profit' | 'production' | 'pp' | 'staff' | null
  // Column sort: first click descends, second click ascends, third click clears.
  // A new column always starts again at descending.
  const [sort, setSort] = useState({ key: null, dir: null });
  const handleSort = (key) => {
    setSort(prev => {
      if (prev.key !== key) return { key, dir: 'desc' };
      if (prev.dir === 'desc') return { key, dir: 'asc' };
      return { key: null, dir: null };
    });
  };

  // Disabled companies always sit below the live ones.
  const filteredCompanies = useMemo(() => (
    [...companies].sort((a, b) => Number(isCompanyDisabled(a)) - Number(isCompanyDisabled(b)))
  ), [companies]);

  // Value the table sorts on for each clickable column.
  const sortValue = {
    name: c => (c.name || '').toLowerCase(),
    commodity: c => (c.recipeName || c.itemCode || '').toLowerCase(),
    engine: c => (c.engineLevel || 0) * 100 + (c.storageLevel || 0),
    dailyPp: c => c.companyBaseDailyPp || c.companyProducedDailyPp || c.totalDailyEffectivePp || 0,
    units: c => c.baseUnits || 0,
    revenue: c => c.dailyGrossRevenue ?? c.grossRevenue ?? 0,
    salaries: c => c.workersDailyWages ?? c.dailyLaborExpense ?? 0,
    profit: c => c.baseNetProfit ?? c.dailyNetProfit ?? 0,
    margin: c => {
      const revenue = c.dailyGrossRevenue ?? c.grossRevenue ?? 0;
      const profit = c.baseNetProfit ?? c.dailyNetProfit ?? 0;
      return revenue > 0 ? (profit / revenue) * 100 : 0;
    },
    storage: c => c.currentFillPct || 0,
    staff: c => (c.enrichedWorkers?.length || c.employees?.length || 0) + (c.hasManager ? 1 : 0),
    concrete: c => c.concreteInvested || 0,
    steel: c => (c.engineTier?.steel || 0) + (c.storageTier?.steel || 0),
    stored: c => c.uncollectedValueCoins || 0,
    worth: c => (c.estimatedValue || c.totalCalculatedWorth || 0) + (c.uncollectedValueCoins || 0),
    share: c => (c.estimatedValue || c.totalCalculatedWorth || 0) + (c.uncollectedValueCoins || 0)
  };

  const sortedCompanies = useMemo(() => {
    if (!sort.key || !sort.dir) return filteredCompanies;
    const read = sortValue[sort.key];
    if (!read) return filteredCompanies;
    return [...filteredCompanies].sort((a, b) => {
      const av = read(a);
      const bv = read(b);
      const diff = typeof av === 'string' || typeof bv === 'string'
        ? String(av).localeCompare(String(bv))
        : Number(av) - Number(bv);
      return sort.dir === 'asc' ? diff : -diff;
    });
  }, [filteredCompanies, sort]);

  // Aggregate Market Stats (Figures only, no symbols, zero double-counting)
  const marketOverview = useMemo(() => {
    const totalValuation = companies.reduce((sum, c) => sum + (c.totalCalculatedWorth || 0), 0);

    // Direct ground-truth aggregations across active companies (strictly excluding disabled companies from profit/loss & production)
    const activeCompanies = companies.filter(c => !isCompanyDisabled(c));
    const sumCompanyGrossRevenue = activeCompanies.reduce((sum, c) => sum + (c.dailyGrossRevenue ?? c.grossRevenue ?? 0), 0);
    const sumCompanyWorkerExpense = activeCompanies.reduce((sum, c) => sum + (c.workersDailyWages ?? c.dailyLaborExpense ?? 0), 0);
    const sumCompanyManagerExpense = activeCompanies.reduce((sum, c) => sum + (c.managerPay ?? 0), 0);
    const sumCompanyLaborExpense = sumCompanyWorkerExpense + sumCompanyManagerExpense;
    const sumCompanyRawExpense = activeCompanies.reduce((sum, c) => sum + (c.dailyRawExpenseTotal ?? 0), 0);
    // The game value per PP already nets out the raw materials, so the profit
    // is the game figure: gross value minus payroll.
    const sumCompanyNetProfit = sumCompanyGrossRevenue - sumCompanyLaborExpense;
    const sumCompanyDailyUnits = activeCompanies.reduce((sum, c) => sum + (c.baseUnits ?? 0), 0);
    const sumCompanyProducedPp = activeCompanies.reduce((sum, c) => sum + (c.companyProducedDailyPp ?? 0), 0);
    const sumCompanyBasePp = activeCompanies.reduce((sum, c) => sum + (c.companyBaseDailyPp ?? c.companyProducedDailyPp ?? 0), 0);
    const sumCompanyWorkers = activeCompanies.reduce((sum, c) => sum + (c.enrichedWorkers?.length || c.employees?.length || c.workers?.length || 0), 0);
    const sumCompanyManagers = activeCompanies.reduce((sum, c) => sum + (c.hasManager ? 1 : 0), 0);

    const totalWorkerWages = sumCompanyWorkerExpense;
    const totalManagerCost = sumCompanyManagerExpense;
    const totalBaseGrossRevenue = sumCompanyGrossRevenue;
    const totalBaseLaborExpense = sumCompanyLaborExpense;
    const totalBaseRawExpense = sumCompanyRawExpense;
    const baseDailyProfit = sumCompanyNetProfit;
    const totalBaseDailyUnits = sumCompanyDailyUnits;
    const totalCompanyProducedPp = sumCompanyProducedPp;
    const totalCompanyBasePp = sumCompanyBasePp;
    const totalDailySelfWorkPp = 0;
    const totalInclusiveBasePp = totalCompanyProducedPp;
    const baseNetMarginPct = totalBaseGrossRevenue > 0 ? (baseDailyProfit / totalBaseGrossRevenue) * 100 : 0;

    const totalRawBaseUnits = activeCompanies.filter(c => c.isRaw).reduce((sum, c) => sum + (c.baseUnits ?? 0), 0);
    const totalFinishedBaseUnits = activeCompanies.filter(c => !c.isRaw).reduce((sum, c) => sum + (c.baseUnits ?? 0), 0);

    const total24hGrowthCoins = activeCompanies.reduce((sum, c) => sum + (c.growth24hCoins || 0), 0);
    const baselineValuation = Math.max(1, totalValuation - total24hGrowthCoins);
    const total24hGrowthPct = (total24hGrowthCoins / baselineValuation) * 100;
    const totalWorkers = sumCompanyWorkers;
    const totalManagers = sumCompanyManagers;

    return {
      totalValuation,
      baseDailyProfit,
      totalBaseGrossRevenue,
      totalBaseRawExpense,
      totalBaseLaborExpense,
      baseNetMarginPct,
      totalBaseDailyUnits,
      totalRawBaseUnits,
      totalFinishedBaseUnits,
      totalCompanyBasePp,
      totalCompanyProducedPp,
      totalDailySelfWorkPp,
      totalInclusiveBasePp,
      total24hGrowthCoins,
      total24hGrowthPct,
      totalWorkerWages,
      totalManagerCost,
      totalManagers,
      totalWorkers,
      hasBothRawAndFinished: typeof portfolioTotals?.hasBothRawAndFinished === 'boolean'
        ? portfolioTotals.hasBothRawAndFinished
        : (companies.some(c => c.isRaw) && companies.some(c => !c.isRaw))
    };
  }, [companies, portfolioTotals, ownerLabor]);

  // Owner Identity
  const ownerName = user?.username || companies[0]?.ownerUsername || 'Industrialist';
  const ownerAvatar = user?.avatarUrl || companies[0]?.ownerAvatarUrl;
  const ownerLevel = user?.leveling?.level;
  const ownerPrestige = user?.leveling?.prestigeLevel;

  // Dynamic Country Resolution (user.country is official citizenship, e.g. Israel)
  const [resolvedCountry, setResolvedCountry] = useState(null);
  const initialReadyNotifiedRef = useRef(false);
  const onInitialReadyRef = useRef(onInitialReady);
  onInitialReadyRef.current = onInitialReady;

  useEffect(() => {
    let isMounted = true;
    const jobs = [];
    setResolvedCurrentLoc(null);

    if (user?.country && /^[a-f\d]{24}$/i.test(user.country)) {
      jobs.push(api.getCountryById(user.country).then(c => {
        if (isMounted && c) {
          setResolvedCountry({
            code: c.code?.toUpperCase(),
            name: c.name
          });
        }
      }).catch(() => {}));
    }

    if (user?.homeRegionName) {
      setResolvedHomeRegion(`${user.homeRegionName}${user.homeCountryCode ? ` (${user.homeCountryCode})` : ''}`);
    } else if (user?.region && /^[a-f\d]{24}$/i.test(user.region)) {
      jobs.push(api.getRegionById(user.region).then(r => {
        if (isMounted && r) {
          setResolvedHomeRegion(`${r.name || 'Regional Sector'}${r.countryCode ? ` (${r.countryCode.toUpperCase()})` : ''}`);
        }
      }).catch(() => {}));
    }

    // Current location. `user.location` is where the player is now; the home
    // region is only a fallback when `location` is missing.
    if (user?.location && /^[a-f\d]{24}$/i.test(user.location)) {
      jobs.push(api.getRegionById(user.location).then(r => {
        if (isMounted && r) {
          setResolvedCurrentLoc(`${r.name || 'Regional Sector'}${r.countryCode ? ` (${r.countryCode.toUpperCase()})` : ''}`);
        }
      }).catch(() => {}));
    } else if (user?.currentLocationName) {
      setResolvedCurrentLoc(`${user.currentLocationName}${user.currentCountryCode ? ` (${user.currentCountryCode})` : ''}`);
    }

    Promise.allSettled(jobs).then(() => {
      if (isMounted && !initialReadyNotifiedRef.current) {
        initialReadyNotifiedRef.current = true;
        onInitialReadyRef.current?.();
      }
    });

    return () => { isMounted = false; };
  }, [user?.country, user?.region, user?.location, user?.homeRegionName, user?.currentLocationName, user?.currentCountryCode, user?.homeCountryCode]);

  // Region & Location resolution with live updates
  const [resolvedHomeRegion, setResolvedHomeRegion] = useState(() => {
    if (user?.homeRegionName) {
      return `${user.homeRegionName}${user.homeCountryCode ? ` (${user.homeCountryCode})` : ''}`;
    }
    return null;
  });

  const [resolvedCurrentLoc, setResolvedCurrentLoc] = useState(null);


  const homeRegionDisplay = resolvedHomeRegion 
    || (companies[0] ? `${companies[0].regionName} (${companies[0].countryCode})` : 'Central District (HQ)');

  const currentLocDisplay = resolvedCurrentLoc 
    || homeRegionDisplay;

  // Owner Country Info (Prioritizes official citizenship country, e.g. Israel 'IL')
  const ownerCountryCode = resolvedCountry?.code
    || (user?.countryCode && typeof user.countryCode === 'string' ? user.countryCode.toUpperCase() : null)
    || (user?.countryData?.code ? user.countryData.code.toUpperCase() : null)
    || (typeof user?.country === 'string' && user.country.length === 2 ? user.country.toUpperCase() : null)
    || user?.currentCountryCode
    || user?.homeCountryCode
    || companies[0]?.countryCode
    || 'IL';

  const ownerCountryFlag = getCountryFlag(ownerCountryCode);
  const ownerCountryName = resolvedCountry?.name
    || user?.countryName
    || user?.countryData?.name
    || getCountryName(ownerCountryCode)
    || (ownerCountryCode === 'HQ' ? 'Global HQ' : ownerCountryCode);

  // Live Portfolio Net Worth & Breakdown (matches authoritative in-game wealth stats and live updates with yield/prices)
  const wealth = user?.stats?.wealth || dossier?.user?.stats?.wealth || {};

  const activeCompanies = useMemo(() => companies.filter(c => !isCompanyDisabled(c)), [companies]);
  const disabledCompanies = useMemo(() => companies.filter(c => isCompanyDisabled(c)), [companies]);
  const maxCompanySlots = user?.skills?.companies?.total ?? user?.skills?.companies?.value ?? activeCompanies.length;

  // 1. Industrial Facilities: Authoritative game valuation of companies + live storage yield
  const syncCompaniesVal = typeof wealth.companies === 'number' && wealth.companies > 0
    ? wealth.companies
    : companies.reduce((sum, c) => sum + (c.estimatedValue || c.totalCalculatedWorth || 0), 0);

  // Live yield accumulation across active facilities since sync
  const liveStoredYieldVal = useMemo(() => {
    return activeCompanies.reduce((sum, c) => sum + (c.uncollectedValueCoins || 0), 0);
  }, [activeCompanies]);

  const liveFacilitiesVal = syncCompaniesVal + liveStoredYieldVal;

  // 2. Personal Items & Inventory
  const syncItemsVal = typeof wealth.items === 'number' ? wealth.items : 0;
  const liveItemsVal = syncItemsVal;

  // 3. Liquid Cash Reserve
  const liquidMoneyVal = typeof wealth.money === 'number' ? wealth.money : 0;

  // 4. Combat Equipment & Weapons
  const equipmentVal = typeof wealth.equipments === 'number' ? wealth.equipments : 0;
  const weaponsVal = typeof wealth.weapons === 'number' ? wealth.weapons : 0;

  // Total Live Net Worth (authoritative wealth.total + live yield accumulation)
  const syncTotalNetWorth = typeof wealth.total === 'number' && wealth.total > 0
    ? wealth.total
    : (syncCompaniesVal + syncItemsVal + liquidMoneyVal + equipmentVal + weaponsVal);

  const liveTotalNetWorth = syncTotalNetWorth + liveStoredYieldVal;

  // Scoped Rolling Hourly Ledger per user
  const effectiveUserId = user?._id || user?.id || user?.username || companies[0]?.ownerUsername || 'guest';
  const [hourlyStats, setHourlyStats] = useState({
    netWorthCoins: 0,
    netWorthPct: 0,
    portfolioCoins: 0,
    portfolioPct: 0
  });

  useEffect(() => {
    if (!liveTotalNetWorth || isNaN(liveTotalNetWorth) || !effectiveUserId) return;
    try {
      const now = Date.now();
      const storageKey = `warera_hourly_ledger_${effectiveUserId}`;
      const raw = localStorage.getItem(storageKey);
      let ledger = raw ? JSON.parse(raw) : [];

      const currentPortfolioVal = marketOverview.totalValuation || 0;

      // Clean legacy un-scoped key
      if (localStorage.getItem('warera_hourly_networth_ledger')) {
        localStorage.removeItem('warera_hourly_networth_ledger');
      }

      // Record snapshot if empty or at least 45 seconds since last entry
      const last = ledger[ledger.length - 1];
      if (!last || (now - last.timestamp) >= 45000) {
        ledger.push({
          timestamp: now,
          netWorth: Number(liveTotalNetWorth.toFixed(1)),
          portfolioVal: Number(currentPortfolioVal.toFixed(1))
        });
      } else {
        last.netWorth = Number(liveTotalNetWorth.toFixed(1));
        last.portfolioVal = Number(currentPortfolioVal.toFixed(1));
      }

      // Keep past 48 hours
      const cutoff = now - (48 * 3600000);
      ledger = ledger.filter(entry => entry.timestamp >= cutoff);
      localStorage.setItem(storageKey, JSON.stringify(ledger));

      // Calculate rolling 1-hour change
      const oneHourAgo = now - 3600000;
      let bestSnapshot = null;
      let minDiff = Infinity;

      for (const entry of ledger) {
        const diff = Math.abs(entry.timestamp - oneHourAgo);
        if (diff < minDiff) {
          minDiff = diff;
          bestSnapshot = entry;
        }
      }

      // If we don't have historical data older than 2 minutes yet (fresh load for this user)
      const oldest = ledger[0];
      const hasHistory = oldest && (now - oldest.timestamp) >= 60000;

      if (!hasHistory) {
        setHourlyStats({
          netWorthCoins: 0,
          netWorthPct: 0,
          portfolioCoins: 0,
          portfolioPct: 0
        });
        return;
      }

      // If bestSnapshot is within reasonable window, use it; otherwise use the oldest recorded in this session
      const baseSnapshot = (bestSnapshot && minDiff < 3600000 * 1.5) ? bestSnapshot : oldest;

      const baseNetWorth = baseSnapshot.netWorth || liveTotalNetWorth;
      const nwDelta = liveTotalNetWorth - baseNetWorth;
      const nwPct = baseNetWorth > 0 ? (nwDelta / baseNetWorth) * 100 : 0;

      const basePort = baseSnapshot.portfolioVal || currentPortfolioVal;
      const portDelta = currentPortfolioVal - basePort;
      const portPct = basePort > 0 ? (portDelta / basePort) * 100 : 0;

      setHourlyStats({
        netWorthCoins: Number(nwDelta.toFixed(1)),
        netWorthPct: Number(nwPct.toFixed(2)),
        portfolioCoins: Number(portDelta.toFixed(1)),
        portfolioPct: Number(portPct.toFixed(2))
      });
    } catch (err) {}
  }, [liveTotalNetWorth, marketOverview.totalValuation, effectiveUserId]);

  const hourlyValuationCoins = hourlyStats.portfolioCoins;
  const hourlyValuationPct = hourlyStats.portfolioPct;

  const netWorthBreakdownItems = useMemo(() => {
    const total = liveTotalNetWorth > 0 ? liveTotalNetWorth : 1;
    const items = [
      { 
        label: `Companies (${activeCompanies.length}/${maxCompanySlots})`, 
        value: liveFacilitiesVal,
        sharePct: (liveFacilitiesVal / total) * 100
      },
      { 
        label: 'Items', 
        value: liveItemsVal,
        sharePct: (liveItemsVal / total) * 100
      },
      { 
        label: 'Money', 
        value: liquidMoneyVal,
        sharePct: (liquidMoneyVal / total) * 100
      },
    ];

    if (equipmentVal > 0) {
      items.push({ 
        label: 'Equipment', 
        value: equipmentVal,
        sharePct: (equipmentVal / total) * 100
      });
    }
    if (weaponsVal > 0) {
      items.push({ 
        label: 'Weapons', 
        value: weaponsVal,
        sharePct: (weaponsVal / total) * 100
      });
    }

    return items;
  }, [
    liveTotalNetWorth,
    liveFacilitiesVal, 
    liveItemsVal, 
    liquidMoneyVal, 
    equipmentVal, 
    weaponsVal, 
    companies.length
  ]);

  // Live Portfolio Net Worth & Breakdown (matches authoritative in-game wealth stats and live updates with yield/prices)
    return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 py-4 space-y-5 select-none font-sans">
      

      {/* 1. TOP DASHBOARD: 3-PART UNIFIED LAYOUT (USER CARD LEFT, NET WORTH BREAKDOWN CENTER, OVERVIEW CARDS RIGHT) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4 lg:gap-5 items-stretch">
        
        {/* LEFT: USER PROFILE CARD */}
        <div className="md:col-span-1 lg:col-span-3 flex flex-col h-full">
          <UserProfileCard
            avatar={ownerAvatar}
            name={ownerName}
            level={ownerLevel}
            countryFlag={ownerCountryFlag}
            countryName={ownerCountryName}
            currentLocation={currentLocDisplay}
            militaryRank={user?.militaryRank}
            countryCode={ownerCountryCode}
            className="w-full h-full cursor-pointer hover:brightness-105"
            onClick={() => openUserProfile({
              userId: user?._id || user?.id || user?.username || null,
              hideLoadProfile: true,
              user: {
                ...(user || {}),
                username: ownerName,
                avatarUrl: ownerAvatar,
                countryCode: ownerCountryCode,
                countryName: ownerCountryName,
                currentLocationName: currentLocDisplay,
                leveling: user?.leveling || { level: ownerLevel }
              }
            })}
          />
        </div>

        {/* CENTER: NET WORTH BREAKDOWN - ROYAL PURPLE GRADIENT SHADE */}
        <div className="md:col-span-1 lg:col-span-4 bg-gradient-to-br from-purple-100/80 via-purple-50/35 to-white p-4 sm:p-5 flex flex-col justify-between border border-purple-200/80 rounded-2xl shadow-xs h-full">
          <div className="space-y-2 font-mono text-xs flex-1 flex flex-col justify-between">
            <div className="flex items-center justify-between pb-1.5 font-sans border-b border-purple-100/80">
              <span className="text-[11px] font-bold text-purple-950 uppercase tracking-wide">
                Net Worth Breakdown
              </span>
              <span className="font-mono text-xs font-bold text-purple-700/70">
                Allocation
              </span>
            </div>

            <div className="space-y-2 text-slate-700 flex-1 flex flex-col justify-around py-1">
              {netWorthBreakdownItems.map((item, idx) => (
                <div key={idx} className="flex justify-between items-center py-0.5">
                  <span>{item.label}:</span>
                  <div className="flex items-center space-x-2 text-right">
                    <strong className="text-slate-900 font-bold">
                      {item.value.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                    </strong>
                    <span className="text-[11px] font-bold font-mono text-purple-900/60 min-w-[42px] text-right">
                      {item.sharePct.toFixed(1)}%
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Net Worth Total & Change & Breakdown link */}
            <div 
              onClick={() => setActiveBreakdownMetric('valuation')}
              className="pt-2 border-t border-purple-100/80 cursor-pointer hover:bg-purple-50/60 px-2.5 py-2 -mx-1 transition-colors group rounded-xl space-y-1.5"
              title="Click to view full portfolio valuation breakdown"
            >
              {/* Row 1: Total Label & Value */}
              <div className="flex justify-between items-baseline">
                <span className="text-slate-900 font-extrabold text-xs uppercase tracking-wide">
                  Total Net Worth:
                </span>
                <span className="text-purple-950 font-black text-sm sm:text-base font-mono">
                  {liveTotalNetWorth.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                  <span className="text-[10px] font-normal text-purple-700/70 ml-1">BTC</span>
                </span>
              </div>

              {/* Row 3: Breakdown entry on its own row */}
              <div className="flex justify-end pt-0.5">
                <span className="text-[10px] text-purple-700 font-bold group-hover:text-purple-950 group-hover:underline font-mono inline-flex items-center gap-1">
                  <span>View Asset Breakdown</span>
                  <ExternalLink className="w-2.5 h-2.5 inline" />
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT: OVERVIEW KPI CARDS IN A COMPACT RESPONSIVE GRID */}
        <div className="md:col-span-2 lg:col-span-5 grid grid-cols-1 min-[290px]:grid-cols-2 gap-2 sm:gap-2.5 h-full">
          
          {/* 1. Portfolio Valuation - Champagne / Amber Cream & White */}
          <div 
            onClick={() => setActiveBreakdownMetric('valuation')}
            className="bg-gradient-to-br from-amber-100/60 via-amber-50/30 to-white p-2.5 sm:p-3 space-y-1 border border-amber-200/80 hover:border-amber-400 hover:shadow-xs transition-all cursor-pointer group relative flex flex-col justify-between rounded-xl h-full min-w-0 overflow-hidden"
            title="Click to view asset-by-asset valuation breakdown"
          >
            <div className="flex items-start justify-between gap-1.5 min-w-0">
              <div className="text-slate-600 text-[9.5px] sm:text-[11px] font-bold uppercase tracking-wide sm:tracking-wider font-mono leading-tight min-w-0">
                Portfolio Valuation
              </div>
              <span className="text-[9px] text-slate-400 group-hover:text-amber-800 transition-colors font-mono inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                <span className="hidden xl:inline">Breakdown</span> <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </div>
            <div className="text-sm sm:text-lg font-black font-mono text-slate-900 truncate">
              {(liveTotalNetWorth > 0 ? liveTotalNetWorth : marketOverview.totalValuation).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
            </div>
          </div>

          {/* 2. Base Daily Revenue - Mint / Emerald Cream & White */}
          <div 
            onClick={() => setActiveBreakdownMetric('revenue')}
            className="bg-gradient-to-br from-emerald-100/60 via-emerald-50/30 to-white p-2.5 sm:p-3 space-y-1 border border-emerald-200/80 hover:border-emerald-400 hover:shadow-xs transition-all cursor-pointer group relative flex flex-col justify-between rounded-xl h-full min-w-0 overflow-hidden"
            title="Click to view company-by-company revenue breakdown"
          >
            <div className="flex items-start justify-between gap-1.5 min-w-0">
              <div className="text-slate-600 text-[9.5px] sm:text-[11px] font-bold uppercase tracking-wide sm:tracking-wider font-mono leading-tight min-w-0">
                Base Daily Revenue
              </div>
              <span className="text-[9px] text-slate-400 group-hover:text-amber-800 transition-colors font-mono inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                <span className="hidden xl:inline">Breakdown</span> <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </div>
            <div className={`text-sm sm:text-lg font-black font-mono truncate ${
              marketOverview.totalBaseGrossRevenue > 0 ? 'text-emerald-500' : marketOverview.totalBaseGrossRevenue < 0 ? 'text-red-500' : 'text-blue-500'
            }`}>
              {marketOverview.totalBaseGrossRevenue > 0 ? '+' : ''}{marketOverview.totalBaseGrossRevenue.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
              <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5 sm:ml-1">/day</span>
            </div>
          </div>

          {/* 3. Labor Cost / PP - Ice / Sky Blue Cream & White */}
          <div 
            onClick={() => setActiveBreakdownMetric('salaries')}
            className="bg-gradient-to-br from-sky-100/60 via-sky-50/30 to-white p-2.5 sm:p-3 space-y-1 border border-sky-200/80 hover:border-sky-400 hover:shadow-xs transition-all cursor-pointer group relative flex flex-col justify-between rounded-xl h-full min-w-0 overflow-hidden"
            title="Click to view workforce payroll and average labor cost per PP"
          >
            <div className="flex items-start justify-between gap-1.5 min-w-0">
              <div className="text-slate-600 text-[9.5px] sm:text-[11px] font-bold uppercase tracking-wide sm:tracking-wider font-mono leading-tight min-w-0">
                Labor Cost / PP
              </div>
              <span className="text-[9px] text-slate-400 group-hover:text-amber-800 transition-colors font-mono inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                <span className="hidden xl:inline">Breakdown</span> <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </div>
            <div className="text-sm sm:text-lg font-black font-mono text-slate-900 truncate">
              {(marketOverview.totalCompanyProducedPp > 0 ? (marketOverview.totalBaseLaborExpense / marketOverview.totalCompanyProducedPp) : 0).toFixed(3)}
              <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5 sm:ml-1">BTC/PP</span>
            </div>
          </div>

          {/* 4. Base Salaries Paid - Peach / Rose Cream & White */}
          <div 
            onClick={() => setActiveBreakdownMetric('salaries')}
            className="bg-gradient-to-br from-rose-100/60 via-rose-50/30 to-white p-2.5 sm:p-3 space-y-1 border border-rose-200/80 hover:border-rose-400 hover:shadow-xs transition-all cursor-pointer group relative flex flex-col justify-between rounded-xl h-full min-w-0 overflow-hidden"
            title="Click to view worker roster and payable salary breakdown"
          >
            <div className="flex items-start justify-between gap-1.5 min-w-0">
              <div className="text-slate-600 text-[9.5px] sm:text-[11px] font-bold uppercase tracking-wide sm:tracking-wider font-mono leading-tight min-w-0">
                Base Salaries Paid
              </div>
              <span className="text-[9px] text-slate-400 group-hover:text-amber-800 transition-colors font-mono inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                <span className="hidden xl:inline">Breakdown</span> <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </div>
            <div className={`text-sm sm:text-lg font-black font-mono truncate ${marketOverview.totalBaseLaborExpense > 0 ? 'text-red-500' : 'text-blue-500'}`}>
              {marketOverview.totalBaseLaborExpense > 0 ? '-' : ''}{marketOverview.totalBaseLaborExpense.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
              <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5 sm:ml-1">/day</span>
            </div>
          </div>

          {/* 5. Base Daily Profit - Teal / Jade Cream & White */}
          <div 
            onClick={() => setActiveBreakdownMetric('profit')}
            className="bg-gradient-to-br from-teal-100/60 via-emerald-50/30 to-white p-2.5 sm:p-3 space-y-1 border border-teal-200/80 hover:border-teal-400 hover:shadow-xs transition-all cursor-pointer group relative flex flex-col justify-between rounded-xl h-full min-w-0 overflow-hidden"
            title="Click to view company-by-company profit statement"
          >
            <div className="flex items-start justify-between gap-1.5 min-w-0">
              <div className="text-slate-600 text-[9.5px] sm:text-[11px] font-bold uppercase tracking-wide sm:tracking-wider font-mono leading-tight min-w-0">
                Base Daily Profit
              </div>
              <span className="text-[9px] text-slate-400 group-hover:text-amber-800 transition-colors font-mono inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                <span className="hidden xl:inline">Breakdown</span> <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </div>
            <div className={`text-sm sm:text-lg font-black font-mono truncate ${marketOverview.baseDailyProfit > 0 ? 'text-emerald-500' : marketOverview.baseDailyProfit < 0 ? 'text-red-500' : 'text-blue-500'}`}>
              {marketOverview.baseDailyProfit >= 0 ? '+' : ''}{marketOverview.baseDailyProfit.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
              <span className="text-[9px] sm:text-[10px] font-normal text-slate-400 ml-0.5 sm:ml-1">/day</span>
            </div>
            <div className="text-[9px] sm:text-[10px] text-slate-500 font-sans flex flex-wrap items-center justify-end gap-x-1.5 gap-y-0.5 leading-tight">
              <span className={`font-mono font-bold ${marketOverview.baseNetMarginPct > 0 ? 'text-emerald-500' : marketOverview.baseNetMarginPct < 0 ? 'text-red-500' : 'text-blue-500'}`}>{marketOverview.baseNetMarginPct.toFixed(1)}% margin</span>
            </div>
          </div>

          {/* 6. Operating Facilities - Light Purple and White Cream */}
          <div 
            onClick={() => setActiveBreakdownMetric('valuation')}
            className="bg-gradient-to-br from-purple-100/70 via-purple-50/30 to-white p-2.5 sm:p-3 space-y-1 border border-purple-200/80 hover:border-purple-400 hover:shadow-xs transition-all cursor-pointer group relative flex flex-col justify-between rounded-xl h-full min-w-0 overflow-hidden"
            title="Click to view all enterprise facilities"
          >
            <div className="flex items-start justify-between gap-1.5 min-w-0">
              <div className="text-slate-600 text-[9.5px] sm:text-[11px] font-bold uppercase tracking-wide sm:tracking-wider font-mono leading-tight min-w-0">
                Operating Facilities
              </div>
              <span className="text-[9px] text-slate-400 group-hover:text-amber-800 transition-colors font-mono inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                <span className="hidden xl:inline">Breakdown</span> <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </div>
            <div className="text-sm sm:text-lg font-black font-mono text-slate-900 flex flex-wrap items-baseline gap-x-1 gap-y-0.5">
              <span>{activeCompanies.length}/{maxCompanySlots}</span>
              <span className="text-[9px] sm:text-[10px] font-normal text-slate-500">Companies</span>
            </div>
            <div className="text-[9px] sm:text-[10px] text-slate-500 font-sans flex flex-wrap items-center justify-end gap-x-1.5 gap-y-0.5 leading-tight">
              {disabledCompanies.length > 0 ? (
                <span className="text-slate-600 font-bold font-mono flex items-center gap-1">
                  <span>💔 {disabledCompanies.length} disabled</span>
                </span>
              ) : (
                <span className="text-emerald-700 font-bold font-mono">100% active</span>
              )}
            </div>
          </div>

          {/* 7. Total Enterprise PP - Orange Cream and White */}
          <div 
            onClick={() => setActiveBreakdownMetric('pp')}
            className="bg-gradient-to-br from-orange-100/70 via-orange-50/30 to-white p-2.5 sm:p-3 space-y-1 border border-orange-200/80 hover:border-orange-400 hover:shadow-xs transition-all cursor-pointer group relative flex flex-col justify-between rounded-xl h-full min-w-0 overflow-hidden"
            title="Click to view engine, worker, and self-work PP breakdown"
          >
            <div className="flex items-start justify-between gap-1.5 min-w-0">
              <div className="text-slate-600 text-[9.5px] sm:text-[11px] font-bold uppercase tracking-wide sm:tracking-wider font-mono leading-tight min-w-0">
                Total Enterprise PP
              </div>
              <span className="text-[9px] text-slate-400 group-hover:text-amber-800 transition-colors font-mono inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                <span className="hidden xl:inline">Breakdown</span> <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </div>
            <div className="text-sm sm:text-lg font-black font-mono text-slate-900 flex flex-wrap items-baseline gap-x-1 gap-y-0.5">
              <span>{marketOverview.totalCompanyProducedPp.toFixed(1)}</span>
              <span className="text-[9px] sm:text-[10px] font-normal text-slate-400">PP/d</span>
              <span className="px-1 py-0.5 text-[8.5px] sm:text-[9px] font-mono font-bold bg-orange-100/90 text-orange-950 rounded">
                ~{Math.round(marketOverview.totalCompanyProducedPp / 1000)}k
              </span>
            </div>
          </div>

          {/* 8. Staff Deployment - Lavender / Violet Cream and White */}
          <div 
            onClick={() => setActiveBreakdownMetric('staff')}
            className="bg-gradient-to-br from-violet-100/70 via-violet-50/30 to-white p-2.5 sm:p-3 space-y-1 border border-violet-200/80 hover:border-violet-400 hover:shadow-xs transition-all cursor-pointer group relative flex flex-col justify-between rounded-xl h-full min-w-0 overflow-hidden"
            title="Click to view staff deployment and management capacity"
          >
            <div className="flex items-start justify-between gap-1.5 min-w-0">
              <div className="text-slate-600 text-[9.5px] sm:text-[11px] font-bold uppercase tracking-wide sm:tracking-wider font-mono leading-tight min-w-0">
                Staff Deployment
              </div>
              <span className="text-[9px] text-slate-400 group-hover:text-amber-800 transition-colors font-mono inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap">
                <span className="hidden xl:inline">Breakdown</span> <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </div>
            <div className="text-sm sm:text-lg font-black font-mono text-slate-900 truncate">
              {marketOverview.totalWorkers} <span className="text-[9px] sm:text-[10px] font-normal text-slate-400">/ {maxHiringSlots}</span>
            </div>
            <div className="text-[9px] sm:text-[10px] text-slate-500 font-sans flex flex-wrap items-center justify-between gap-x-1.5 gap-y-0.5 leading-tight">
              <span>+{marketOverview.totalManagers || 0} Mgr</span>
              <span className="text-emerald-700 font-bold font-mono">{Math.max(0, maxHiringSlots - marketOverview.totalWorkers)} open</span>
            </div>
          </div>

        </div>

      </div>

      {/* 5. STOCK EXCHANGE LISTING BOARD (DATA TABLE WITH PP & PRICE RATIOS) */}
      <div className="bg-transparent overflow-hidden border-t border-x border-b-0 border-slate-200/80 rounded-t-2xl">
        
        {/* Table Controls & Mobile Scroll Hint Bar */}
        <div className="px-3 sm:px-4 py-2.5 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-slate-800 font-sans flex items-center gap-1.5">
              <span>Enterprises & Facilities ({activeCompanies.length}/{maxCompanySlots})</span>
              {disabledCompanies.length > 0 && (
                <span className="text-[10px] font-mono font-normal text-slate-500">
                  • 💔 {disabledCompanies.length} disabled
                </span>
              )}
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Mobile horizontal scroll hint badge */}
            <div className="flex sm:hidden items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-mono font-medium animate-pulse">
              <span>↔ Scroll table for metrics</span>
            </div>


          </div>
        </div>

        <div ref={tableScrollRef} className="overflow-auto max-h-[calc(100vh-230px)] relative">
          <table className="companies-table w-full text-left text-xs min-w-[1100px]">
            <thead>
              <tr className="bg-slate-100/90 text-slate-700 uppercase font-mono font-bold tracking-wider text-[11px]">
                <th className="py-3 px-3 w-10 text-center">#</th>
                <SortHeader label="Company" sortKey="name" sort={sort} onSort={handleSort} className="min-w-[132px] md:min-w-[180px]" />
                <SortHeader label="Commodity" sortKey="commodity" sort={sort} onSort={handleSort} className="min-w-[110px]" />
                <SortHeader label="Engine / Storage" sortKey="engine" sort={sort} onSort={handleSort} className="min-w-[110px]" />
                <SortHeader label="Daily PP (24h)" sortKey="dailyPp" sort={sort} onSort={handleSort} align="right" />
                <SortHeader label="Units Yield/Day" sortKey="units" sort={sort} onSort={handleSort} align="right" />
                <SortHeader label="Revenue/Day (BTC)" sortKey="revenue" sort={sort} onSort={handleSort} align="right" />
                <SortHeader label="Salaries Paid" sortKey="salaries" sort={sort} onSort={handleSort} align="right" />
                <SortHeader label="Net Profit (BTC)" sortKey="profit" sort={sort} onSort={handleSort} align="right" />
                <SortHeader label="Margin" sortKey="margin" sort={sort} onSort={handleSort} align="right" />
                <SortHeader label="Storage" sortKey="storage" sort={sort} onSort={handleSort} align="center" className="min-w-[100px]" />
                <SortHeader label="Staff" sortKey="staff" sort={sort} onSort={handleSort} align="center" className="min-w-[80px]" />
                <SortHeader label="Concrete Invested" sortKey="concrete" sort={sort} onSort={handleSort} align="right" />
                <SortHeader label="Steel Invested" sortKey="steel" sort={sort} onSort={handleSort} align="right" />
                <SortHeader label="Stored Yield" sortKey="stored" sort={sort} onSort={handleSort} align="right" />
                <SortHeader label="Total Worth" sortKey="worth" sort={sort} onSort={handleSort} align="right" />
                <SortHeader label="Share" sortKey="share" sort={sort} onSort={handleSort} align="right" />
              </tr>
            </thead>
            <tbody className="font-mono">
              {sortedCompanies.length === 0 ? (
                <tr>
                  <td colSpan={19} className="py-12 text-center text-slate-400 font-sans">
                    No companies listed.
                  </td>
                </tr>
              ) : (
                sortedCompanies.map((c, idx) => {
                  const baseIncome = c.baseNetProfit !== undefined ? c.baseNetProfit : (c.dailyNetProfit || 0);
                  const isPositiveBase = baseIncome >= 0;
                  const basePp = c.companyBaseDailyPp || 0;
                  const prodPp = c.companyProducedDailyPp || 0;
                  const ppRatio = c.ppRatioPct || (basePp > 0 ? (prodPp / basePp) * 100 : 100);
                  const priceRatio = c.pricePerBasePp || 0;

                  // Hardware, physical investment & valuation calculations
                  const concretePrice = prices.concrete || 1.703;
                  const steelPrice = prices.steel || 1.725;
                  const theme = getCompanyTheme(c);

                  const concreteInvested = c.concreteInvested || 200;
                  const engineSteel = c.engineTier?.steel || 0;
                  const storageSteel = c.storageTier?.steel || 0;
                  const steelInvested = (c.steelInvested !== undefined) ? c.steelInvested : (engineSteel + storageSteel);

                  const concreteVal = concreteInvested * concretePrice;
                  const steelVal = steelInvested * steelPrice;

                  const baseWorth = c.estimatedValue || c.totalCalculatedWorth || 0;
                  const yieldWorth = c.uncollectedValueCoins || 0;
                  const totalWorth = baseWorth + yieldWorth;

                  const disabled = isCompanyDisabled(c);
                  const sharePct = liveFacilitiesVal > 0 ? (totalWorth / liveFacilitiesVal) * 100 : 0;

                  return (
                    <tr 
                      key={c.id || idx}
                      onClick={() => onSelectCompany(c.id)}
                      className={`transition cursor-pointer group ${getCompanyRowGradient(c)} last:border-b-0`}
                    >
                      {/* Rank Index */}
                      <td className="py-3.5 px-3 text-center text-slate-500 font-bold group-hover:text-slate-900">
                        {idx + 1}
                      </td>

                      {/* Company Name & Ticker */}
                      <td className="py-2.5 md:py-3.5 px-2 md:px-3">
                        <div className="flex items-center space-x-2 md:space-x-3 min-w-0">
                          <div className="w-6 h-6 md:w-8 md:h-8 rounded-none bg-white/80 border border-slate-200/60 shadow-xs flex items-center justify-center shrink-0">
                            <ItemIcon itemCode={c.itemCode} size={16} className="md:hidden" />
                            <ItemIcon itemCode={c.itemCode} size={20} className="hidden md:block" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center space-x-1 min-w-0">
                              <span className={`font-extrabold group-hover:text-blue-700 transition font-sans text-xs md:text-sm truncate flex items-center gap-1 min-w-0 ${disabled ? 'text-slate-700' : 'text-slate-900'}`}>
                                {disabled && <span className="text-[11px] shrink-0 select-none" title="Disabled Facility">💔</span>}
                                <span className="truncate">{c.name}</span>
                              </span>
                              {disabled && (
                                <span className="hidden md:inline-flex items-center gap-1 px-1.5 py-0.5 bg-slate-200 border border-slate-300 text-slate-800 text-[9px] font-mono font-bold uppercase rounded shrink-0 shadow-2xs" title="Company Disabled">
                                  <span>💔</span>
                                  <span>Disabled</span>
                                </span>
                              )}
                              {c.isRealGameCompany && (
                                <span className="hidden sm:inline-flex items-center text-emerald-700 shrink-0" title="Verified Game Facility">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] md:text-[11px] text-slate-500 font-sans truncate">
                              <span className="font-bold text-slate-700">{c.countryCode}</span>
                              {c.mainCity ? ` • ${c.mainCity}` : ''}
                              {c.regionName ? ` (${c.regionName})` : ''}
                            </div>
                            <div className="hidden md:flex text-[10px] text-amber-600 font-sans font-medium items-center gap-1 mt-0.5">
                              <span>(click for analysis)</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Commodity */}
                      <td className="py-3.5 px-3 capitalize text-slate-700 whitespace-nowrap">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold ${theme.pillTag}`}>
                          {c.recipe?.name || c.itemCode}
                        </span>
                      </td>

                      {/* Engine / Storage */}
                      <td className="py-3.5 px-3 text-center text-slate-600 whitespace-nowrap font-mono text-xs">
                        Lv.{c.engineLevel || 1} / Lv.{c.storageLevel || 1}
                      </td>

                      {/* Daily PP (24h) */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap font-bold font-mono">
                        {disabled ? (
                          <span className="text-slate-400 font-normal font-mono" title={`Disabled facility: 0.0 PP operational output (${c.companyProducedDailyPp.toFixed(1)} PP when active)`}>0.0</span>
                        ) : (
                          <span className="text-slate-900">{c.companyProducedDailyPp.toFixed(1)}</span>
                        )}
                      </td>

                      {/* Daily Output Yield */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap font-bold font-mono">
                        {disabled ? (
                          <span className="text-slate-400 font-normal font-mono" title="Disabled facility: 0.0 units/day operational output">0.0</span>
                        ) : (
                          <span className="text-slate-800">{(c.baseUnits !== undefined ? c.baseUnits : (c.unitsPerDay || 0)).toFixed(1)}</span>
                        )}
                      </td>

                      {/* Daily Gross Revenue */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap font-bold font-mono">
                        {disabled ? (
                          <span className="text-slate-400 font-normal font-mono">0.00</span>
                        ) : (
                          <span className={(c.grossRevenue ?? 0) > 0 ? 'text-emerald-600' : (c.grossRevenue ?? 0) < 0 ? 'text-red-600' : 'text-blue-600'}>
                            {(c.grossRevenue ?? 0) > 0 ? '+' : ''}{(c.grossRevenue ?? 0).toFixed(2)}
                          </span>
                        )}
                      </td>

                      {/* Base Salaries Paid Out */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap font-mono">
                        {disabled ? (
                          <span className="text-slate-400 font-normal font-mono">0.00</span>
                        ) : (
                          <span className={`font-bold ${(c.dailyLaborExpense || 0) > 0 ? 'text-red-500' : 'text-blue-500'}`}>
                            {(c.dailyLaborExpense || 0) > 0 ? `-${c.dailyLaborExpense.toFixed(2)}` : '0.00'}
                          </span>
                        )}
                      </td>

                      {/* Net Daily Profit */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap font-mono">
                        {disabled ? (
                          <span className="text-slate-400 font-normal font-mono">0.00</span>
                        ) : (
                          <span className={`font-bold ${baseIncome > 0 ? 'text-emerald-500' : baseIncome < 0 ? 'text-red-500' : 'text-blue-500'}`}>
                            {baseIncome >= 0 ? '+' : ''}{baseIncome.toFixed(2)}
                          </span>
                        )}
                      </td>

                      {/* Margin Column */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap font-mono">
                        {disabled ? (
                          <span className="text-slate-400 font-normal font-mono">—</span>
                        ) : (
                          <span className={`font-bold ${(c.baseNetMarginPct ?? 0) > 0 ? 'text-emerald-600' : (c.baseNetMarginPct ?? 0) < 0 ? 'text-red-500' : 'text-slate-500'}`}>
                            {typeof c.baseNetMarginPct === 'number' ? `${c.baseNetMarginPct.toFixed(1)}%` : '—'}
                          </span>
                        )}
                      </td>

                      {/* Storage / Capacity Progress */}
                      <td 
                        className="py-3.5 px-3 cursor-help"
                        title={
                          c.isStorageFull || (c.currentFillPct || 0) >= 100
                            ? 'Storage is Full'
                            : (c.totalCombinedPph || 0) <= 0
                              ? 'Production Inactive'
                              : `Time until full: ${c.storageDaysOnly > 0 ? `${c.storageDaysOnly}d ` : ''}${c.storageHoursRemainder}h ${c.storageMinutesRemainder}m (Combined speed: ${(c.totalCombinedPph || 0).toFixed(1)} PP/hr)`
                        }
                      >
                        <div className="w-full max-w-[100px] mx-auto space-y-1">
                          <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                            <span>{(c.currentStoredPp || 0).toFixed(0)} PP</span>
                            <span>{(c.currentFillPct || 0).toFixed(0)}%</span>
                          </div>
                          <div className="w-full bg-slate-100 h-1.5 overflow-hidden">
                            <div 
                              className={`h-full transition-all duration-300 ${
                                (c.currentFillPct || 0) >= 90 ? 'bg-rose-500' : (c.currentFillPct || 0) >= 70 ? 'bg-amber-500' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${Math.min(100, Math.max(0, c.currentFillPct || 0))}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      {/* Staff (Workers + Managers with Icons) */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-2.5 font-mono font-bold text-xs">
                          <span className="inline-flex items-center gap-1 text-slate-700" title={`${c.workers?.length || 0} Workers`}>
                            <Users className="w-3.5 h-3.5 text-slate-500" />
                            <span>{c.workers?.length || 0}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 text-slate-900" title={`${c.hasManager ? 1 : 0} Manager`}>
                            <User className="w-3.5 h-3.5 text-slate-900" />
                            <span>{c.hasManager ? 1 : 0}</span>
                          </span>
                        </div>
                      </td>

                      {/* Concrete Invested */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap font-mono text-slate-700">
                        {concreteInvested.toLocaleString()}
                        <span className="ml-1 text-emerald-600 text-[11px] font-semibold">({concreteVal.toFixed(0)} BTC)</span>
                      </td>

                      {/* Steel Invested */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap font-mono text-slate-700">
                        {steelInvested.toLocaleString()}
                        <span className="ml-1 text-emerald-600 text-[11px] font-semibold">({steelVal.toFixed(0)} BTC)</span>
                      </td>

                      {/* Stored Yield (no plus sign as it is always positive) */}
                      <td className={`py-3.5 px-3 text-right whitespace-nowrap font-mono font-bold ${yieldWorth > 0 ? 'text-emerald-600' : 'text-slate-500'}`}>
                        {yieldWorth.toFixed(1)} BTC
                      </td>

                      {/* Total Worth */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap font-mono font-black text-emerald-700">
                        {totalWorth.toFixed(1)} BTC
                      </td>

                      {/* Share */}
                      <td className="py-3.5 px-3 text-right whitespace-nowrap font-mono font-bold text-slate-800">
                        {sharePct.toFixed(1)}%
                      </td>

                    </tr>
                  );
                })
              )}
            </tbody>
            {sortedCompanies.length > 0 && (() => {
              const concretePrice = prices.concrete || 1.703;
              const steelPrice = prices.steel || 1.725;
              let totalDailyPp = 0;
              let totalRevenue = 0;
              let totalSalaries = 0;
              let totalProfit = 0;
              let totalStoredPp = 0;
              let totalWorkers = 0;
              let totalManagers = 0;
              let totalConcrete = 0;
              let totalSteel = 0;
              let totalYieldWorth = 0;
              let totalWorthSum = 0;
              let totalShare = 0;

              for (const c of sortedCompanies) {
                const disabled = isCompanyDisabled(c);
                if (!disabled) {
                  totalDailyPp += c.companyProducedDailyPp || 0;
                  totalRevenue += c.grossRevenue ?? 0;
                  totalSalaries += c.dailyLaborExpense || 0;
                  totalProfit += c.baseNetProfit !== undefined ? c.baseNetProfit : (c.dailyNetProfit || 0);
                }
                totalStoredPp += c.currentStoredPp || 0;
                totalWorkers += c.workers?.length || 0;
                totalManagers += c.hasManager ? 1 : 0;
                totalConcrete += c.concreteInvested || 200;
                const engineSteel = c.engineTier?.steel || 0;
                const storageSteel = c.storageTier?.steel || 0;
                totalSteel += c.steelInvested !== undefined ? c.steelInvested : (engineSteel + storageSteel);
                const baseWorth = c.estimatedValue || c.totalCalculatedWorth || 0;
                const yieldWorth = c.uncollectedValueCoins || 0;
                const totalWorth = baseWorth + yieldWorth;
                totalYieldWorth += yieldWorth;
                totalWorthSum += totalWorth;
                totalShare += liveFacilitiesVal > 0 ? (totalWorth / liveFacilitiesVal) * 100 : 0;
              }

              const totalMargin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : null;
              const totalConcreteVal = totalConcrete * concretePrice;
              const totalSteelVal = totalSteel * steelPrice;

              return (
                <tfoot className="font-mono bg-slate-100/80 border-t-2 border-slate-200 text-slate-900">
                  <tr>
                    <td className="py-3 px-3 text-center text-[10px] font-sans font-bold uppercase tracking-wider text-slate-500">
                      Total
                    </td>
                    <td className="py-3 px-2 md:px-3 text-xs font-sans font-bold text-slate-700">
                      {sortedCompanies.length} {sortedCompanies.length === 1 ? 'company' : 'companies'}
                    </td>
                    <td className="py-3 px-3 text-slate-400">—</td>
                    <td className="py-3 px-3 text-center text-slate-400">—</td>
                    <td className="py-3 px-3 text-right whitespace-nowrap font-bold text-slate-900">
                      {totalDailyPp.toFixed(1)}
                    </td>
                    <td className="py-3 px-3 text-right text-slate-400">—</td>
                    <td className={`py-3 px-3 text-right whitespace-nowrap font-bold ${totalRevenue > 0 ? 'text-emerald-600' : totalRevenue < 0 ? 'text-red-600' : 'text-blue-600'}`}>
                      {totalRevenue > 0 ? '+' : ''}{totalRevenue.toFixed(2)}
                    </td>
                    <td className={`py-3 px-3 text-right whitespace-nowrap font-bold ${totalSalaries > 0 ? 'text-red-500' : 'text-blue-500'}`}>
                      {totalSalaries > 0 ? `-${totalSalaries.toFixed(2)}` : '0.00'}
                    </td>
                    <td className={`py-3 px-3 text-right whitespace-nowrap font-bold ${totalProfit > 0 ? 'text-emerald-500' : totalProfit < 0 ? 'text-red-500' : 'text-blue-500'}`}>
                      {totalProfit >= 0 ? '+' : ''}{totalProfit.toFixed(2)}
                    </td>
                    <td className={`py-3 px-3 text-right whitespace-nowrap font-bold ${(totalMargin ?? 0) > 0 ? 'text-emerald-600' : (totalMargin ?? 0) < 0 ? 'text-red-500' : 'text-slate-500'}`}>
                      {totalMargin !== null ? `${totalMargin.toFixed(1)}%` : '—'}
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap text-[11px] font-bold text-slate-700">
                      {totalStoredPp.toFixed(0)} PP
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      <div className="inline-flex items-center justify-center gap-2.5 font-mono font-bold text-xs">
                        <span className="inline-flex items-center gap-1 text-slate-700" title={`${totalWorkers} Workers`}>
                          <Users className="w-3.5 h-3.5 text-slate-500" />
                          <span>{totalWorkers}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 text-slate-900" title={`${totalManagers} Managers`}>
                          <User className="w-3.5 h-3.5 text-slate-900" />
                          <span>{totalManagers}</span>
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap text-slate-700 font-bold">
                      {totalConcrete.toLocaleString()}
                      <span className="ml-1 text-emerald-600 text-[11px] font-semibold">({totalConcreteVal.toFixed(0)} BTC)</span>
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap text-slate-700 font-bold">
                      {totalSteel.toLocaleString()}
                      <span className="ml-1 text-emerald-600 text-[11px] font-semibold">({totalSteelVal.toFixed(0)} BTC)</span>
                    </td>
                    <td className={`py-3 px-3 text-right whitespace-nowrap font-bold ${totalYieldWorth > 0 ? 'text-emerald-600' : 'text-slate-500'}`}>
                      {totalYieldWorth.toFixed(1)} BTC
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap font-black text-emerald-700">
                      {totalWorthSum.toFixed(1)} BTC
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap font-bold text-slate-800">
                      {totalShare.toFixed(1)}%
                    </td>
                  </tr>
                </tfoot>
              );
            })()}
          </table>
        </div>

      </div>

      {/* 5. INTERACTIVE COMPREHENSIVE METRIC BREAKDOWN POPUP MODAL */}
      <MetricBreakdownModal
        isOpen={activeBreakdownMetric !== null}
        activeMetric={activeBreakdownMetric || 'valuation'}
        onClose={() => setActiveBreakdownMetric(null)}
        onChangeMetric={(metric) => setActiveBreakdownMetric(metric)}
        companies={companies}
        marketOverview={marketOverview}
        user={user}
        wealth={wealth}
        ownerLabor={ownerLabor}
        hourlyStats={hourlyStats}
        liveTotalNetWorth={liveTotalNetWorth}
        liveFacilitiesVal={liveFacilitiesVal}
        liveItemsVal={liveItemsVal}
        liquidMoneyVal={liquidMoneyVal}
        equipmentVal={equipmentVal}
        weaponsVal={weaponsVal}
        managementLevel={managementLevel}
        maxHiringSlots={maxHiringSlots}
        prices={prices}
        ppMoney={ppMoney}
        priceChanges24h={priceChanges24h}
        onSelectCompany={(cid) => {
          setActiveBreakdownMetric(null);
          onSelectCompany?.(cid);
        }}
      />

    </div>
  );
}
