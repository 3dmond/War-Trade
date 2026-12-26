import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  X, 
  ExternalLink, 
  ChevronDown, 
  ChevronRight, 
  Calculator,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  CheckCircle2,
  ArrowRight,
  Factory,
  Layers,
  ShieldAlert,
  Bot
} from 'lucide-react';
import EmployeeAuditModal from './EmployeeAuditModal';
import { getCompanyTheme } from '../../data/companyThemes';
import { RECIPES } from '../../data/gameData';
import { isCompanyDisabled, getWorkerRatePerPp } from '../../data/marketMath';

const RAW_MATERIAL_NAMES = {
  grain: 'Grain',
  limestone: 'Limestone',
  iron: 'Iron',
  lead: 'Lead',
  petroleum: 'Petroleum',
  coca: 'Coca Plant',
  mysteriousPlant: 'Mysterious Plant',
  livestock: 'Livestock',
  fish: 'Fish',
  wood: 'Wood',
  scraps: 'Scraps'
};

function getCompanyRawInputs(c) {
  if (c.recipe?.inputs && c.recipe.inputs.length > 0) {
    return c.recipe.inputs;
  }
  const itemCode = c.itemCode || c.recipe?.id;
  const found = RECIPES.find(r => r.id === itemCode);
  if (found?.inputs && found.inputs.length > 0) {
    return found.inputs;
  }
  const fallbackInputs = {
    bread: [{ id: 'grain', qty: 10 }],
    steak: [{ id: 'livestock', qty: 1 }],
    cookedFish: [{ id: 'fish', qty: 1 }],
    concrete: [{ id: 'limestone', qty: 10 }],
    steel: [{ id: 'iron', qty: 10 }],
    oil: [{ id: 'petroleum', qty: 1 }],
    lightAmmo: [{ id: 'lead', qty: 1 }],
    smallAmmo: [{ id: 'lead', qty: 1 }],
    ammo: [{ id: 'lead', qty: 4 }],
    mediumAmmo: [{ id: 'lead', qty: 4 }],
    heavyAmmo: [{ id: 'lead', qty: 16 }],
    pill: [{ id: 'coca', qty: 200 }],
    cocain: [{ id: 'coca', qty: 200 }],
    paper: [{ id: 'wood', qty: 1 }]
  };
  return fallbackInputs[itemCode] || [];
}

function getRawMaterialPrice(rawId, prices = {}) {
  if (typeof prices[rawId] === 'number' && prices[rawId] > 0) return prices[rawId];
  if (rawId === 'coca' && typeof prices.mysteriousPlant === 'number' && prices.mysteriousPlant > 0) return prices.mysteriousPlant;
  if (rawId === 'mysteriousPlant' && typeof prices.coca === 'number' && prices.coca > 0) return prices.coca;
  const fallbacks = {
    iron: 0.088,
    limestone: 0.089,
    grain: 0.055,
    livestock: 2.10,
    fish: 3.73,
    lead: 0.11,
    petroleum: 0.089,
    wood: 0.10,
    scraps: 0.05,
    coca: 0.081,
    mysteriousPlant: 0.081
  };
  return fallbacks[rawId] || 0.10;
}

const METRIC_TABS = [
  { id: 'valuation', label: 'Portfolio Valuation' },
  { id: 'revenue', label: 'Base Revenue' },
  { id: 'rawCosts', label: 'Raw Costs' },
  { id: 'rawSupply', label: 'Raw Material Supply' },
  { id: 'salaries', label: 'Base Salaries' },
  { id: 'profit', label: 'Base Profit' },
  { id: 'production', label: 'Base Production' },
  { id: 'pp', label: 'Enterprise Production' },
  { id: 'staff', label: 'Staff Deployment' },
];

// Each breakdown uses the same colour theme as its summary card in the
// portfolio, so the active section and its highlight always match.
const METRIC_THEMES = {
  valuation: {
    accent: '#f59e0b',
    headerBg: 'bg-gradient-to-r from-amber-100/80 via-amber-50/60 to-white',
    tabsBg: 'bg-amber-50/50',
    bodyBg: 'bg-amber-50/20',
    titleText: 'text-amber-950',
    tabActive: 'bg-amber-100 text-amber-950 font-bold border-amber-400 shadow-xs',
    dotActive: 'bg-amber-500'
  },
  revenue: {
    accent: '#10b981',
    headerBg: 'bg-gradient-to-r from-emerald-100/80 via-emerald-50/60 to-white',
    tabsBg: 'bg-emerald-50/50',
    bodyBg: 'bg-emerald-50/20',
    titleText: 'text-emerald-950',
    tabActive: 'bg-emerald-100 text-emerald-950 font-bold border-emerald-400 shadow-xs',
    dotActive: 'bg-emerald-500'
  },
  rawCosts: {
    accent: '#ef4444',
    headerBg: 'bg-gradient-to-r from-red-100/80 via-red-50/60 to-white',
    tabsBg: 'bg-red-50/50',
    bodyBg: 'bg-red-50/20',
    titleText: 'text-red-950',
    tabActive: 'bg-red-100 text-red-950 font-bold border-red-400 shadow-xs',
    dotActive: 'bg-red-500'
  },
  rawSupply: {
    accent: '#0ea5e9',
    headerBg: 'bg-gradient-to-r from-sky-100/80 via-sky-50/60 to-white',
    tabsBg: 'bg-sky-50/50',
    bodyBg: 'bg-sky-50/20',
    titleText: 'text-sky-950',
    tabActive: 'bg-sky-100 text-sky-950 font-bold border-sky-400 shadow-xs',
    dotActive: 'bg-sky-500'
  },
  salaries: {
    accent: '#f43f5e',
    headerBg: 'bg-gradient-to-r from-rose-100/80 via-rose-50/60 to-white',
    tabsBg: 'bg-rose-50/50',
    bodyBg: 'bg-rose-50/20',
    titleText: 'text-rose-950',
    tabActive: 'bg-rose-100 text-rose-950 font-bold border-rose-400 shadow-xs',
    dotActive: 'bg-rose-500'
  },
  profit: {
    accent: '#14b8a6',
    headerBg: 'bg-gradient-to-r from-teal-100/80 via-teal-50/60 to-white',
    tabsBg: 'bg-teal-50/50',
    bodyBg: 'bg-teal-50/20',
    titleText: 'text-teal-950',
    tabActive: 'bg-teal-100 text-teal-950 font-bold border-teal-400 shadow-xs',
    dotActive: 'bg-teal-500'
  },
  production: {
    accent: '#3b82f6',
    headerBg: 'bg-gradient-to-r from-blue-100/80 via-blue-50/60 to-white',
    tabsBg: 'bg-blue-50/50',
    bodyBg: 'bg-blue-50/20',
    titleText: 'text-blue-950',
    tabActive: 'bg-blue-100 text-blue-950 font-bold border-blue-400 shadow-xs',
    dotActive: 'bg-blue-500'
  },
  pp: {
    accent: '#f97316',
    headerBg: 'bg-gradient-to-r from-orange-100/80 via-orange-50/60 to-white',
    tabsBg: 'bg-orange-50/50',
    bodyBg: 'bg-orange-50/20',
    titleText: 'text-orange-950',
    tabActive: 'bg-orange-100 text-orange-950 font-bold border-orange-400 shadow-xs',
    dotActive: 'bg-orange-500'
  },
  staff: {
    accent: '#8b5cf6',
    headerBg: 'bg-gradient-to-r from-violet-100/80 via-violet-50/60 to-white',
    tabsBg: 'bg-violet-50/50',
    bodyBg: 'bg-violet-50/20',
    titleText: 'text-violet-950',
    tabActive: 'bg-violet-100 text-violet-950 font-bold border-violet-400 shadow-xs',
    dotActive: 'bg-violet-500'
  }
};

export default function MetricBreakdownModal({
  isOpen = false,
  activeMetric = 'valuation',
  onClose,
  onChangeMetric,
  companies = [],
  marketOverview = {},
  user = null,
  wealth = {},
  ownerLabor = {},
  hourlyStats = {},
  liveTotalNetWorth = 0,
  liveFacilitiesVal = 0,
  liveItemsVal = 0,
  liquidMoneyVal = 0,
  equipmentVal = 0,
  weaponsVal = 0,
  managementLevel = 0,
  maxHiringSlots = 4,
  prices = {},
  priceChanges24h = {},
  ppMoney = {},
  onSelectCompany
}) {
  // Interactive Employee Math Audit expansion & modal state
  const [expandedWorkerId, setExpandedWorkerId] = useState(null);
  const [inspectedWorker, setInspectedWorker] = useState(null);
  const [expandedProfitCompanyId, setExpandedProfitCompanyId] = useState(null);

  // Handle ESC key to close modal
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Lock body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  // Enriched flat list of all hired workers
  const allWorkers = useMemo(() => {
    const list = [];
    companies.forEach(comp => {
      const compBonus = typeof comp.totalBonusPct === 'number'
        ? comp.totalBonusPct
        : (typeof comp.productionBonus === 'number'
            ? comp.productionBonus
            : (typeof comp.productionBonusData?.total === 'number' ? comp.productionBonusData.total : 0));
      const workers = comp.workersList || comp.workers || comp.employees || [];
      const disabled = isCompanyDisabled(comp);
      workers.forEach((w, wIdx) => {
        const hourlyOutputPp = typeof w.hourlyOutputPp === 'number'
          ? w.hourlyOutputPp
          : (typeof w.estimate?.production === 'number' ? w.estimate.production : (w.dailyOutputPp ? w.dailyOutputPp / 24 : 0));

        const hourlyWage = typeof w.hourlyWage === 'number'
          ? w.hourlyWage
          : (typeof w.wage === 'number'
              ? w.wage
              : (typeof w.salary === 'number'
                  ? w.salary
                  : (typeof w.estimate?.wage === 'number' ? w.estimate.wage : 0)));

        const dailyProducedPp = typeof w.dailyOutputPp === 'number'
          ? w.dailyOutputPp
          : Number((hourlyOutputPp * 24).toFixed(2));

        const dailyWage = typeof w.dailyWage === 'number'
          ? w.dailyWage
          : Number((hourlyWage * 24).toFixed(3));

        const workerRate = getWorkerRatePerPp(w, comp, ppMoney);
        const dailyProductionValue = typeof w.dailyProductionValue === 'number'
          ? w.dailyProductionValue
          : Number((dailyProducedPp * workerRate).toFixed(3));

        const dailyProfit = typeof w.dailyProfit === 'number'
          ? w.dailyProfit
          : Number((dailyProductionValue - dailyWage).toFixed(3));

        const recipe = comp.recipe || { pp: 1, name: comp.itemCode || 'Product' };
        const spotPrice = comp.spotPrice || prices[comp.itemCode] || 1.0;
        const unitsProduced = recipe.pp > 0 ? (dailyProducedPp / recipe.pp) : 0;
        const grossValue = dailyProductionValue;
        const rawExpense = 0;
        const netContribution = dailyProfit;

        list.push({
          ...w,
          id: w.id || w._id || `emp-${comp.id || comp._id}-${wIdx}`,
          name: w.name || w.username || `AI Employee #${wIdx + 1}`,
          username: w.username || w.name || `AI Employee #${wIdx + 1}`,
          companyId: comp.id || comp._id,
          companyName: comp.name,
          companyItemCode: comp.itemCode,
          companyTotalBonusPct: compBonus,
          company: comp,
          companyDisabled: disabled || Boolean(w.companyDisabled || w._raw?.companyDisabled),
          isCompanyDisabled: disabled || Boolean(w.isCompanyDisabled || w._raw?.companyDisabled),
          isRaw: comp.isRaw,
          recipe,
          spotPrice,
          baseRawCostPerUnit: 0,
          hourlyOutputPp,
          hourlyWage,
          wage: hourlyWage,
          salary: hourlyWage,
          wageRate: hourlyWage,
          netWageRate: hourlyWage,
          dailyOutputPp: dailyProducedPp,
          producedDailyPp: dailyProducedPp,
          dailyPp: dailyProducedPp,
          dailyWage,
          grossDailyWage: dailyWage,
          netDailyWage: dailyWage,
          dailyTax: 0,
          dailyProductionValue,
          dailyProfit,
          unitsProduced,
          grossValue,
          rawExpense,
          netContribution
        });
      });
    });
    return list;
  }, [companies, prices, ppMoney]);

  // Flat list of all hired managers
  const allManagers = useMemo(() => {
    const list = [];
    companies.forEach(comp => {
      const disabled = isCompanyDisabled(comp);
      if (comp.manager || comp.hasManager || (typeof comp.managerPay === 'number' && comp.managerPay > 0)) {
        const m = comp.manager || {};
        const hourlyWage = typeof m.hourlyWage === 'number'
          ? m.hourlyWage
          : (typeof comp.managerPay === 'number' && comp.managerPay > 0 ? comp.managerPay / 24 : 0);
        const dailyWage = typeof m.dailyWage === 'number'
          ? m.dailyWage
          : (typeof comp.managerPay === 'number' ? comp.managerPay : (hourlyWage * 24));
        list.push({
          id: m.id || `mgr-${comp.id || comp._id}`,
          companyId: comp.id || comp._id,
          companyName: comp.name || 'Company',
          itemCode: comp.itemCode,
          company: comp,
          companyDisabled: disabled,
          isCompanyDisabled: disabled,
          isRaw: comp.isRaw,
          managementLevel: m.managementLevel || 1,
          productionBonusPercent: m.productionBonusPercent || 0,
          hourlyWage,
          dailyWage,
          isInactive: !!m.isInactive
        });
      }
    });
    return list;
  }, [companies]);

  // Active employees & managers strictly excluding disabled facilities
  const activeWorkers = useMemo(() => {
    return allWorkers.filter(w => !isCompanyDisabled(w.company) && !w.companyDisabled && !w.isCompanyDisabled);
  }, [allWorkers]);

  const activeManagers = useMemo(() => {
    return allManagers.filter(m => !isCompanyDisabled(m.company) && !m.companyDisabled && !m.isCompanyDisabled);
  }, [allManagers]);

  // Steel and Concrete Capital Influence Math
  const constructionMetrics = useMemo(() => {
    const steelPrice = prices.steel || 1.725;
    const concretePrice = prices.concrete || 1.703;
    const steelChange24h = priceChanges24h.steel || {};
    const concreteChange24h = priceChanges24h.concrete || {};

    // Support both changePct (from wareraApi) and changePercent with finite fallbacks
    const rawSteelPct = steelChange24h.changePct ?? steelChange24h.changePercent ?? 0;
    const rawSteelDiff = steelChange24h.changeDiff ?? 0;
    const steel1hPct = Number.isFinite(rawSteelPct) ? Number((rawSteelPct / 24).toFixed(2)) : 0;
    const steel1hDiff = Number.isFinite(rawSteelDiff) ? Number((rawSteelDiff / 24).toFixed(4)) : 0;

    const rawConcretePct = concreteChange24h.changePct ?? concreteChange24h.changePercent ?? 0;
    const rawConcreteDiff = concreteChange24h.changeDiff ?? 0;
    const concrete1hPct = Number.isFinite(rawConcretePct) ? Number((rawConcretePct / 24).toFixed(2)) : 0;
    const concrete1hDiff = Number.isFinite(rawConcreteDiff) ? Number((rawConcreteDiff / 24).toFixed(4)) : 0;

    // Total physical capital invested across all companies
    let totalConcreteInvested = 0;
    let totalSteelInvested = 0;

    companies.forEach(c => {
      totalConcreteInvested += (c.concreteInvested || 200);
      const engineSteel = c.engineTier?.steel || 0;
      const storageSteel = c.storageTier?.steel || 0;
      totalSteelInvested += (engineSteel + storageSteel);
    });

    const totalConcreteValue = totalConcreteInvested * concretePrice;
    const totalSteelValue = totalSteelInvested * steelPrice;

    // 1-hour valuation change driven by commodity price shifts
    const concreteValueChange1h = totalConcreteInvested * concrete1hDiff;
    const steelValueChange1h = totalSteelInvested * steel1hDiff;
    const totalConstructionCapitalChange1h = concreteValueChange1h + steelValueChange1h;

    return {
      steelPrice,
      concretePrice,
      steelChange24h,
      concreteChange24h,
      steel1hDiff,
      steel1hPct,
      concrete1hDiff,
      concrete1hPct,
      totalConcreteInvested,
      totalSteelInvested,
      totalConcreteValue,
      totalSteelValue,
      concreteValueChange1h,
      steelValueChange1h,
      totalConstructionCapitalChange1h
    };
  }, [prices, priceChanges24h, companies]);

  // Rolling 1-Hour breakdown of assets
  const assetValuationBreakdown = useMemo(() => {
    const totalVal = liveTotalNetWorth > 0 ? liveTotalNetWorth : 1;
    const totalDelta1h = hourlyStats.netWorthCoins || 0;

    let facilitiesDelta1h = 0;
    let itemsDelta1h = 0;
    let moneyDelta1h = 0;
    let equipmentDelta1h = 0;
    let weaponsDelta1h = 0;

    if (totalDelta1h !== 0) {
      const facilitiesShare = liveFacilitiesVal / totalVal;
      const itemsShare = liveItemsVal / totalVal;
      const moneyShare = liquidMoneyVal / totalVal;
      const equipShare = equipmentVal / totalVal;

      facilitiesDelta1h = Number((totalDelta1h * facilitiesShare).toFixed(1));
      itemsDelta1h = Number((totalDelta1h * itemsShare).toFixed(1));
      moneyDelta1h = Number((totalDelta1h * moneyShare).toFixed(1));
      equipmentDelta1h = Number((totalDelta1h * equipShare).toFixed(1));
      weaponsDelta1h = Number((totalDelta1h - (facilitiesDelta1h + itemsDelta1h + moneyDelta1h + equipmentDelta1h)).toFixed(1));
    } else {
      const totalCompanyOperatingProfit1h = companies.filter(c => !isCompanyDisabled(c)).reduce((sum, c) => sum + ((c.baseNetProfit || 0) / 24), 0);
      facilitiesDelta1h = Number((totalCompanyOperatingProfit1h + constructionMetrics.totalConstructionCapitalChange1h).toFixed(1));
    }

    return [
      {
        id: 'facilities',
        label: 'Companies',
        description: `${companies.length} active factories & extraction plants`,
        value: liveFacilitiesVal,
        change1h: facilitiesDelta1h,
        change1hPct: liveFacilitiesVal > 0 ? (facilitiesDelta1h / liveFacilitiesVal) * 100 : 0,
        sharePct: (liveFacilitiesVal / totalVal) * 100
      },
      {
        id: 'items',
        label: 'Items',
        description: 'Warehouse raw materials & manufactured commodities',
        value: liveItemsVal,
        change1h: itemsDelta1h,
        change1hPct: liveItemsVal > 0 ? (itemsDelta1h / liveItemsVal) * 100 : 0,
        sharePct: (liveItemsVal / totalVal) * 100
      },
      {
        id: 'money',
        label: 'Cash',
        description: 'Available cash balance in game BTC',
        value: liquidMoneyVal,
        change1h: moneyDelta1h,
        change1hPct: liquidMoneyVal > 0 ? (moneyDelta1h / liquidMoneyVal) * 100 : 0,
        sharePct: (liquidMoneyVal / totalVal) * 100
      },
      {
        id: 'equipment',
        label: 'Equipment',
        description: 'Helmets, armor, shields & defense gear',
        value: equipmentVal,
        change1h: equipmentDelta1h,
        change1hPct: equipmentVal > 0 ? (equipmentDelta1h / equipmentVal) * 100 : 0,
        sharePct: (equipmentVal / totalVal) * 100
      },
      {
        id: 'weapons',
        label: 'Weapons',
        description: 'Equipped & stored military weaponry',
        value: weaponsVal,
        change1h: weaponsDelta1h,
        change1hPct: weaponsVal > 0 ? (weaponsDelta1h / weaponsVal) * 100 : 0,
        sharePct: (weaponsVal / totalVal) * 100
      }
    ];
  }, [
    liveTotalNetWorth, 
    liveFacilitiesVal, 
    liveItemsVal, 
    liquidMoneyVal, 
    equipmentVal, 
    weaponsVal, 
    companies, 
    hourlyStats,
    constructionMetrics
  ]);

  // Manufacturing companies raw material expenses breakdown
  const rawCostsBreakdown = useMemo(() => {
    const items = [];
    let totalDailyExpense = 0;
    let totalRawUnits = 0;

    companies.forEach(c => {
      const isRaw = c.isRaw === true || c.recipe?.type === 'raw';
      const inputs = getCompanyRawInputs(c);
      const disabled = isCompanyDisabled(c);
      if (isRaw || inputs.length === 0) return; // Do not list raw companies

      const unitsProduced = c.baseUnits !== undefined ? c.baseUnits : (c.unitsPerDay || 0);
      const theme = getCompanyTheme(c);

      inputs.forEach((inp, inpIdx) => {
        const qtyPerUnit = inp.qty || 1;
        const rawUnitsNeeded = unitsProduced * qtyPerUnit;
        const rawPrice = getRawMaterialPrice(inp.id, prices);
        const dailyRawCost = rawUnitsNeeded * rawPrice;

        // Sum operational ability across active companies only
        if (!disabled) {
          totalDailyExpense += dailyRawCost;
          totalRawUnits += rawUnitsNeeded;
        }

        items.push({
          companyId: c.id || c._id,
          companyName: c.name,
          disabled,
          theme,
          itemCode: c.itemCode,
          outputName: c.recipe?.name || c.itemCode,
          unitsProduced,
          rawId: inp.id,
          rawName: RAW_MATERIAL_NAMES[inp.id] || inp.id,
          qtyPerUnit,
          rawUnitsNeeded,
          rawPrice,
          dailyRawCost
        });
      });
    });

    return {
      items,
      totalDailyExpense,
      totalRawUnits,
      mfgCount: new Set(items.filter(i => !i.disabled).map(i => i.companyId)).size
    };
  }, [companies, prices]);

  // Exhaustive Raw Material Supply, Demand, Deficit & Bottleneck Analysis
  const rawSupplyAnalysis = useMemo(() => {
    const rawSupplyMap = {};
    const rawDemandMap = {};

    const ALL_RAW_CODES = [
      'iron',
      'limestone',
      'grain',
      'lead',
      'petroleum',
      'wood',
      'fish',
      'livestock',
      'coca',
      'mysteriousPlant',
      'scraps'
    ];

    ALL_RAW_CODES.forEach(code => {
      rawSupplyMap[code] = { totalUnits: 0, facilities: [] };
      rawDemandMap[code] = { totalUnits: 0, consumers: [] };
    });

    // 1. Gather all raw material supply from player's active extraction facilities (excluding disabled)
    companies.forEach(c => {
      if (isCompanyDisabled(c)) return;
      const isRaw = c.isRaw === true || c.recipe?.type === 'raw' || ALL_RAW_CODES.includes(c.itemCode);
      const units = c.baseUnits !== undefined ? c.baseUnits : (c.unitsPerDay || 0);

      if (isRaw) {
        const rawCode = c.itemCode;
        if (!rawSupplyMap[rawCode]) {
          rawSupplyMap[rawCode] = { totalUnits: 0, facilities: [] };
        }
        rawSupplyMap[rawCode].totalUnits += units;
        rawSupplyMap[rawCode].facilities.push({
          id: c.id || c._id,
          name: c.name,
          units,
          itemCode: c.itemCode,
          theme: getCompanyTheme(c)
        });
      }
    });

    // 2. Gather all raw material demand from player's active manufacturing facilities (excluding disabled)
    companies.forEach(c => {
      if (isCompanyDisabled(c)) return;
      const isRaw = c.isRaw === true || c.recipe?.type === 'raw';
      const inputs = getCompanyRawInputs(c);
      if (isRaw || inputs.length === 0) return;

      const finishedUnits = c.baseUnits !== undefined ? c.baseUnits : (c.unitsPerDay || 0);
      const finishedSpotPrice = c.spotPrice || prices[c.itemCode] || 1.0;
      const theme = getCompanyTheme(c);

      inputs.forEach(inp => {
        const rawCode = inp.id;
        const qtyPerUnit = inp.qty || 1;
        const rawNeeded = finishedUnits * qtyPerUnit;

        if (!rawDemandMap[rawCode]) {
          rawDemandMap[rawCode] = { totalUnits: 0, consumers: [] };
        }
        rawDemandMap[rawCode].totalUnits += rawNeeded;
        rawDemandMap[rawCode].consumers.push({
          companyId: c.id || c._id,
          companyName: c.name,
          theme,
          finishedCode: c.itemCode,
          finishedName: c.recipe?.name || c.itemCode,
          finishedUnits,
          finishedSpotPrice,
          qtyPerUnit,
          rawNeeded
        });
      });
    });

    // 3. Balance and Deficit calculations per commodity
    const commodityRows = [];
    let totalDeficitCostDaily = 0;
    let totalSurplusValueDaily = 0;
    let totalLostRevenueDaily = 0;
    let totalNetValueAddLostDaily = 0;
    let totalDemandUnitsAll = 0;
    let totalCoveredUnitsAll = 0;

    const activeRawCodes = ALL_RAW_CODES.filter(code => {
      const s = rawSupplyMap[code]?.totalUnits || 0;
      const d = rawDemandMap[code]?.totalUnits || 0;
      return s > 0 || d > 0;
    });

    activeRawCodes.forEach(rawCode => {
      const supply = rawSupplyMap[rawCode]?.totalUnits || 0;
      const demand = rawDemandMap[rawCode]?.totalUnits || 0;
      const balance = supply - demand;
      const isDeficit = balance < -0.001;
      const isSurplus = balance > 0.001;
      const isBalanced = Math.abs(balance) <= 0.001;

      const deficitUnits = isDeficit ? Math.abs(balance) : 0;
      const surplusUnits = isSurplus ? balance : 0;
      const rawPrice = getRawMaterialPrice(rawCode, prices);
      const deficitCost = deficitUnits * rawPrice;
      const surplusValue = surplusUnits * rawPrice;

      const coveragePct = demand > 0 ? Math.min(100, (supply / demand) * 100) : (supply > 0 ? 100 : 0);
      const coveredUnits = Math.min(supply, demand);

      totalDemandUnitsAll += demand;
      totalCoveredUnitsAll += coveredUnits;
      totalDeficitCostDaily += deficitCost;
      totalSurplusValueDaily += surplusValue;

      // Downstream Finished Goods Bottleneck Analysis
      const consumers = rawDemandMap[rawCode]?.consumers || [];
      let bottleneckFinishedName = '—';
      let unproducedFinishedUnits = 0;
      let lostRevenue = 0;

      if (consumers.length > 0 && isDeficit) {
        const deficitFraction = demand > 0 ? (deficitUnits / demand) : 0;
        consumers.forEach(consumer => {
          const consumerUnproduced = consumer.finishedUnits * deficitFraction;
          const consumerLostRev = consumerUnproduced * consumer.finishedSpotPrice;
          unproducedFinishedUnits += consumerUnproduced;
          lostRevenue += consumerLostRev;
        });
        bottleneckFinishedName = consumers.map(c => c.finishedName).filter((v, i, a) => a.indexOf(v) === i).join(', ');
      } else if (consumers.length > 0) {
        bottleneckFinishedName = consumers.map(c => c.finishedName).filter((v, i, a) => a.indexOf(v) === i).join(', ');
      }

      const netValueAddLost = Math.max(0, lostRevenue - deficitCost);
      totalLostRevenueDaily += lostRevenue;
      totalNetValueAddLostDaily += netValueAddLost;

      commodityRows.push({
        rawCode,
        rawName: RAW_MATERIAL_NAMES[rawCode] || rawCode,
        rawPrice,
        supply,
        demand,
        balance,
        isDeficit,
        isSurplus,
        isBalanced,
        deficitUnits,
        surplusUnits,
        deficitCost,
        surplusValue,
        coveragePct,
        consumers,
        producers: rawSupplyMap[rawCode]?.facilities || [],
        bottleneckFinishedName,
        unproducedFinishedUnits,
        lostRevenue,
        netValueAddLost,
        roiOfProcurement: deficitCost > 0 ? (netValueAddLost / deficitCost) * 100 : 0
      });
    });

    commodityRows.sort((a, b) => {
      if (a.isDeficit && !b.isDeficit) return -1;
      if (!a.isDeficit && b.isDeficit) return 1;
      if (a.isDeficit && b.isDeficit) return b.deficitCost - a.deficitCost;
      return b.surplusValue - a.surplusValue;
    });

    const overallSelfSufficiencyPct = totalDemandUnitsAll > 0 
      ? (totalCoveredUnitsAll / totalDemandUnitsAll) * 100 
      : 100;

    const deficitCount = commodityRows.filter(r => r.isDeficit).length;
    const surplusCount = commodityRows.filter(r => r.isSurplus).length;
    const balancedCount = commodityRows.filter(r => r.isBalanced).length;

    return {
      commodityRows,
      totalDeficitCostDaily,
      totalSurplusValueDaily,
      totalLostRevenueDaily,
      totalNetValueAddLostDaily,
      totalDemandUnitsAll,
      totalCoveredUnitsAll,
      overallSelfSufficiencyPct,
      deficitCount,
      surplusCount,
      balancedCount
    };
  }, [companies, prices]);

  const bodyScrollRef = useRef(null);

  useEffect(() => {
    if (isOpen && bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  }, [isOpen, activeMetric]);

  if (!isOpen) return null;

  const metricTheme = METRIC_THEMES[activeMetric] || METRIC_THEMES.valuation;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-xs transition-opacity animate-fade-in font-sans">
      {/* Click outside backdrop */}
      <div 
        className="fixed inset-0" 
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Modal Container (Clean, White, Structured) */}
      <div className="relative w-full max-w-5xl max-h-[92vh] bg-white border border-slate-300 shadow-2xl flex flex-col z-10 overflow-hidden text-slate-900">
        
        {/* Section theme accent line */}
        <div
          className="h-1.5 w-full shrink-0"
          style={{ background: `linear-gradient(90deg, ${metricTheme.accent}, transparent)` }}
        />

        <button
          onClick={onClose}
          className="absolute right-3 top-3 z-20 p-1.5 rounded-lg bg-white/90 border border-slate-200 text-slate-700 hover:text-slate-900 hover:bg-white transition-colors cursor-pointer shadow-xs"
          title="Close breakdown (Esc)"
        >
          <X className="w-5 h-5" strokeWidth={2.5} />
        </button>

        {/* Modal Metric Tabs Selector themed to the active card */}
        <div className={`px-4 pt-3 pb-3 pr-12 border-b border-slate-200 ${metricTheme.tabsBg}`}>
          <div className="flex flex-wrap items-center justify-center gap-2 text-sm font-mono">
            {METRIC_TABS.map(tab => {
              const isActive = tab.id === activeMetric;
              return (
                <button
                  key={tab.id}
                  onClick={() => onChangeMetric(tab.id)}
                  className={`px-4 py-2 whitespace-nowrap transition-colors cursor-pointer border rounded ${
                    isActive
                      ? metricTheme.tabActive
                      : 'bg-white text-slate-700 hover:text-slate-900 hover:bg-slate-100 border-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center justify-center gap-1.5 mt-2">
            {METRIC_TABS.map(tab => (
              <span
                key={tab.id}
                className={`w-1.5 h-1.5 rounded-full ${tab.id === activeMetric ? metricTheme.dotActive : 'bg-slate-300'}`}
              />
            ))}
          </div>
        </div>

        {/* Modal Body / Scrollable Content Area */}
        <div ref={bodyScrollRef} className={`flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 ${metricTheme.bodyBg}`}>

          {/* 1. PORTFOLIO VALUATION BREAKDOWN */}
          {activeMetric === 'valuation' && (
            <div className="space-y-4">
              {/* Summary Card */}
              <div className="bg-white p-4 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">
                    Total Portfolio Valuation
                  </div>
                  <div className="text-2xl sm:text-3xl font-black font-mono text-emerald-500">
                    {liveTotalNetWorth.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                    <span className="text-xs font-normal text-slate-500 ml-1.5">BTC</span>
                  </div>
                </div>

              </div>

              {/* Construction */}
              <div className="bg-white border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200">
                  <span className="text-xs font-bold font-mono text-slate-700 uppercase">Construction</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-600">
                        <th className="py-2.5 px-4 font-bold">Item</th>
                        <th className="py-2.5 px-3 font-bold text-right">Quantity</th>
                        <th className="py-2.5 px-3 font-bold text-right">Price</th>
                        <th className="py-2.5 px-3 font-bold text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono">
                      <tr>
                        <td className="py-2.5 px-4 font-bold text-slate-900">Steel</td>
                        <td className="py-2.5 px-3 text-right">{constructionMetrics.totalSteelInvested.toLocaleString()} units</td>
                        <td className="py-2.5 px-3 text-right text-emerald-500">{constructionMetrics.steelPrice.toFixed(3)} BTC</td>
                        <td className="py-2.5 px-3 text-right font-black text-emerald-500">{constructionMetrics.totalSteelValue.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} BTC</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 px-4 font-bold text-slate-900">Concrete</td>
                        <td className="py-2.5 px-3 text-right">{constructionMetrics.totalConcreteInvested.toLocaleString()} units</td>
                        <td className="py-2.5 px-3 text-right text-emerald-500">{constructionMetrics.concretePrice.toFixed(3)} BTC</td>
                        <td className="py-2.5 px-3 text-right font-black text-emerald-500">{constructionMetrics.totalConcreteValue.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} BTC</td>
                      </tr>
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-300 bg-slate-50 font-mono font-black text-slate-900">
                        <td className="py-3 px-4" colSpan={3}>Total Invested</td>
                        <td className="py-3 px-3 text-right text-emerald-500">{(constructionMetrics.totalSteelValue + constructionMetrics.totalConcreteValue).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} BTC</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Asset Valuation Breakdown */}
              <div className="bg-white border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold font-mono text-slate-700 uppercase">
                    Asset Valuation Breakdown
                  </span>

                </div>
                <div className="px-4 py-3 border-b border-slate-200">
                  <div className="flex h-3 overflow-hidden rounded bg-slate-100">
                    {assetValuationBreakdown.map(asset => {
                      const colors = { facilities: 'bg-blue-500', items: 'bg-amber-500', money: 'bg-emerald-500', equipment: 'bg-slate-500', weapons: 'bg-rose-500' };
                      return <div key={asset.id} className={`${colors[asset.id] || 'bg-slate-400'}`} style={{ width: `${asset.sharePct}%` }} title={`${asset.label}: ${asset.sharePct.toFixed(1)}%`} />;
                    })}
                  </div>
                  <div className="flex flex-wrap gap-3 mt-2 text-[10px] font-mono text-slate-600">
                    {assetValuationBreakdown.map(asset => {
                      const colors = { facilities: 'bg-blue-500', items: 'bg-amber-500', money: 'bg-emerald-500', equipment: 'bg-slate-500', weapons: 'bg-rose-500' };
                      return (
                        <span key={asset.id} className="flex items-center gap-1">
                          <span className={`w-2 h-2 rounded-sm ${colors[asset.id] || 'bg-slate-400'}`} />
                          {asset.label}
                        </span>
                      );
                    })}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-600">
                        <th className="py-2.5 px-4 font-bold">Asset Category</th>
                        <th className="py-2.5 px-3 font-bold text-right">Current Value</th>
                        <th className="py-2.5 px-4 font-bold text-right">Share of Portfolio</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono">
                      {assetValuationBreakdown.map(asset => (
                        <tr key={asset.id} className="hover:bg-slate-50 transition-colors">
                          <td className="py-3 px-4 font-bold text-slate-900 font-sans flex items-center gap-2">
                            <span className={`w-2.5 h-2.5 rounded-sm ${
                              asset.id === 'facilities' ? 'bg-blue-500' :
                              asset.id === 'items' ? 'bg-amber-500' :
                              asset.id === 'money' ? 'bg-emerald-500' :
                              asset.id === 'equipment' ? 'bg-slate-500' :
                              'bg-rose-500'
                            }`} />
                            {asset.label}
                          </td>
                          <td className="py-3 px-3 text-right font-black text-emerald-500">
                            {asset.value.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} BTC
                          </td>
                          <td className="py-3 px-4 text-right font-bold text-slate-800">
                            {asset.sharePct.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-300 bg-slate-50 font-mono font-black text-slate-900">
                        <td className="py-3 px-4">
                          PORTFOLIO VALUATION TOTAL
                        </td>
                        <td className="py-3 px-3 text-right text-emerald-500 font-black text-sm">
                          {liveTotalNetWorth.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} BTC
                        </td>
                        <td className="py-3 px-4 text-right">
                          100.0%
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 2. BASE DAILY REVENUE BREAKDOWN */}
          {activeMetric === 'revenue' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Total Base Daily Revenue</div>
                  <div className={`text-2xl font-black font-mono mt-1 ${
                    marketOverview.totalBaseGrossRevenue > 0 ? 'text-emerald-600' : marketOverview.totalBaseGrossRevenue < 0 ? 'text-red-600' : 'text-blue-600'
                  }`}>
                    {marketOverview.totalBaseGrossRevenue > 0 ? '+' : ''}{marketOverview.totalBaseGrossRevenue.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} BTC/day
                  </div>
                </div>
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Total Daily Output Units</div>
                  <div className="text-2xl font-black font-mono text-slate-900 mt-1">{marketOverview.totalBaseDailyUnits.toFixed(1)} units/day</div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold font-mono text-slate-700 uppercase">
                    Revenue Per Company
                  </span>

                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-600">
                        <th className="py-2.5 px-4 font-bold">Company</th>
                        <th className="py-2.5 px-3 font-bold">Commodity</th>
                        <th className="py-2.5 px-3 font-bold text-right">Spot Price (BTC)</th>
                        <th className="py-2.5 px-3 font-bold text-right">Base Output</th>
                        <th className="py-2.5 px-3 font-bold text-right">Gross Daily Revenue (/day)</th>
                        <th className="py-2.5 px-4 font-bold text-right">Revenue Share</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono">
                      {companies.map(c => {
                        const theme = getCompanyTheme(c);
                        const disabled = isCompanyDisabled(c);
                        const spotPrice = c.spotPrice || prices[c.itemCode] || 1.0;
                        const units = disabled ? 0 : (c.baseUnits || 0);
                        const grossRev = disabled ? 0 : (c.grossRevenue || (units * spotPrice));
                        // Operational revenue share excludes disabled facilities
                        const sharePct = !disabled && marketOverview.totalBaseGrossRevenue > 0 ? (grossRev / marketOverview.totalBaseGrossRevenue) * 100 : 0;
                        const revColor = grossRev > 0 ? 'text-emerald-600' : grossRev < 0 ? 'text-red-600' : 'text-blue-600';
                        return (
                          <tr key={c.id || c._id} className={`transition-colors ${disabled ? 'opacity-60 saturate-40 bg-slate-100/90 text-slate-500 shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)]' : theme.rowGradient}`}>
                            <td className="py-2.5 px-4 font-bold text-slate-900 font-sans">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {disabled && <span className="text-xs shrink-0 select-none" title="Company Disabled">💔</span>}
                                <span>{c.name}</span>
                                {disabled && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-slate-200 border border-slate-300 text-slate-800 text-[9px] font-mono font-bold uppercase rounded shrink-0 shadow-2xs" title="Company Disabled">
                                    <span>💔</span>
                                    <span>Disabled</span>
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold shadow-xs ${theme.pillTag}`}>
                                {c.recipe?.name || c.itemCode}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right text-emerald-500">
                              {spotPrice.toFixed(3)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-slate-800">
                              {disabled ? '0.0 /day' : `${units.toFixed(1)} /day`}
                            </td>
                            <td className={`py-2.5 px-3 text-right font-black ${revColor}`}>
                              {disabled ? '0.0' : (grossRev > 0 ? `+${grossRev.toFixed(1)}` : grossRev < 0 ? grossRev.toFixed(1) : '0.0')}
                            </td>
                            <td className="py-2.5 px-4 text-right font-bold text-slate-800">
                              {disabled ? (
                                <span className="text-slate-400 font-mono text-[11px]" title="Disabled company excluded from operational revenue share">0.0%</span>
                              ) : (
                                `${sharePct.toFixed(1)}%`
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-300 bg-slate-50 font-mono font-black text-slate-900">
                        <td className="py-3 px-4" colSpan={3}>
                          TOTAL BASE DAILY REVENUE
                        </td>
                        <td className="py-3 px-3 text-right text-slate-800">
                          {marketOverview.totalBaseDailyUnits.toFixed(1)} /day
                        </td>
                        <td className={`py-3 px-3 text-right text-sm ${
                          marketOverview.totalBaseGrossRevenue > 0 ? 'text-emerald-600' : marketOverview.totalBaseGrossRevenue < 0 ? 'text-red-600' : 'text-blue-600'
                        }`}>
                          {marketOverview.totalBaseGrossRevenue > 0 ? '+' : ''}{marketOverview.totalBaseGrossRevenue.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                        </td>
                        <td className="py-3 px-4 text-right">
                          100.0%
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Revenue by product visual + table */}
              <div className="bg-white border border-slate-200 p-4 space-y-3">
                <div className="text-xs font-bold font-mono text-slate-700 uppercase">Revenue By Product</div>
                {(() => {
                  const map = {};
                  companies.forEach(c => {
                    if (isCompanyDisabled(c)) return;
                    const key = c.recipe?.name || c.itemCode;
                    const spot = c.spotPrice || prices[c.itemCode] || 1.0;
                    const units = c.baseUnits || 0;
                    const rev = c.grossRevenue || (units * spot);
                    if (!map[key]) map[key] = { name: key, spot, units: 0, rev: 0 };
                    map[key].units += units;
                    map[key].rev += rev;
                    map[key].spot = spot;
                  });
                  const rows = Object.values(map);
                  const total = rows.reduce((s,r)=>s+r.rev,0) || 1;
                  const colors = ['bg-blue-500','bg-amber-500','bg-emerald-500','bg-slate-500','bg-rose-500','bg-purple-500'];
                  return (
                    <>
                      <div className="flex h-3 overflow-hidden rounded bg-slate-100">
                        {rows.map((r,i) => (
                          <div key={r.name} className={colors[i % colors.length]} style={{ width: `${(r.rev/total)*100}%` }} title={`${r.name}: ${((r.rev/total)*100).toFixed(1)}%`} />
                        ))}
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-600">
                              <th className="py-2.5 px-4 font-bold">Product</th>
                              <th className="py-2.5 px-3 font-bold text-right">Spot Price</th>
                              <th className="py-2.5 px-3 font-bold text-right">Units / Day</th>
                              <th className="py-2.5 px-3 font-bold text-right">Revenue</th>
                              <th className="py-2.5 px-4 font-bold text-right">Share</th>
                            </tr>
                          </thead>
                          <tbody className="font-mono">
                            {rows.map((r,i) => (
                              <tr key={r.name} className="hover:bg-slate-50">
                                <td className="py-2.5 px-4 font-bold text-slate-900 flex items-center gap-2">
                                  <span className={`w-2 h-2 rounded-sm ${colors[i % colors.length]}`} />
                                  {r.name}
                                </td>
                                <td className="py-2.5 px-3 text-right text-emerald-500">{r.spot.toFixed(3)}</td>
                                <td className="py-2.5 px-3 text-right text-slate-800">{r.units.toFixed(1)}</td>
                                <td className="py-2.5 px-3 text-right font-black text-emerald-600">{r.rev.toFixed(1)}</td>
                                <td className="py-2.5 px-4 text-right font-bold text-slate-800">{((r.rev/total)*100).toFixed(1)}%</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {/* 3. RAW MATERIAL COSTS BREAKDOWN */}
          {activeMetric === 'rawCosts' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Manufacturing Facilities</div>
                  <div className="text-2xl font-black font-mono text-slate-900 mt-1">{rawCostsBreakdown.mfgCount}</div>
                </div>
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Total Raw Materials Needed</div>
                  <div className="text-2xl font-black font-mono text-slate-900 mt-1">{rawCostsBreakdown.totalRawUnits.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} units/d</div>
                </div>
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Total Cost</div>
                  <div className="text-2xl font-black font-mono text-red-500 mt-1">-{rawCostsBreakdown.totalDailyExpense.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} BTC/day</div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold font-mono text-slate-700 uppercase">
                    Raw Material Expense Per Facility
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">
                    Manufacturing facilities only ({rawCostsBreakdown.items.length} active streams)
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-600">
                        <th className="py-2.5 px-4 font-bold">Company</th>
                        <th className="py-2.5 px-3 font-bold">Output Good</th>
                        <th className="py-2.5 px-3 font-bold text-right">Units / Day</th>
                        <th className="py-2.5 px-3 font-bold">Raw Material Needed</th>
                        <th className="py-2.5 px-3 font-bold text-right">Raw Units Needed</th>
                        <th className="py-2.5 px-3 font-bold text-right">Raw Spot Price</th>
                        <th className="py-2.5 px-3 font-bold text-right">Daily Raw Cost</th>
                        <th className="py-2.5 px-4 font-bold text-right">Cost Share</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono">
                      {rawCostsBreakdown.items.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-slate-400 font-sans">
                            No manufacturing facilities with raw material requirements found.
                          </td>
                        </tr>
                      ) : (
                        rawCostsBreakdown.items.map((item, idx) => {
                          const costSharePct = !item.disabled && rawCostsBreakdown.totalDailyExpense > 0
                            ? (item.dailyRawCost / rawCostsBreakdown.totalDailyExpense) * 100
                            : 0;

                          return (
                            <tr key={`${item.companyId}_${item.rawId}_${idx}`} className={`transition-colors ${item.disabled ? 'opacity-60 saturate-40 bg-slate-100/90 text-slate-500 shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)]' : item.theme.rowGradient}`}>
                              <td className="py-2.5 px-4 font-bold text-slate-900 font-sans">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {item.disabled && <span className="text-xs shrink-0 select-none" title="Company Disabled">💔</span>}
                                  <span>{item.companyName}</span>
                                  {item.disabled && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-slate-200 border border-slate-300 text-slate-800 text-[9px] font-mono font-bold uppercase rounded shrink-0 shadow-2xs" title="Company Disabled">
                                      <span>💔</span>
                                      <span>Disabled</span>
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 capitalize text-slate-700">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold ${item.theme.pillTag}`}>
                                  {item.outputName}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold text-slate-800">
                                {item.disabled ? '0.0' : item.unitsProduced.toFixed(1)} <span className="text-[10px] text-slate-400 font-normal">units/d</span>
                              </td>
                              <td className="py-2.5 px-3 capitalize font-bold text-slate-800">
                                {item.rawName} <span className="text-[10px] text-slate-400 font-normal">({item.qtyPerUnit}x/unit)</span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold text-slate-900">
                                {item.disabled ? '0.0' : item.rawUnitsNeeded.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                              </td>
                              <td className="py-2.5 px-3 text-right text-emerald-500">
                                {item.rawPrice.toFixed(3)} BTC
                              </td>
                              <td className="py-2.5 px-3 text-right font-black text-rose-600">
                                {item.disabled ? '0.00 BTC' : `-${item.dailyRawCost.toFixed(2)} BTC`}
                              </td>
                              <td className="py-2.5 px-4 text-right font-bold text-slate-800">
                                {item.disabled ? (
                                  <span className="text-slate-400 font-mono text-[11px]" title="Disabled company excluded from operational cost share">0.0%</span>
                                ) : (
                                  `${costSharePct.toFixed(1)}%`
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-300 bg-slate-50 font-mono font-black text-slate-900">
                        <td className="py-3 px-4" colSpan={4}>
                          TOTAL MANUFACTURING RAW MATERIAL EXPENSE
                        </td>
                        <td className="py-3 px-3 text-right text-slate-900">
                          {rawCostsBreakdown.totalRawUnits.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                        </td>
                        <td className="py-3 px-3 text-right text-slate-400">
                          —
                        </td>
                        <td className={`py-3 px-3 text-right text-sm ${rawCostsBreakdown.totalDailyExpense > 0 ? 'text-red-600' : 'text-blue-500'}`}>
                          {rawCostsBreakdown.totalDailyExpense > 0 
                            ? `-${rawCostsBreakdown.totalDailyExpense.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BTC`
                            : '0.00 BTC'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {rawCostsBreakdown.totalDailyExpense > 0 ? '100.0%' : '0.0%'}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>


            </div>
          )}

          {/* 3B. RAW MATERIAL SUPPLY, DEFICIT & BOTTLENECK ANALYSIS */}
          {activeMetric === 'rawSupply' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Raw Materials Produced / Day</div>
                  <div className="text-2xl font-black font-mono text-purple-600 mt-1">{rawSupplyAnalysis.commodityRows.reduce((s,r)=>s+r.supply,0).toFixed(1)} units/day</div>
                </div>
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Manufactured Products / Day</div>
                  <div className="text-2xl font-black font-mono text-purple-600 mt-1">{companies.filter(c=>!isCompanyDisabled(c)).reduce((s,c)=>s+(c.baseUnits||0),0).toFixed(1)} units/day</div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 p-4 space-y-3">
                <div className="text-xs font-bold font-mono text-slate-700 uppercase">Manufactured vs Raw Materials</div>
                {(() => {
                  const rawProduced = rawSupplyAnalysis.commodityRows.reduce((s,r)=>s+r.supply,0);
                  const rawDemanded = rawSupplyAnalysis.totalDemandUnitsAll;
                  const manufactured = companies.filter(c=>!isCompanyDisabled(c)).reduce((s,c)=>s+(c.baseUnits||0),0);
                  const maxv = Math.max(rawProduced, rawDemanded, manufactured, 1);
                  return (
                    <div className="space-y-2 text-xs font-mono">
                      <div>
                        <div className="flex justify-between text-slate-600 mb-1"><span>Raw materials produced</span><span className="text-purple-600 font-bold">{rawProduced.toFixed(1)} units/day</span></div>
                        <div className="w-full bg-slate-100 h-2"><div className="h-full bg-purple-500" style={{ width: `${(rawProduced/maxv)*100}%` }} /></div>
                      </div>
                      <div>
                        <div className="flex justify-between text-slate-600 mb-1"><span>Raw materials demanded</span><span className="text-slate-800 font-bold">{rawDemanded.toFixed(1)} units/day</span></div>
                        <div className="w-full bg-slate-100 h-2"><div className="h-full bg-slate-400" style={{ width: `${(rawDemanded/maxv)*100}%` }} /></div>
                      </div>
                      <div>
                        <div className="flex justify-between text-slate-600 mb-1"><span>Manufactured products</span><span className="text-purple-600 font-bold">{manufactured.toFixed(1)} units/day</span></div>
                        <div className="w-full bg-slate-100 h-2"><div className="h-full bg-purple-300" style={{ width: `${(manufactured/maxv)*100}%` }} /></div>
                      </div>
                      <div className="text-slate-500 pt-1">Deficit or surplus = raw materials produced - raw materials demanded.</div>
                    </div>
                  );
                })()}
              </div>

              <div className="bg-white border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-bold uppercase text-slate-500">Internal Supply Autarky</span>
                  <span className={`text-[10px] font-bold font-mono px-1.5 py-0.5 rounded ${rawSupplyAnalysis.overallSelfSufficiencyPct >= 100 ? 'bg-emerald-100 text-emerald-800' : rawSupplyAnalysis.overallSelfSufficiencyPct >= 50 ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'}`}>
                    {rawSupplyAnalysis.overallSelfSufficiencyPct >= 100 ? 'Self-Reliant' : 'Dependent'}
                  </span>
                </div>
                <div className="text-xl font-black font-mono text-slate-900">{rawSupplyAnalysis.overallSelfSufficiencyPct.toFixed(1)}%</div>
                <div className="w-full bg-slate-100 h-1.5 overflow-hidden">
                  <div className={`h-full transition-all duration-300 ${rawSupplyAnalysis.overallSelfSufficiencyPct >= 100 ? 'bg-emerald-500' : rawSupplyAnalysis.overallSelfSufficiencyPct >= 50 ? 'bg-amber-500' : 'bg-rose-500'}`} style={{ width: `${Math.min(100, Math.max(0, rawSupplyAnalysis.overallSelfSufficiencyPct))}%` }} />
                </div>
                <div className="text-[10px] text-slate-500 font-mono flex justify-between">
                  <span>{rawSupplyAnalysis.totalCoveredUnitsAll.toFixed(0)} supplied</span>
                  <span>{rawSupplyAnalysis.totalDemandUnitsAll.toFixed(0)} demanded</span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 p-4 space-y-2">
                <div className="text-xs font-bold font-mono text-slate-700 uppercase">Deficit Costs</div>
                <div className="text-xl font-black font-mono text-rose-600">-{rawSupplyAnalysis.totalDeficitCostDaily.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BTC/day</div>
                {rawSupplyAnalysis.commodityRows.filter(r=>r.isDeficit).map(r => (
                  <div key={r.rawCode} className="text-xs font-sans text-slate-600 flex justify-between">
                    <span>{r.rawName}</span>
                    <span className="font-mono text-rose-600">-{r.deficitCost.toFixed(2)} BTC/day</span>
                  </div>
                ))}
              </div>

              {rawSupplyAnalysis.surplusCount > 0 && (
                <div className="bg-white border border-slate-200 p-4 space-y-2">
                  <div className="text-xs font-bold font-mono text-slate-700 uppercase">Surplus Redistribution (Equal Share)</div>
                  {rawSupplyAnalysis.commodityRows.filter(r => r.isSurplus).map(row => {
                    const consumers = row.consumers || [];
                    const share = consumers.length > 0 ? (row.surplusUnits / consumers.length) : row.surplusUnits;
                    return (
                      <div key={row.rawCode} className="text-xs font-sans text-slate-600">
                        <div className="font-bold text-slate-900">{row.rawName}: +{row.surplusUnits.toFixed(1)} units/day surplus</div>
                        {consumers.length > 0 ? (
                          <div>Shared equally among {consumers.length} affected company(ies): +{share.toFixed(1)} units/day each.</div>
                        ) : (
                          <div>No internal consumers. Sell surplus: +{row.surplusValue.toFixed(2)} BTC/day.</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 4. BASE SALARIES PAID BREAKDOWN (v0.27+ AI Worker Hourly Salaries) */}
          {activeMetric === 'salaries' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="bg-white p-3 border border-slate-200">
                  <div className="text-[10px] font-mono font-bold uppercase text-slate-500">Total Base Salaries Paid</div>
                  <div className="text-lg font-black font-mono text-red-500 mt-1">-{marketOverview.totalBaseLaborExpense.toFixed(2)} BTC/day</div>
                </div>
                <div className="bg-white p-3 border border-slate-200">
                  <div className="text-[10px] font-mono font-bold uppercase text-slate-500">Hired Workforce</div>
                  <div className="text-lg font-black font-mono text-slate-900 mt-1">{activeWorkers.length}{allWorkers.length > activeWorkers.length ? ` / ${allWorkers.length}` : ''}</div>
                </div>
                <div className="bg-white p-3 border border-slate-200">
                  <div className="text-[10px] font-mono font-bold uppercase text-slate-500">Managers</div>
                  <div className="text-lg font-black font-mono text-slate-900 mt-1">{activeManagers.length}</div>
                </div>
                <div className="bg-white p-3 border border-slate-200">
                  <div className="text-[10px] font-mono font-bold uppercase text-slate-500">Worker Wages</div>
                  <div className="text-lg font-black font-mono text-red-500 mt-1">-{marketOverview.totalWorkerWages.toFixed(2)} BTC</div>
                </div>
                <div className="bg-white p-3 border border-slate-200">
                  <div className="text-[10px] font-mono font-bold uppercase text-slate-500">Average Pay / Worker</div>
                  <div className="text-lg font-black font-mono text-slate-900 mt-1">{activeWorkers.length ? (marketOverview.totalWorkerWages / activeWorkers.length).toFixed(2) : '0.00'} BTC</div>
                </div>
                <div className="bg-white p-3 border border-slate-200">
                  <div className="text-[10px] font-mono font-bold uppercase text-slate-500">Manager Pay</div>
                  <div className="text-lg font-black font-mono text-red-500 mt-1">-{marketOverview.totalManagerCost.toFixed(2)} BTC</div>
                </div>
              </div>

              <div className="bg-white border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="text-xs font-bold font-mono text-slate-700 uppercase">
                    AI Employee Wage & Production Details ({activeWorkers.length} Active Workers{allWorkers.length > activeWorkers.length ? ` • ${allWorkers.length - activeWorkers.length} in disabled facilities` : ''})
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs min-w-[780px]">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-600">
                        <th className="py-2.5 px-4 font-bold min-w-[140px]">Employee</th>
                        <th className="py-2.5 px-3 font-bold min-w-[160px]">Company</th>
                        <th className="py-2.5 px-3 font-bold text-right">Hourly Yield (PP/h)</th>
                        <th className="py-2.5 px-3 font-bold text-right">Hourly Salary (BTC/h)</th>
                        <th className="py-2.5 px-3 font-bold text-right">Daily PP</th>
                        <th className="py-2.5 px-3 font-bold text-right">Payable Salary/Day (BTC)</th>
                        <th className="py-2.5 px-3 font-bold text-right">Daily Revenue (BTC)</th>
                        <th className="py-2.5 px-4 font-bold text-right">Net Profit / Day (BTC)</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono">
                      {allWorkers.map((w, idx) => {
                        const workerKey = w.id || `worker-${idx}`;
                        const isExpanded = expandedWorkerId === workerKey;
                        const hourlyYield = w.hourlyOutputPp || 0;
                        const hourlyWage = w.hourlyWage || 0;
                        const dailyPp = w.dailyOutputPp || (hourlyYield * 24);
                        const dailyWage = w.dailyWage || (hourlyWage * 24);
                        const dailyRev = w.dailyProductionValue || (dailyPp * getWorkerRatePerPp(w, w.company, ppMoney));
                        const dailyNet = w.dailyProfit !== undefined ? w.dailyProfit : (dailyRev - dailyWage);
                        const compBonus = w.companyTotalBonusPct || 0;
                        const theme = getCompanyTheme(w.company || w.companyItemCode || w.itemCode || w.companyName);
                        const isFemale = w.gender === 'female';

                        const isCompDisabled = isCompanyDisabled(w.company) || w.companyDisabled || w.isCompanyDisabled;

                        return (
                          <React.Fragment key={workerKey}>
                            <tr 
                              onClick={() => setInspectedWorker(w)}
                              className={`cursor-pointer transition-colors ${isCompDisabled ? 'opacity-60 saturate-40 bg-slate-100/90 text-slate-500' : theme.rowGradient}`}
                              title="Click to open worker audit popup"
                            >
                              <td className="py-2.5 px-4 font-bold text-slate-900 font-sans min-w-[160px] whitespace-nowrap">
                                <div className="flex items-center space-x-2">
                                  {/* AI Worker Robot Avatar: Blue for male, Pink for female */}
                                  <span 
                                    className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-xs shrink-0 shadow-xs ${
                                      isFemale 
                                        ? 'bg-pink-100 text-pink-600 border border-pink-200' 
                                        : 'bg-blue-100 text-blue-600 border border-blue-200'
                                    }`}
                                    title={`AI Worker (${w.gender || 'male'})`}
                                  >
                                    <Bot className="w-3.5 h-3.5" />
                                  </span>
                                  <span className="hover:underline">{w.name || w.username}</span>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 font-medium text-slate-700 min-w-[160px]">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold shadow-xs ${theme.pillTag}`}>
                                    {w.companyItemCode || 'Product'}
                                  </span>
                                  {isCompDisabled && <span className="text-xs shrink-0 select-none" title="Company Disabled">💔</span>}
                                  <span className="font-semibold text-slate-900 font-sans">{w.companyName}</span>
                                  {isCompDisabled && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-slate-200 border border-slate-300 text-slate-800 text-[9px] font-mono font-bold uppercase rounded shrink-0 shadow-2xs" title="Company Disabled">
                                      <span>💔</span>
                                      <span>Disabled</span>
                                    </span>
                                  )}
                                </div>
                                {!isCompDisabled && compBonus > 0 && (
                                  <div className={`text-[10px] font-mono font-bold mt-0.5 ${theme.accentText}`}>
                                    +{compBonus.toFixed(1)}% bonus
                                  </div>
                                )}
                              </td>
                              <td className={`py-2.5 px-3 text-right font-bold ${theme.accentText}`}>
                                {isCompDisabled ? '0.00' : hourlyYield.toFixed(2)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold text-red-600">
                                {isCompDisabled ? '-0.0000' : `-${hourlyWage.toFixed(4)}`}
                              </td>
                              <td className="py-2.5 px-3 text-right font-black text-slate-900">
                                {isCompDisabled ? '0.0' : dailyPp.toFixed(1)}
                              </td>
                              <td className="py-2.5 px-3 text-right font-black text-red-500">
                                {isCompDisabled ? '-0.00' : `-${dailyWage.toFixed(2)}`}
                              </td>
                              <td className={`py-2.5 px-3 text-right font-bold ${dailyRev > 0 ? 'text-emerald-600' : dailyRev < 0 ? 'text-red-600' : 'text-blue-600'}`}>
                                {isCompDisabled ? '0.00' : (dailyRev > 0 ? `+${dailyRev.toFixed(2)}` : dailyRev < 0 ? dailyRev.toFixed(2) : '0.00')}
                              </td>
                              <td className="py-2.5 px-4 text-right font-black">
                                <span className={dailyNet > 0 ? 'text-emerald-700' : dailyNet < 0 ? 'text-red-600' : 'text-blue-600'}>
                                  {isCompDisabled ? '0.00' : `${dailyNet > 0 ? '+' : ''}${dailyNet.toFixed(2)}`}
                                </span>
                              </td>
                            </tr>

                            {/* Inline Expandable Math Audit Card */}
                            {isExpanded && (
                              <tr className={`border-b-2 ${theme.accentBorder}`}>
                                <td colSpan={9} className="p-3.5 sm:p-5">
                                  <div className={`bg-white border ${theme.cardBorder} p-4 sm:p-5 space-y-4 shadow-sm relative overflow-hidden rounded-xl`}>
                                    {/* Top Product Theme Accent Strip */}
                                    <div className="absolute top-0 inset-x-0 h-1.5" style={{ backgroundColor: theme.accentColor }} />

                                    {/* Header with Product Theme */}
                                    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 ${theme.cardHeaderBg} -mx-4 -mt-4 p-4 sm:-mx-5 sm:-mt-5 sm:p-5`}>
                                      <div>
                                        <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                                          <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs shrink-0 ${
                                            isFemale 
                                              ? 'bg-pink-100 text-pink-600 border border-pink-200' 
                                              : 'bg-blue-100 text-blue-600 border border-blue-200'
                                          }`}>
                                            <Bot className="w-4 h-4" />
                                          </span>
                                          <span className="text-base font-extrabold text-slate-900 font-sans">
                                            {w.name || w.username}
                                          </span>
                                          {w.age && (
                                            <span className="text-[10px] font-mono uppercase bg-slate-100 text-slate-700 px-1.5 py-0.5 font-bold rounded">
                                              Age {w.age} {w.gender ? `(${w.gender})` : ''}
                                            </span>
                                          )}
                                          <span className={`text-[10px] font-mono uppercase px-2 py-0.5 font-bold rounded shadow-xs ${theme.pillTag}`}>
                                            {w.companyItemCode || 'Product'} • {theme.label}
                                          </span>
                                          <span className="text-xs font-sans font-bold text-slate-700">
                                            {w.companyName}
                                          </span>
                                        </div>
                                        <p className="text-xs text-slate-500 font-sans mt-0.5">
                                          Continuous 24-Hour AI Employee Economics & Live Accounting
                                        </p>
                                      </div>
                                      <div className="flex items-center space-x-2">
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setInspectedWorker(w);
                                          }}
                                          className={`px-3 py-1.5 text-xs font-mono font-bold transition cursor-pointer flex items-center space-x-1 rounded-lg ${theme.badgeBg} hover:opacity-90`}
                                        >
                                          <span>Full Screen Audit</span>
                                          <span>↗</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setExpandedWorkerId(null);
                                          }}
                                          className="px-2 py-1 text-xs font-mono font-bold text-slate-400 hover:text-slate-700 transition cursor-pointer"
                                        >
                                          Collapse ✕
                                        </button>
                                      </div>
                                    </div>

                                    {/* 3 Main Math Pillars */}
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                      {/* Pillar 1: Hourly Production & 24h Output */}
                                      <div className={`p-3.5 border rounded-xl space-y-2 font-mono text-xs ${theme.modalKpiBg || 'bg-slate-50 border-slate-200'}`}>
                                        <div className="text-[11px] font-bold text-slate-700 uppercase flex items-center justify-between">
                                          <span>1. Hourly & 24h Yield</span>
                                          <span className="text-slate-400 font-normal">Continuous</span>
                                        </div>
                                        <div className="space-y-1 text-slate-600">
                                          <div className="flex justify-between">
                                            <span>Hourly Production:</span>
                                            <strong className={`font-bold ${theme.accentText}`}>{hourlyYield.toFixed(3)} PP/h</strong>
                                          </div>
                                          <div className="flex justify-between">
                                            <span>Facility Multiplier:</span>
                                            <strong className="text-emerald-700 font-bold">+{compBonus.toFixed(1)}%</strong>
                                          </div>
                                          <div className="flex justify-between pt-1 border-t border-slate-200 text-slate-900 font-bold">
                                            <span>Continuous 24h Yield:</span>
                                            <strong className={`font-black ${theme.accentText}`}>{dailyPp.toFixed(1)} PP/day</strong>
                                          </div>
                                        </div>
                                      </div>

                                      {/* Pillar 2: Hourly Rate & 24h Outflow */}
                                      <div className="bg-rose-50/50 p-3.5 border border-rose-200/70 rounded-xl space-y-2 font-mono text-xs">
                                        <div className="text-[11px] font-bold text-slate-700 uppercase flex items-center justify-between">
                                          <span>2. Salary & Payroll</span>
                                          <span className="text-slate-400 font-normal">Hourly Rate</span>
                                        </div>
                                        <div className="space-y-1 text-slate-600">
                                          <div className="flex justify-between">
                                            <span>Contracted Hourly Rate:</span>
                                            <strong className="text-red-600 font-bold">-{hourlyWage.toFixed(6)} BTC/h</strong>
                                          </div>
                                          <div className="flex justify-between pt-1 border-t border-rose-200 text-slate-900 font-bold">
                                            <span>Payable Salary / Day (24h):</span>
                                            <strong className="text-red-600 font-black text-sm">-{dailyWage.toFixed(3)} BTC/day</strong>
                                          </div>
                                          <div className="flex justify-between text-[11px] text-slate-500">
                                            <span>Weekly (7d):</span>
                                            <strong className="text-red-600">-{(dailyWage * 7).toFixed(2)} BTC</strong>
                                          </div>
                                        </div>
                                      </div>

                                      {/* Pillar 3: Economic Value & Net Profit */}
                                      <div className="bg-emerald-50/50 p-3.5 border border-emerald-200/70 rounded-xl space-y-2 font-mono text-xs">
                                        <div className="text-[11px] font-bold text-slate-700 uppercase flex items-center justify-between">
                                          <span>3. Net Profit Generated</span>
                                          <span className="text-slate-400 font-normal">Accounting</span>
                                        </div>
                                        <div className="space-y-1 text-slate-600">
                                          <div className="flex justify-between">
                                            <span>Gross Revenue ({getWorkerRatePerPp(w, w.company, ppMoney).toFixed(4)} BTC/PP):</span>
                                            <strong className="text-emerald-700 font-bold">+{dailyRev.toFixed(3)} BTC/d</strong>
                                          </div>
                                          <div className="flex justify-between">
                                            <span>Salary Paid:</span>
                                            <strong className="text-red-600 font-bold">-{dailyWage.toFixed(3)} BTC/d</strong>
                                          </div>
                                          <div className="flex justify-between pt-1 border-t border-emerald-200 text-slate-900 font-bold">
                                            <span>Net Profit Contribution:</span>
                                            <strong className={`font-black text-sm ${dailyNet >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                                              {dailyNet >= 0 ? '+' : ''}{dailyNet.toFixed(3)} BTC/d
                                            </strong>
                                          </div>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t-2 border-slate-300 bg-slate-50 font-mono font-black text-slate-900">
                        <td className="py-3 px-4" colSpan={4}>
                          TOTAL BASE SALARIES PAID ({activeWorkers.length} ACTIVE EMPLOYEES)
                        </td>
                        <td className="py-3 px-3 text-right text-slate-900">
                          {activeWorkers.reduce((s, w) => s + (w.dailyOutputPp || 0), 0).toFixed(1)}
                        </td>
                        <td className="py-3 px-3 text-right text-red-500 text-sm">
                          -{marketOverview.totalWorkerWages.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className={`py-3 px-3 text-right text-sm ${
                          activeWorkers.reduce((s, w) => s + (w.dailyProductionValue || 0), 0) > 0 ? 'text-emerald-600' : activeWorkers.reduce((s, w) => s + (w.dailyProductionValue || 0), 0) < 0 ? 'text-red-600' : 'text-blue-600'
                        }`}>
                          +{activeWorkers.reduce((s, w) => s + (w.dailyProductionValue || 0), 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right text-sm">
                          <span className={marketOverview.baseDailyProfit > 0 ? 'text-emerald-700' : marketOverview.baseDailyProfit < 0 ? 'text-red-600' : 'text-blue-600'}>
                            {marketOverview.baseDailyProfit >= 0 ? '+' : ''}{marketOverview.baseDailyProfit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {/* Hired Managers Payroll Table */}
              {allManagers.length > 0 && (
                <div className="bg-white border border-slate-200 overflow-hidden">
                  <div className="px-4 py-2.5 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between">
                    <span className="text-xs font-bold font-mono text-amber-900 uppercase">
                      Hired Company Managers ({activeManagers.length} Active Managers)
                    </span>
                    <span className="text-[11px] font-mono text-amber-700">
                      Total Manager Payroll: -{marketOverview.totalManagerCost.toFixed(2)} BTC/day
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-600">
                          <th className="py-2.5 px-4 font-bold">Company</th>
                          <th className="py-2.5 px-3 font-bold">Manager Role</th>
                          <th className="py-2.5 px-3 font-bold text-center">Prod Bonus</th>
                          <th className="py-2.5 px-3 font-bold text-right">Hourly Wage</th>
                          <th className="py-2.5 px-4 font-bold text-right">Daily Cost (24h)</th>
                        </tr>
                      </thead>
                      <tbody className="font-mono">
                        {allManagers.map(m => {
                          const mgrTheme = getCompanyTheme(m.company || m.itemCode || m.companyName);
                          const isMgrCompDisabled = isCompanyDisabled(m.company) || m.companyDisabled;
                          return (
                            <tr key={m.id} className={`transition-colors ${isMgrCompDisabled ? 'opacity-60 saturate-40 bg-slate-100/90 text-slate-500 shadow-[inset_0_1px_2px_rgba(0,0,0,0.06)]' : mgrTheme.rowGradient}`}>
                              <td className="py-2.5 px-4 font-bold text-slate-900 font-sans">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold shadow-xs ${mgrTheme.pillTag}`}>
                                    {m.itemCode || 'Product'}
                                  </span>
                                  {isMgrCompDisabled && <span className="text-xs shrink-0 select-none" title="Company Disabled">💔</span>}
                                  <span>{m.companyName}</span>
                                  {isMgrCompDisabled && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-slate-200 border border-slate-300 text-slate-800 text-[9px] font-mono font-bold uppercase rounded shrink-0 shadow-2xs" title="Company Disabled">
                                      <span>💔</span>
                                      <span>Disabled</span>
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-3">
                                <span className="px-2 py-0.5 bg-amber-100 text-amber-900 font-bold text-[10px] rounded">
                                  Manager Lv.{m.managementLevel}
                                </span>
                              </td>
                              <td className={`py-2.5 px-3 text-center font-bold ${mgrTheme.accentText}`}>
                                {isMgrCompDisabled ? '0%' : `+${m.productionBonusPercent}%`}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold text-red-600">
                                {isMgrCompDisabled ? '-0.0000 BTC/h' : `-${m.hourlyWage.toFixed(4)} BTC/h`}
                              </td>
                              <td className="py-2.5 px-4 text-right font-bold text-red-600">
                                {isMgrCompDisabled ? '-0.00 BTC/d' : `-${m.dailyWage.toFixed(2)} BTC/d`}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold font-mono">
                          <td colSpan={4} className="py-2.5 px-4 text-slate-800">
                            Total Manager Outflow:
                          </td>
                          <td className="py-2.5 px-4 text-right text-red-600 text-sm">
                            -{marketOverview.totalManagerCost.toFixed(2)} BTC
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 5. BASE DAILY PROFIT BREAKDOWN */}
          {activeMetric === 'profit' && (
            <div className="space-y-4">
              {/* 4 KPI Summary Cards with Clear Accounting Overview */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* 1. Net Daily Profit */}
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">
                    Base Net Profit / Day
                  </div>
                  <div className={`text-2xl font-black font-mono ${marketOverview.baseDailyProfit >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                    {marketOverview.baseDailyProfit >= 0 ? '+' : ''}{marketOverview.baseDailyProfit.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                    <span className="text-xs font-normal text-slate-500 ml-1">BTC/d</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">
                    Net Margin: <span className="font-bold text-slate-800">{marketOverview.baseNetMarginPct.toFixed(1)}%</span>
                  </div>
                </div>

                {/* 2. Gross Daily Revenue */}
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">
                    Gross Daily Revenue
                  </div>
                  <div className={`text-2xl font-black font-mono ${
                    marketOverview.totalBaseGrossRevenue > 0 ? 'text-emerald-600' : marketOverview.totalBaseGrossRevenue < 0 ? 'text-red-600' : 'text-blue-600'
                  }`}>
                    {marketOverview.totalBaseGrossRevenue > 0 ? '+' : ''}{marketOverview.totalBaseGrossRevenue.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                    <span className="text-xs font-normal text-slate-500 ml-1">BTC/d</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">
                    From <span className="font-bold text-slate-800">{marketOverview.totalBaseDailyUnits.toFixed(0)} units</span> output
                  </div>
                </div>

                {/* 3. Raw Material Input Expense */}
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">
                    Raw Material Costs (-)
                  </div>
                  <div className="text-2xl font-black font-mono text-red-500">
                    -{marketOverview.totalBaseRawExpense.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                    <span className="text-xs font-normal text-slate-500 ml-1">BTC/d</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">
                    <span className="font-bold text-slate-800">{rawCostsBreakdown.mfgCount} manufacturing</span> facilities
                  </div>
                </div>

                {/* 4. Labor & Manager Wages */}
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">
                    Salaries & Payroll (-)
                  </div>
                  <div className="text-2xl font-black font-mono text-red-500">
                    -{marketOverview.totalBaseLaborExpense.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                    <span className="text-xs font-normal text-slate-500 ml-1">BTC/d</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 mt-1">
                    <span className="font-bold text-slate-800">{activeWorkers.length} workers</span> • {activeManagers.length} mgrs
                  </div>
                </div>
              </div>

              {/* Profit tables removed: only the four cards are shown */}
              </div>
            )}

          {/* 6. BASE PRODUCTION BREAKDOWN */}
          {activeMetric === 'production' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Total Base Daily Production</div>
                  <div className="text-2xl font-black font-mono text-slate-900 mt-1">{marketOverview.totalBaseDailyUnits.toFixed(1)} units/day</div>
                </div>
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Raw Output</div>
                  <div className="text-2xl font-black font-mono text-amber-800 mt-1">{marketOverview.totalRawBaseUnits.toFixed(1)} units</div>
                </div>
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Finished Goods</div>
                  <div className="text-2xl font-black font-mono text-blue-800 mt-1">{marketOverview.totalFinishedBaseUnits.toFixed(1)} units</div>
                </div>
              </div>
            </div>
          )}

          {/* 7. TOTAL ENTERPRISE PP BREAKDOWN */}
          {activeMetric === 'pp' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Enterprise Production</div>
                  <div className="text-2xl font-black font-mono text-slate-900 mt-1">{marketOverview.totalInclusiveBasePp.toFixed(1)} PP/day</div>
                </div>
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Base Operations</div>
                  <div className="text-2xl font-black font-mono text-slate-900 mt-1">{marketOverview.totalCompanyBasePp.toFixed(1)} PP/day</div>
                </div>
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Bonus Multiplier</div>
                  <div className="text-2xl font-black font-mono text-slate-900 mt-1">{(() => {
                    const vals = companies.filter(c=>!isCompanyDisabled(c)).map(c=>c.bonusMultiplier||1.0);
                    const avg = vals.length ? vals.reduce((a,b)=>a+b,0)/vals.length : 1.0;
                    return avg.toFixed(2) + 'x';
                  })()}</div>
                </div>
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Engine PP</div>
                  <div className="text-2xl font-black font-mono text-slate-900 mt-1">{companies.filter(c=>!isCompanyDisabled(c)).reduce((s,c)=>s+(c.engineProducedDailyPp||0),0).toFixed(1)} PP/day</div>
                </div>
                <div className="bg-white p-4 border border-slate-200">
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">Labor PP</div>
                  <div className="text-2xl font-black font-mono text-slate-900 mt-1">{companies.filter(c=>!isCompanyDisabled(c)).reduce((s,c)=>s+(c.workersProducedDailyPp||0),0).toFixed(1)} PP/day</div>
                </div>
              </div>
            </div>
          )}

          {/* 8. STAFF DEPLOYMENT BREAKDOWN */}
          {activeMetric === 'staff' && (
            <div className="space-y-4">
              <div className="bg-white p-4 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono font-bold uppercase text-slate-500">
                    Workforce Staff Deployment
                  </div>
                  <div className="text-2xl sm:text-3xl font-black font-mono text-slate-900">
                    {marketOverview.totalWorkers}
                    <span className="text-xs font-normal text-slate-500 ml-1.5">/ {maxHiringSlots} total slots</span>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs font-mono">
                  <div className="bg-slate-50 p-2 border border-slate-200">
                    <div className="text-[10px] text-slate-500 uppercase">Management Skill</div>
                    <div className="font-extrabold text-slate-900">Level {managementLevel}</div>
                  </div>
                  <div className="bg-emerald-50 p-2 border border-emerald-200">
                    <div className="text-[10px] text-emerald-700 uppercase">Available Slots</div>
                    <div className="font-extrabold text-emerald-800">{Math.max(0, maxHiringSlots - marketOverview.totalWorkers)} open</div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {(() => {
                  const ws = allWorkers || [];
                  const ages = ws.map(w => w.age).filter(Boolean);
                  const wages = ws.map(w => w.dailyWage || (w.hourlyWage || 0) * 24).filter(v => v > 0);
                  const pps = ws.map(w => w.dailyOutputPp || 0).filter(v => v > 0);
                  const earnings = ws.map(w => w.dailyProfit || 0);
                  const happiness = ws.map(w => w.happiness).filter(v => typeof v === 'number');
                  const luck = ws.map(w => w.luck).filter(v => typeof v === 'number');
                  const avg = (arr) => arr.length ? (arr.reduce((a,b)=>a+b,0)/arr.length) : 0;
                  const cards = [
                    { label: 'Workforce Total Slots', value: `${marketOverview.totalWorkers} / ${maxHiringSlots}` },
                    { label: 'Management Skill', value: `Level ${managementLevel}` },
                    { label: 'Available Slots', value: Math.max(0, maxHiringSlots - marketOverview.totalWorkers) },
                    { label: 'Average Age', value: avg(ages).toFixed(1) },
                    { label: 'Average Wages (BTC/day)', value: avg(wages).toFixed(2), color: 'text-emerald-500' },
                    { label: 'Average PP (per day)', value: avg(pps).toFixed(1) },
                    { label: 'Average Earnings to Employer (BTC/day)', value: avg(earnings).toFixed(2), color: 'text-emerald-500' },
                    { label: 'Average Happiness', value: avg(happiness).toFixed(1) },
                    { label: 'Average Luck', value: avg(luck).toFixed(1) },
                  ];
                  return cards.map((c, i) => (
                    <div key={i} className="bg-white p-3 border border-slate-200">
                      <div className="text-[10px] font-mono font-bold uppercase text-slate-500">{c.label}</div>
                      <div className={`text-lg font-black font-mono mt-1 ${c.color || 'text-slate-900'}`}>{c.value}</div>
                    </div>
                  ));
                })()}
              </div>
              </div>
          )}

        </div>



      </div>

      {/* Standalone Dedicated Employee Mathematical Audit Modal */}
      {inspectedWorker && (
        <EmployeeAuditModal
          isOpen={Boolean(inspectedWorker)}
          onClose={() => setInspectedWorker(null)}
          worker={inspectedWorker}
          ppMoney={ppMoney}
        />
      )}
    </div>
  );
}
