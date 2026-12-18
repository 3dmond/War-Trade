import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  Plus, 
  Minus,
  RotateCcw, 
  MapPin, 
  Clock, 
  ShieldCheck, 
  AlertTriangle,
  Users,
  GitBranch,
  CheckCircle2,
  DollarSign,
  Briefcase,
  Layers,
  ArrowRight,
  User,
  Search,
  Loader2,
  X,
  Sparkles,
  Filter,
  Check,
  ChevronLeft,
  ChevronRight,
  UserPlus,
  ArrowLeft,
  Zap,
  TrendingUp,
  Target,
  ArrowRightLeft,
  Cpu
} from 'lucide-react';
import { RECIPES, ENGINE_UPGRADE_TIERS, STORAGE_UPGRADE_TIERS, getBreakRoomCapacity } from '../../data/gameData';
import { api } from '../../services/wareraApi';
import { startLoading, stopLoading, trackLoading } from '../../services/loadingStore';
import { calculatePortfolioOverview, mapCompanyFromDossier, isCompanyDisabled, getWorkerIndividualBonusBreakdown } from '../../data/marketMath';
import { getTraitInfo } from '../../data/employeeTraits';
import ItemIcon from '../common/ItemIcon';
import StockExchangeListing from './StockExchangeListing';
import PortfolioCompare from './PortfolioCompare';
import WorkersSection from './WorkersSection';
import CompanyDetails from './CompanyDetails';
import { getCompanyTheme } from '../../data/companyThemes';
import { readRoute, saveRoute } from '../../services/routeStore';
import CountryFlagBadge from '../common/CountryFlagBadge';

import { resolveCountry, getCountryFlag, getCountryName } from '../../data/wareraCountries';
export { getCountryFlag, getCountryName };

// Game stats can arrive as long decimals (72.0299999). Show them short.
function shortStat(value, digits = 1) {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return '0';
  return String(Number(number.toFixed(digits)));
}

// In-game Item Classification Theme resolver (FIFA Card Color Palette)
// Purple: fish, heavyAmmo, cookedFish
// Green: ammo, bread, steel, concrete, paper, oil, petroleum
// Blue: lightAmmo, uncookedFish
// Grey: wood, coca, mysteriousPlant, limestone, grain, lead, iron, scraps
// Gold: pill, cocain
export function getItemClassificationTheme(itemCode = '') {
  const code = (itemCode || '').toLowerCase();

  // Gold Tier: pills / cocain
  if (['pill', 'cocain'].includes(code)) {
    return {
      type: 'gold',
      label: 'Gold Tier',
      cardBg: 'from-amber-950/80 via-yellow-950/60 to-slate-950',
      cardBorder: 'border-amber-400/50 shadow-[0_0_25px_rgba(245,158,11,0.3)]',
      headerGrad: 'from-amber-400 via-yellow-300 to-amber-500',
      accentText: 'text-amber-300',
      ratingBg: 'bg-gradient-to-br from-amber-400 to-yellow-600 text-slate-950',
      ringColor: 'ring-amber-400/60',
      pillBg: 'border-amber-400/40 bg-amber-400/10 text-amber-200'
    };
  }

  // Purple Tier: heavyAmmo, cookedFish, fish
  if (['heavyammo', 'cookedfish', 'fish'].includes(code)) {
    return {
      type: 'purple',
      label: 'Epic Purple',
      cardBg: 'from-purple-950/80 via-fuchsia-950/60 to-slate-950',
      cardBorder: 'border-purple-400/50 shadow-[0_0_25px_rgba(168,85,247,0.3)]',
      headerGrad: 'from-purple-400 via-fuchsia-300 to-purple-500',
      accentText: 'text-purple-300',
      ratingBg: 'bg-gradient-to-br from-purple-500 to-fuchsia-600 text-white',
      ringColor: 'ring-purple-400/60',
      pillBg: 'border-purple-400/40 bg-purple-400/10 text-purple-200'
    };
  }

  // Blue Tier: lightAmmo, uncookedFish
  if (['lightammo', 'uncookedfish'].includes(code)) {
    return {
      type: 'blue',
      label: 'Rare Blue',
      cardBg: 'from-blue-950/80 via-cyan-950/60 to-slate-950',
      cardBorder: 'border-blue-400/50 shadow-[0_0_25px_rgba(59,130,246,0.3)]',
      headerGrad: 'from-blue-400 via-cyan-300 to-blue-500',
      accentText: 'text-blue-300',
      ratingBg: 'bg-gradient-to-br from-blue-500 to-cyan-600 text-white',
      ringColor: 'ring-blue-400/60',
      pillBg: 'border-blue-400/40 bg-blue-400/10 text-blue-200'
    };
  }

  // Green Tier: ammo, bread, steel, concrete, paper, oil, petroleum
  if (['ammo', 'bread', 'steel', 'concrete', 'paper', 'oil', 'petroleum'].includes(code)) {
    return {
      type: 'green',
      label: 'Industrial Green',
      cardBg: 'from-emerald-950/80 via-teal-950/60 to-slate-950',
      cardBorder: 'border-emerald-400/50 shadow-[0_0_25px_rgba(16,185,129,0.3)]',
      headerGrad: 'from-emerald-400 via-teal-300 to-green-500',
      accentText: 'text-emerald-300',
      ratingBg: 'bg-gradient-to-br from-emerald-500 to-teal-600 text-white',
      ringColor: 'ring-emerald-400/60',
      pillBg: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200'
    };
  }

  // Natural Grey Tier: wood, coca, mysteriousPlant, limestone, grain, lead, iron, scraps
  return {
    type: 'grey',
    label: 'Standard Grey',
    cardBg: 'from-slate-900/90 via-slate-800/70 to-slate-950',
    cardBorder: 'border-slate-500/50 shadow-[0_0_20px_rgba(148,163,184,0.2)]',
    headerGrad: 'from-slate-300 via-slate-200 to-slate-400',
    accentText: 'text-slate-300',
    ratingBg: 'bg-gradient-to-br from-slate-400 to-slate-600 text-slate-950',
    ringColor: 'ring-slate-400/60',
    pillBg: 'border-slate-500/40 bg-slate-500/10 text-slate-300'
  };
}

// Sleek modern avatar silhouette for employees
export function WorkerSilhouette({ gender = 'male', className = 'w-20 h-20' }) {
  const isFemale = gender === 'female';
  return (
    <div className={`relative flex items-center justify-center overflow-hidden rounded-full ${className}`}>
      <svg viewBox="0 0 100 100" fill="none" className="w-full h-full">
        <defs>
          <radialGradient id="silhouetteGlow" cx="50%" cy="40%" r="60%">
            <stop offset="0%" stopColor="#f8fafc" stopOpacity="0.25" />
            <stop offset="70%" stopColor="#64748b" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="avatarHead" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e2e8f0" />
            <stop offset="100%" stopColor="#94a3b8" />
          </linearGradient>
          <linearGradient id="avatarShoulders" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#64748b" />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r="48" fill="url(#silhouetteGlow)" />
        {isFemale ? (
          <g transform="translate(0, 4)">
            <ellipse cx="50" cy="38" rx="16" ry="19" fill="url(#avatarHead)" />
            <path d="M32 38 C32 20, 68 20, 68 38 C68 45, 66 54, 62 58 C60 52, 58 48, 56 46 C44 46, 40 52, 38 58 C34 54, 32 45, 32 38 Z" fill="#64748b" opacity="0.35" />
            <path d="M22 84 C22 66, 34 58, 50 58 C66 58, 78 66, 78 84 Z" fill="url(#avatarShoulders)" />
          </g>
        ) : (
          <g transform="translate(0, 4)">
            <ellipse cx="50" cy="36" rx="17" ry="19" fill="url(#avatarHead)" />
            <path d="M20 84 C20 64, 32 56, 50 56 C68 56, 80 64, 80 84 Z" fill="url(#avatarShoulders)" />
          </g>
        )}
      </svg>
    </div>
  );
}

// Default companies for demo mode (no dossier connected)
const DEFAULT_COMPANIES = [
  {
    id: 'c1',
    name: 'Vanguard Munitions Plant',
    itemCode: 'heavyAmmo',
    engineLevel: 4,
    storageLevel: 3,
    breakRoomLevel: 3,
    maxEmployees: 3,
    production: 180.0,
    concreteInvested: 250,
    regionName: 'Ecuadorian Sierra',
    countryCode: 'EC',
    hasDepositBonus: false,
    countryBonusPct: 10.0,
    ethicBonusPct: 30.0,
    totalBonusPct: 40.0,
    estimatedValue: 1850,
    employees: [
      {
        id: 'emp-demo-1',
        name: 'Haoxuan Qi',
        gender: 'male',
        age: 28,
        countryCode: 'EC',
        nationality: 'EC',
        baseProduction: 3,
        trainedProduction: 4,
        luck: 3,
        responsibility: 2,
        potential: 6,
        potentialMax: 8,
        happiness: 58,
        hourlyWage: 0.0627,
        dailyWage: 1.505,
        hourlyOutputPp: 2.49,
        dailyOutputPp: 59.76,
        dailyProductionValue: 3.585,
        dailyProfit: 2.08,
        traits: [
          { code: 'anchor' },
          { code: 'luckyCharm' },
          { code: 'cosmopolitan' }
        ],
        toolItem: {
          code: 'hammer3',
          skills: { production: 16 },
          state: 91.6,
          maxState: 100
        },
        toolStatus: {
          rolledPercent: 16,
          isUsable: true,
          bonusPercent: 16
        },
        productionBonus: {
          total: 43,
          contributions: [
            { source: 'management', percent: 16 },
            { source: 'coreRegion', percent: 5 },
            { source: 'happiness', percent: 2 },
            { source: 'tool', percent: 16 },
            { source: 'specialization', percent: 4 }
          ]
        },
        breakdown: {
          production: {
            base: 3,
            trained: 4,
            contributions: [
              { code: 'cosmopolitan', delta: 4 },
              { code: 'tool', delta: 16, percent: true }
            ],
            total: 7
          },
          luck: {
            base: 3,
            trained: 0,
            contributions: [{ code: 'luckyCharm', delta: 3 }],
            total: 3
          },
          responsibility: {
            base: 1,
            trained: 1,
            contributions: [],
            total: 2
          }
        },
        happinessBreakdown: {
          base: 50,
          contributions: [
            { reason: 'responsibility', delta: 6 },
            { reason: 'incomeTax', delta: -4 },
            { reason: 'event', delta: 6 }
          ],
          value: 58,
          quitChance: 0
        }
      },
      {
        id: 'emp-demo-2',
        name: 'Beatriz Trejo Reyna',
        gender: 'female',
        age: 38,
        countryCode: 'ES',
        nationality: 'ES',
        baseProduction: 4,
        trainedProduction: 4,
        luck: 4,
        responsibility: 2,
        potential: 4,
        potentialMax: 4,
        happiness: 52,
        hourlyWage: 0.1516,
        dailyWage: 3.64,
        hourlyOutputPp: 2.86,
        dailyOutputPp: 68.64,
        dailyProductionValue: 4.118,
        dailyProfit: 0.478,
        traits: [
          { code: 'diamondInTheRough' }
        ],
        toolItem: {
          code: 'drill4',
          skills: { production: 20 },
          state: 84.0,
          maxState: 100
        },
        toolStatus: {
          rolledPercent: 20,
          isUsable: true,
          bonusPercent: 20
        },
        productionBonus: {
          total: 47,
          contributions: [
            { source: 'management', percent: 16 },
            { source: 'coreRegion', percent: 5 },
            { source: 'tool', percent: 20 },
            { source: 'specialization', percent: 6 }
          ]
        },
        breakdown: {
          production: {
            base: 4,
            trained: 4,
            contributions: [
              { code: 'tool', delta: 20, percent: true }
            ],
            total: 8
          },
          luck: {
            base: 1,
            trained: 0,
            contributions: [{ code: 'luckyCharm', delta: 3 }],
            total: 4
          },
          responsibility: {
            base: 2,
            trained: 0,
            contributions: [],
            total: 2
          }
        },
        happinessBreakdown: {
          base: 50,
          contributions: [
            { reason: 'responsibility', delta: 6 },
            { reason: 'incomeTax', delta: -4 }
          ],
          value: 52,
          quitChance: 0
        }
      }
    ],
    manager: {
      id: 'mgr-demo-1',
      userId: 'user-valentin',
      username: 'Valentin (General Manager)',
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80',
      managementLevel: 8,
      hourlyWage: 0.05,
      dailyWage: 1.20,
      productionBonusPercent: 16,
      countryCode: 'EC'
    },
    hasManager: true,
    workers: [],
    isSelfWorking: false
  },
  {
    id: 'c2',
    name: 'Red River Lead Extract',
    itemCode: 'lead',
    engineLevel: 3,
    storageLevel: 3,
    breakRoomLevel: 2,
    maxEmployees: 2,
    production: 220.0,
    concreteInvested: 180,
    regionName: 'Ecuadorian Sierra',
    countryCode: 'EC',
    hasDepositBonus: false,
    countryBonusPct: 21.0,
    ethicBonusPct: 30.0,
    totalBonusPct: 51.0,
    estimatedValue: 1150,
    employees: [
      {
        id: 'emp-demo-3',
        name: 'Mateo Silva',
        gender: 'male',
        age: 32,
        countryCode: 'EC',
        nationality: 'EC',
        baseProduction: 5,
        trainedProduction: 2,
        luck: 2,
        responsibility: 3,
        potential: 5,
        potentialMax: 7,
        happiness: 65,
        hourlyWage: 0.08,
        dailyWage: 1.92,
        hourlyOutputPp: 3.1,
        dailyOutputPp: 74.4,
        dailyProductionValue: 4.46,
        dailyProfit: 2.54,
        traits: [
          { code: 'bandOfBrothers' },
          { code: 'foreman' }
        ],
        toolItem: {
          code: 'wrench2',
          skills: { production: 12 },
          state: 95.0,
          maxState: 100
        },
        toolStatus: {
          rolledPercent: 12,
          isUsable: true,
          bonusPercent: 12
        },
        breakdown: {
          production: { base: 5, trained: 2, total: 7 },
          luck: { base: 2, trained: 0, total: 2 },
          responsibility: { base: 3, trained: 0, total: 3 }
        }
      }
    ],
    workers: [],
    isSelfWorking: false
  },
  {
    id: 'c3',
    name: 'Stall 1',
    itemCode: 'steel',
    engineLevel: 5,
    storageLevel: 6,
    breakRoomLevel: 3,
    maxEmployees: 3,
    production: 965.0,
    concreteInvested: 200,
    regionName: 'Madrid',
    countryCode: 'ES',
    mainCity: 'Madrid',
    hasDepositBonus: false,
    countryBonusPct: 0,
    ethicBonusPct: 0,
    totalBonusPct: 0,
    estimatedValue: 1528,
    employees: [
      {
        id: 'emp-demo-4',
        name: 'Elena Gomez',
        gender: 'female',
        age: 26,
        countryCode: 'ES',
        nationality: 'ES',
        baseProduction: 6,
        trainedProduction: 3,
        luck: 3,
        responsibility: 2,
        potential: 4,
        potentialMax: 6,
        happiness: 70,
        hourlyWage: 0.09,
        dailyWage: 2.16,
        hourlyOutputPp: 3.5,
        dailyOutputPp: 84.0,
        dailyProductionValue: 5.04,
        dailyProfit: 2.88,
        traits: [
          { code: 'girlPower' },
          { code: 'cosmopolitan' }
        ],
        toolItem: {
          code: 'hammer2',
          skills: { production: 10 },
          state: 88.0,
          maxState: 100
        },
        toolStatus: {
          rolledPercent: 10,
          isUsable: true,
          bonusPercent: 10
        },
        breakdown: {
          production: { base: 6, trained: 3, total: 9 },
          luck: { base: 3, trained: 0, total: 3 },
          responsibility: { base: 2, trained: 0, total: 2 }
        }
      }
    ],
    workers: [],
    isSelfWorking: false
  },
];

// Maps raw WarEra API company documents into reactive portfolio state (v0.27+)
export { mapCompanyFromDossier };

export default function CompanyPortfolio({ 
  dossier, 
  prices = {}, 
  ppMoney = {},
  focusCompanyId = null,
  onInitialLoadsReady,
  onFocusHandled,
  onOpenPlayer,
  onOpenSyncModal,
  onRefreshPrices,
  onUpdateDossier,
  onNavigateToTerminal,
  onRegisterRefresh,
  onPortfolioRefreshingChange,
  onListingViewChange
}) {
  const user = dossier?.user;
  const userCompanies = dossier?.companies || [];
  const initialReadyRef = useRef({ market: false, location: false, done: false });
  const skipDossierEffectRef = useRef(null);
  const markInitialReady = (key) => {
    const ready = initialReadyRef.current;
    if (key) ready[key] = true;
    if (!ready.done && ready.market && ready.location) {
      ready.done = true;
      onInitialLoadsReady?.();
    }
  };

  // Owner management skill and global enterprise production bonus
  const ownerMgmtSkill = user?.skills?.management;
  const ownerMgmtLevel = ownerMgmtSkill?.level ?? 0;
  const ownerMgmtBonusPct = (ownerMgmtSkill?.value || (ownerMgmtLevel > 0 ? ownerMgmtLevel + 1 : 0)) * 2;

  // Restore the portfolio view from the browser history entry, or from the
  // saved route when the entry has no view data (for example after a reload).
  const [initialRoute] = useState(() => {
    const historyState = window.history.state || {};
    const saved = readRoute();
    return historyState.warEraView ? historyState : saved;
  });

  // An external company on a saved details page is loaded again by the
  // focusCompanyId flow, so the saved view opens only when the company is here.
  const hasInitialCompany = !initialRoute.companyId || userCompanies.some(
    (c) => c._id === initialRoute.companyId || c.id === initialRoute.companyId
  );

  // Active selected company ID - initialized to real company if present, or
  // the company from the history entry that opened this page.
  const [selectedCompanyId, setSelectedCompanyId] = useState(() => {
    if (initialRoute.warEraView === 'details' && initialRoute.companyId && hasInitialCompany) {
      return initialRoute.companyId;
    }
    return userCompanies?.[0]?._id || userCompanies?.[0]?.id || 'c1';
  });

  const topRef = useRef(null);

  // Insource toggle overrides: { [`${companyId}_${rawItemCode}`]: boolean }
  const [insourceOverrides, setInsourceOverrides] = useState({});

  // Portfolio View Mode: 'listing' (Stock Exchange homepage) | 'details' (Company deep-dive)
  const [viewMode, setViewMode] = useState(() => (initialRoute.warEraView === 'details' && hasInitialCompany ? 'details' : 'listing'));
  // Portfolio section: 'companies' (the portfolio itself) | 'compare' (citizen comparison)
  const [section, setSection] = useState(() => (initialRoute.warEraView === 'section' ? initialRoute.section : 'companies'));
  // A company that belongs to another player, opened from a link on another page.
  const [focusLoading, setFocusLoading] = useState(false);
  const [focusError, setFocusError] = useState('');

  // Every portfolio view gets its own browser history entry, so Back moves
  // one step inside the app instead of leaving the whole site.
  const openCompanyDetails = (compId) => {
    window.history.pushState({ ...(window.history.state || {}), warEraView: 'details', companyId: compId }, '');
    setSelectedCompanyId(compId);
    setViewMode('details');
  };

  const closeCompanyDetails = () => {
    // Drop any company loaded from another player, so the portfolio listing
    // shows only the loaded player's own companies.
    setCompanies((prev) => prev.filter((c) => !c._external));
    setViewMode('listing');
    setSection('companies');
    if (window.history.state?.warEraView === 'details') {
      window.history.replaceState(
        { ...(window.history.state || {}), warEraView: 'listing', section: 'companies', companyId: null },
        ''
      );
    }
  };

  const changeSection = (next) => {
    if (next === section) return;
    window.history.pushState({ ...(window.history.state || {}), warEraView: 'section', section: next }, '');
    setSection(next);
  };

  useEffect(() => {
    const onPop = (event) => {
      const state = event.state || {};
      const isDetails = state.warEraView === 'details';
      setViewMode(isDetails ? 'details' : 'listing');
      setSection(state.warEraView === 'section' ? state.section : 'companies');
      if (isDetails && state.companyId) {
        setSelectedCompanyId(state.companyId);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Keep the saved portfolio route current, so a reload opens the same view.
  useEffect(() => {
    saveRoute({
      warEraView: viewMode === 'details' ? 'details' : (section === 'companies' ? 'listing' : 'section'),
      section,
      companyId: viewMode === 'details' ? selectedCompanyId : null
    });
  }, [viewMode, section, selectedCompanyId]);

  // Always scroll to top of page when opening or switching company details
  useEffect(() => {
    if (viewMode === 'details') {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;

      if (topRef.current) {
        topRef.current.scrollIntoView({ behavior: 'instant', block: 'start' });
        let parent = topRef.current.parentElement;
        while (parent) {
          if (parent.scrollTop > 0) {
            parent.scrollTop = 0;
          }
          parent = parent.parentElement;
        }
      }
    }
  }, [viewMode, selectedCompanyId]);

  // Live 24h market price movements for accurate valuation growth
  const [priceChanges24h, setPriceChanges24h] = useState({});


  useEffect(() => {
    let isMounted = true;
    const itemCodes = RECIPES.map(r => r.id);
    api.get24hPriceChanges(itemCodes).then(changes => {
      if (isMounted && changes && Object.keys(changes).length > 0) {
        setPriceChanges24h(changes);
      }
    }).catch(() => {}).finally(() => {
      if (isMounted) markInitialReady('market');
    });
    return () => { isMounted = false; };
  }, []);

  // When the page opens straight on details, or the listing is replaced before
  // its location lookups finish, there is no location task to wait for.
  useEffect(() => {
    if (viewMode !== 'listing' || section !== 'companies') {
      markInitialReady('location');
    }
  }, [viewMode, section]);

  // Filter: 'all' | 'withEmployees' | 'withoutEmployees'
  const [staffFilter, setStaffFilter] = useState('all');


  // Active worker index for horizontal card navigation
  const [activeWorkerIdx, setActiveWorkerIdx] = useState(0);

  // Dropdown state for individual worker breakdown details in Warehouse Storage card
  const [expandedWorkerBreakdowns, setExpandedWorkerBreakdowns] = useState({});
  const toggleWorkerBreakdown = (workerKey) => {
    setExpandedWorkerBreakdowns(prev => ({
      ...prev,
      [workerKey]: !prev[workerKey]
    }));
  };

  // Reset worker carousel index when selected company changes
  useEffect(() => {
    setActiveWorkerIdx(0);
    setExpandedWorkerBreakdowns({});
  }, [selectedCompanyId]);

  // Live single-company refresh state
  const [isRefreshingLive, setIsRefreshingLive] = useState(false);

  // Live continuous heartbeat ticker for in-storage production accumulation & real-time pricing
  const [liveTick, setLiveTick] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setLiveTick(Date.now());
    }, 2000);
    return () => clearInterval(timer);
  }, []);

  // Load companies
  const [companies, setCompanies] = useState(() => {
    if (userCompanies.length > 0) {
      return userCompanies.map((c, i) => mapCompanyFromDossier(c, i, user, ppMoney));
    }
    return DEFAULT_COMPANIES;
  });

  // Re-sync whenever incoming dossier/userCompanies changes. A company opened
  // from another page stays while the loaded player's own companies refresh.
  useEffect(() => {
    if (skipDossierEffectRef.current === dossier) {
      skipDossierEffectRef.current = null;
      return;
    }
    if (userCompanies && userCompanies.length > 0) {
      const mapped = userCompanies.map((c, i) => mapCompanyFromDossier(c, i, user));
      setCompanies((prev) => [...mapped, ...prev.filter((c) => c._external)]);
      setSelectedCompanyId(prev => {
        const exists = mapped.some(mc => mc.id === prev || mc._id === prev)
          || companies.some(c => c._external && (c.id === prev || c._id === prev));
        return exists ? prev : (mapped[0]?._id || mapped[0]?.id);
      });
    }
  }, [dossier]);

  // Open a company page for a company named on another page (for example
  // Ranks). The loaded player does not change. A company that belongs to the
  // loaded player opens straight from the portfolio; any other company is read
  // live from the game and shown on the same company page.
  useEffect(() => {
    if (!focusCompanyId) return undefined;
    let cancelled = false;
    const open = async () => {
      const own = companies.find((c) => c.id === focusCompanyId || c._id === focusCompanyId);
      if (own) {
        setSelectedCompanyId(own.id);
        setSection('companies');
        setViewMode('details');
        onFocusHandled?.();
        return;
      }
      setFocusLoading(true);
      setFocusError('');
      try {
        const fresh = await trackLoading('Loading company…', () => api.getCompanyFull(focusCompanyId));
        if (cancelled) return;
        if (!fresh) {
          setFocusError('This company could not be loaded.');
          return;
        }
        const mapped = { ...mapCompanyFromDossier(fresh, 0, null, ppMoney), _external: true };
        setCompanies((prev) => [...prev.filter((c) => c.id !== mapped.id && c._id !== mapped.id), mapped]);
        setSelectedCompanyId(mapped.id);
        setSection('companies');
        setViewMode('details');
      } catch (e) {
        if (!cancelled) setFocusError('This company could not be loaded.');
      } finally {
        if (!cancelled) {
          setFocusLoading(false);
          onFocusHandled?.();
        }
      }
    };
    open();
    return () => { cancelled = true; };
  }, [focusCompanyId]);

  // Keep selected ID valid
  const effectiveSelectedId = selectedCompanyId || companies[0]?.id;

  // v0.27+: Management skill now grants +2% production bonus per level (not slot count)
  // Capacity is per-company, gated by Break Room upgrade (1/2/3 max per company)
  const managementSkill = user?.skills?.management;
  const managementLevel = managementSkill?.level ?? 0;
  const managementProductionBonus = managementLevel * 2; // +2% per level
  const leadershipLevel = user?.skills?.leadership?.level ?? 0;

  // Total employees across active portfolio (Break Room per active company determines cap)
  const totalEmployedWorkers = useMemo(() => {
    return companies.filter(c => !isCompanyDisabled(c)).reduce((sum, c) => sum + (c.employees?.length || c.workers?.length || 0), 0);
  }, [companies]);

  // Max total capacity = sum of all Break Room capacities across active companies
  const totalEmployeeCapacity = useMemo(() => {
    return companies.filter(c => !isCompanyDisabled(c)).reduce((sum, c) => sum + (c.maxEmployees ?? getBreakRoomCapacity(c.breakRoomLevel ?? 0)), 0);
  }, [companies]);

  const maxHiringSlots = totalEmployeeCapacity;
  const remainingHiringSlots = Math.max(0, totalEmployeeCapacity - totalEmployedWorkers);
  const isAtHiringLimit = totalEmployedWorkers >= totalEmployeeCapacity;

  // 1. Base Output Computations (incorporating all live Production Bonuses)
  const baseCompaniesData = useMemo(() => {
    // Owner Management Skill production bonus across all portfolio facilities (+2% per effective level)
    const ownerBonusPct = ownerMgmtBonusPct || 0;

    return companies.map(comp => {
      const recipe = RECIPES.find(r => r.id === comp.itemCode) || RECIPES[0];

      // Regional & natural deposit bonuses from WarEra API (strategic + deposit + ethic)
      const depositBonusPct = comp.depositBonusPct ?? (comp.hasDepositBonus ? 30.0 : 0.0);
      const countryBonusPct = comp.countryBonusPct ?? (comp.productionBonusData?.strategicBonus ?? 5.5);
      const ethicBonusPct = comp.ethicBonusPct ?? (comp.productionBonusData?.ethicSpecializationBonus ?? 0.0);
      const regionalBonusPct = typeof comp.totalBonusPct === 'number'
        ? comp.totalBonusPct
        : (typeof comp.productionBonus === 'number'
            ? comp.productionBonus
            : (typeof comp.productionBonusData?.total === 'number'
                ? comp.productionBonusData.total
                : (depositBonusPct + countryBonusPct + ethicBonusPct)));

      // Facility Manager boost percentage (e.g. +16% for contracted Lv.8 facility manager)
      const managerBonusPct = comp.manager?.productionBonusPercent || (comp.manager?.managementLevel ? comp.manager.managementLevel * 2 : (comp.managerBonusPct ?? 0)) || 0;

      // Complete Production Bonus applied to Automated Engine: Regional + Owner Mgmt + Facility Manager
      const totalEngineBonusPct = regionalBonusPct + ownerBonusPct + managerBonusPct;
      const engineBonusMultiplier = 1 + (totalEngineBonusPct / 100);

      const disabled = isCompanyDisabled(comp);
      const engineTier = ENGINE_UPGRADE_TIERS.find(t => t.level === comp.engineLevel) || ENGINE_UPGRADE_TIERS[0];
      // Within-the-company calculations remain true and exact
      const effectiveEnginePph = engineTier.ppPerHour * engineBonusMultiplier;
      const engineDailyPp = effectiveEnginePph * 24;

      // v0.27+: employees with production stats, individual bonuses, and hourly outputs
      // Individual bonuses (tools, traits, individual morale) are strictly isolated to that worker
      // and NOT leaked globally to the engine or other companies.
      const employeesList = (comp.employees || comp.workers || []).map((w, idx) => {
        const bonusBreakdown = getWorkerIndividualBonusBreakdown(w, {
          ...comp,
          regionalBonusPct,
          managerBonusPct,
          manager: comp.manager
        }, ownerBonusPct);

        const totalProd = bonusBreakdown.baseProdStat;
        const hourlyWage = typeof w.wage === 'number'
          ? w.wage
          : (typeof w.salary === 'number' ? w.salary : (typeof w.estimate?.wage === 'number' ? w.estimate.wage : 0));
        const dailySalary = typeof w.salary === 'number' ? w.salary * 24 : hourlyWage * 24;

        const hourlyOutputPp = bonusBreakdown.hourlyOutputPp;
        const dailyOutputPp = bonusBreakdown.dailyOutputPp;

        const countryResolved = resolveCountry(w.nationality || w.nationalityCode || w.nationalityId || w.countryCode || w.country);
        const resolvedCountryCode = countryResolved?.code && countryResolved.code !== 'HQ' ? countryResolved.code : (w.countryCode || null);
        const resolvedCountryName = countryResolved?.name && countryResolved.code !== 'HQ' ? countryResolved.name : (w.countryName || null);

        return {
          ...w,
          id: w.id || w._id || `emp-${idx}`,
          totalProduction: totalProd,
          baseHourlyPp: bonusBreakdown.baseHourlyPp,
          hourlyWage,
          dailySalary,
          hourlyOutputPp,
          dailyOutputPp,
          individualBonusBreakdown: bonusBreakdown,
          totalBonusPct: bonusBreakdown.totalBonus,
          companyTotalBonusPct: regionalBonusPct,
          ownerMgmtBonusPct: ownerBonusPct,
          managerBonusPct,
          countryCode: resolvedCountryCode,
          countryName: resolvedCountryName,
          nationalityCode: resolvedCountryCode,
          nationalityName: resolvedCountryName,
          flagEmoji: countryResolved?.flag || (resolvedCountryCode ? getCountryFlag(resolvedCountryCode) : '🌐'),
          companyDisabled: disabled || Boolean(w.companyDisabled || w._raw?.companyDisabled),
          isCompanyDisabled: disabled || Boolean(w.isCompanyDisabled || w._raw?.companyDisabled),
        };
      });

      const totalWorkersHourlyPp = employeesList.reduce((sum, w) => sum + (w.hourlyOutputPp || 0), 0);
      const workersProducedDailyPp = employeesList.reduce((sum, w) => sum + (w.dailyOutputPp || 0), 0);
      const totalWorkerDailySalary = employeesList.reduce((sum, w) => sum + (w.dailySalary ?? 0), 0);

      // Total combined continuous production speed (Engine + Staff) with all bonuses
      const totalCombinedPph = effectiveEnginePph + totalWorkersHourlyPp;

      // Engine hardware daily PP
      const totalDailyEffectivePp = engineDailyPp;
      const unitsPerDay = recipe.pp > 0 ? (totalDailyEffectivePp / recipe.pp) : 0;

      // Storage holding capacity in units (exact warehouse size)
      const storageTier = STORAGE_UPGRADE_TIERS.find(t => t.level === comp.storageLevel) || STORAGE_UPGRADE_TIERS[0];
      const storageCapacityPp = storageTier.capacity;
      const storageCapacityUnits = recipe.pp > 0 ? (storageCapacityPp / recipe.pp) : 0;

      // Real-time live in-storage production accumulation (Combined Engine + Staff):
      const elapsedHours = Math.max(0, (liveTick - (comp.syncedAt || liveTick)) / 3600000);
      const liveAccumulatedPp = totalCombinedPph * elapsedHours;
      const currentStoredPp = Math.min(
        storageCapacityPp,
        Math.max(0, (comp.production || 0) + liveAccumulatedPp)
      );
      const storedReadyUnits = recipe.pp > 0 ? (currentStoredPp / recipe.pp) : 0;

      return {
        ...comp,
        recipe,
        depositBonusPct,
        countryBonusPct,
        ethicBonusPct,
        regionalBonusPct,
        totalBonusPct: regionalBonusPct,
        ownerMgmtBonusPct: ownerBonusPct,
        managerBonusPct,
        totalEngineBonusPct,
        bonusMultiplier: engineBonusMultiplier,
        engineTier,
        effectiveEnginePph,
        engineDailyPp,
        totalWorkersHourlyPp,
        workersProducedDailyPp,
        totalCombinedPph,
        storageTier,
        storageCapacityPp,
        storageCapacityUnits,
        employees: employeesList,
        workers: employeesList,
        workersList: employeesList,
        employeesList,
        totalWorkerDailySalary,
        totalDailyEffectivePp,
        unitsPerDay,
        currentStoredPp,
        storedReadyUnits,
        disabled,
        isDisabled: disabled,
        companyDisabled: disabled,
        isCompanyDisabled: disabled,
        disabledAt: comp.disabledAt || null
      };
    });
  }, [companies, liveTick, ownerMgmtBonusPct]);

  // 2. Portfolio-wide Base Portfolio Overview & Supply Chain Ledger
  const portfolioOverview = useMemo(() => {
    return calculatePortfolioOverview({
      companies: baseCompaniesData,
      userSkills: user?.skills,
      prices,
      insourceOverrides,
      ppMoney
    });
  }, [baseCompaniesData, user?.skills, prices, insourceOverrides, ppMoney]);

  // 3. Complete Financials based on Base Operations, Storage, and Upgrades
  const analyzedCompanies = useMemo(() => {
    const steelPrice = prices.steel || 1.72;
    const concretePrice = prices.concrete || 1.70;
    const enrichedList = portfolioOverview?.companies || [];

    return enrichedList.map(comp => {
      const recipe = comp.recipe || RECIPES.find(r => r.id === comp.itemCode) || { id: comp.itemCode, name: comp.itemCode, pp: 1, type: 'raw' };
      const spotPrice = comp.spotPrice || prices[comp.itemCode] || 1.0;
      const netSellPrice = spotPrice;
      const isRawProducer = comp.isRaw;

      // Storage & Combined Engine + AI Workers Timer (using live accumulated stored PP)
      const storageTier = comp.storageTier || STORAGE_UPGRADE_TIERS.find(t => t.level === comp.storageLevel) || STORAGE_UPGRADE_TIERS[0];
      const storageCapacity = comp.storageCapacityPp || storageTier.capacity;
      const currentStoredPp = comp.currentStoredPp || 0;
      const currentFillPct = Math.min(100, (currentStoredPp / storageCapacity) * 100);
      const remainingPpToFull = Math.max(0, storageCapacity - currentStoredPp);

      // Automated Engine effective speed (including Regional + Owner Mgmt + Facility Manager bonuses)
      const effectiveEnginePph = comp.effectiveEnginePph || ((comp.engineTier?.ppPerHour || comp.engineLevel || 1) * (comp.bonusMultiplier || 1));
      
      // AI Workforce effective speed (including Worker bonuses: Tool, Traits, Happiness, Specialization, Mgmt)
      const workersProducedDailyPp = comp.workersProducedDailyPp || 0;
      const workersHourlyPp = comp.totalWorkersHourlyPp || (workersProducedDailyPp / 24);

      // Total combined continuous production speed
      const totalCombinedPph = effectiveEnginePph + workersHourlyPp;

      // Precise Countdown incorporating all Production Bonuses:
      const isStorageFull = remainingPpToFull <= 0 || currentFillPct >= 100;
      const totalHoursUntilFull = isStorageFull 
        ? 0 
        : (totalCombinedPph > 0 ? (remainingPpToFull / totalCombinedPph) : 99999);

      // Exact time breakdown using total rounded minutes with full carry-over:
      const totalMinutesUntilFull = (isStorageFull || totalHoursUntilFull >= 99999)
        ? 0
        : Math.max(0, Math.round(totalHoursUntilFull * 60));

      const storageDaysOnly = Math.floor(totalMinutesUntilFull / 1440);
      const storageHoursRemainder = Math.floor((totalMinutesUntilFull % 1440) / 60);
      const storageMinutesRemainder = totalMinutesUntilFull % 60;

      // Engine-only benchmark comparison:
      const engineHoursUntilFull = isStorageFull 
        ? 0 
        : (effectiveEnginePph > 0 ? (remainingPpToFull / effectiveEnginePph) : 99999);
      const engineTotalMinutes = (isStorageFull || engineHoursUntilFull >= 99999)
        ? 0
        : Math.max(0, Math.round(engineHoursUntilFull * 60));
      const engineDaysOnly = Math.floor(engineTotalMinutes / 1440);
      const engineHoursRemainder = Math.floor((engineTotalMinutes % 1440) / 60);
      const engineMinutesRemainder = engineTotalMinutes % 60;

      // Ready inventory
      const uncollectedUnits = comp.storedReadyUnits || 0;
      const uncollectedValueCoins = uncollectedUnits * netSellPrice;

      // Real-time Asset Worth Breakdown
      const concreteInvestedVal = (comp.concreteInvested || 200) * concretePrice;
      const steelInEngine = (comp.engineTier?.steel || 0) * steelPrice;
      const steelInStorage = (storageTier?.steel || 0) * steelPrice;
      const inventoryVal = uncollectedValueCoins;
      const baseHardwareVal = concreteInvestedVal + steelInEngine + steelInStorage;
      const baseValuation = (typeof comp.estimatedValue === 'number' && comp.estimatedValue > 0)
        ? comp.estimatedValue
        : baseHardwareVal;
      const totalCalculatedWorth = baseValuation + inventoryVal;

      // 24-Hour Enterprise Value Growth
      const itemPriceChange = priceChanges24h[comp.itemCode];
      const inventoryPriceDelta = (itemPriceChange?.changeDiff || 0) * (comp.storedReadyUnits || 0);
      const disabledComp = isCompanyDisabled(comp);
      const growth24hCoins = comp.baseNetProfit + inventoryPriceDelta;
      const baselineValuation = Math.max(1, totalCalculatedWorth - growth24hCoins);
      const growth24hPct = (growth24hCoins / baselineValuation) * 100;

      // Upgrades
      const maxEngineLevel = ENGINE_UPGRADE_TIERS[ENGINE_UPGRADE_TIERS.length - 1].level;
      const nextEngineTier = (comp.engineLevel < maxEngineLevel) 
        ? (ENGINE_UPGRADE_TIERS.find(t => t.level === comp.engineLevel + 1) || null)
        : null;
      let engineUpgradeSteel = 0;
      let engineUpgradeCoins = 0;
      let engineExtraProfitDaily = 0;
      let engineExtraPph = 0;
      let engineExtraDailyPp = 0;
      let enginePaybackDays = 999;

      if (nextEngineTier && comp.engineTier) {
        engineUpgradeSteel = nextEngineTier.steel - comp.engineTier.steel;
        engineUpgradeCoins = engineUpgradeSteel * steelPrice;
        // Each engine level adds hardware PP/h. The company bonuses then lift it.
        // Management and other multipliers also lift the new hardware PP/h.
        const engineEffFactor = comp.engineTier.ppPerHour > 0
          ? (comp.effectiveEnginePph || comp.engineTier.ppPerHour) / comp.engineTier.ppPerHour
          : 1;
        engineExtraPph = Math.max(0, (nextEngineTier.ppPerHour || 0) - (comp.engineTier.ppPerHour || 0)) * engineEffFactor;
        engineExtraDailyPp = engineExtraPph * 24;
        // An engine upgrade adds no wage, so the extra output is worth its
        // game value per PP.
        engineExtraProfitDaily = engineExtraDailyPp * (comp.ppMoneyRate || 0);
        enginePaybackDays = engineExtraProfitDaily > 0 ? (engineUpgradeCoins / engineExtraProfitDaily) : 999;
      }

      const maxStorageLevel = STORAGE_UPGRADE_TIERS[STORAGE_UPGRADE_TIERS.length - 1].level;
      const nextStorageTier = (comp.storageLevel < maxStorageLevel)
        ? (STORAGE_UPGRADE_TIERS.find(t => t.level === comp.storageLevel + 1) || null)
        : null;
      let storageUpgradeSteel = 0;
      let storageExtraCapacity = 0;
      let storageExtraEngineHours = 0;

      if (nextStorageTier) {
        storageUpgradeSteel = nextStorageTier.steel - storageTier.steel;
        storageExtraCapacity = nextStorageTier.capacity - storageCapacity;
        storageExtraEngineHours = totalCombinedPph > 0 ? (storageExtraCapacity / totalCombinedPph) : 0;
      }

      // v0.27+ employees: pass through with context enrichment (Line workers only, managers are executive row entries).
      // The money fields are rebuilt here from the company's game rate, so no
      // older worker copy can carry a different rate into a card or a table.
      const rawWorkerList = (comp.employees || comp.employeesList || []).map(w => {
        const workerRate = typeof comp.ratePerPp === 'number'
          ? comp.ratePerPp
          : (typeof w.ratePerPp === 'number' ? w.ratePerPp : 0);
        const workerDailyPp = typeof w.dailyOutputPp === 'number'
          ? w.dailyOutputPp
          : (typeof w.hourlyOutputPp === 'number' ? w.hourlyOutputPp * 24 : 0);
        const workerDailyWage = typeof w.dailyWage === 'number'
          ? w.dailyWage
          : (typeof w.dailySalary === 'number' ? w.dailySalary : (typeof w.hourlyWage === 'number' ? w.hourlyWage * 24 : 0));
        const workerDailyValue = workerDailyPp * workerRate;
        return {
          ...w,
          companyId: comp.id,
          companyName: comp.name,
          companyItemCode: comp.itemCode,
          companyDisabled: disabledComp || Boolean(w.companyDisabled || w._raw?.companyDisabled),
          isCompanyDisabled: disabledComp || Boolean(w.isCompanyDisabled || w._raw?.companyDisabled),
          company: comp,
          recipe,
          spotPrice,
          ratePerPp: workerRate,
          dailyPp: workerDailyPp,
          dailyOutputPp: workerDailyPp,
          dailyWage: workerDailyWage,
          dailyProductionValue: workerDailyValue,
          dailyProfit: workerDailyValue - workerDailyWage,
          individualBonusBreakdown: w.individualBonusBreakdown || getWorkerIndividualBonusBreakdown(w, comp, ownerBonusPct)
        };
      });

      const enrichedWorkers = [...rawWorkerList];
      const hasEmployees = enrichedWorkers.length > 0;

      return {
        ...comp,
        disabled: disabledComp,
        isDisabled: disabledComp,
        companyDisabled: disabledComp,
        isCompanyDisabled: disabledComp,
        disabledAt: comp.disabledAt || null,
        recipeName: recipe.name,
        recipePp: recipe.pp,
        spotPrice,
        netSellPrice,
        isRawProducer,
        enrichedWorkers,
        employees: enrichedWorkers,
        workers: enrichedWorkers,
        workersList: enrichedWorkers,
        hasEmployees,
        storageTier,
        storageCapacity,
        storageCapacityPp: storageCapacity,
        currentStoredPp,
        currentFillPct,
        remainingPpToFull,
        isStorageFull,
        totalEngineBonusPct: comp.totalEngineBonusPct || 0,
        ownerMgmtBonusPct: comp.ownerMgmtBonusPct ?? ownerBonusPct,
        managerBonusPct: comp.managerBonusPct || 0,
        regionalBonusPct: comp.regionalBonusPct || 0,
        depositBonusPct: comp.depositBonusPct || 0,
        countryBonusPct: comp.countryBonusPct || 0,
        strategicBonus: comp.strategicBonus || 0,
        ethicBonusPct: comp.ethicBonusPct || 0,
        hasDepositBonus: comp.hasDepositBonus || false,
        effectiveEnginePph,
        workersHourlyPp,
        totalCombinedPph,
        totalHoursUntilFull,
        totalMinutesUntilFull,
        storageDaysOnly,
        storageHoursRemainder,
        storageMinutesRemainder,
        engineHoursUntilFull,
        engineDaysOnly,
        engineHoursRemainder,
        engineMinutesRemainder,
        uncollectedUnits,
        uncollectedValueCoins,
        concreteInvestedVal,
        steelInEngine,
        steelInStorage,
        totalCalculatedWorth,
        growth24hCoins: Number(growth24hCoins.toFixed(2)),
        growth24hPct: Number(growth24hPct.toFixed(2)),
        priceChange24h: itemPriceChange,
        nextEngineTier,
        engineUpgradeSteel,
        engineUpgradeCoins,
        engineExtraProfitDaily,
        engineExtraPph,
        engineExtraDailyPp,
        enginePaybackDays,
        nextStorageTier,
        storageUpgradeSteel,
        storageExtraCapacity,
        storageExtraEngineHours
      };
    });
  }, [portfolioOverview, prices, priceChanges24h]);

  // Filtered companies based on staffFilter: 'all' | 'withEmployees' | 'withoutEmployees'
  const filteredCompanies = useMemo(() => {
    if (staffFilter === 'withEmployees') {
      return analyzedCompanies.filter(c => c.hasEmployees);
    }
    if (staffFilter === 'withoutEmployees') {
      return analyzedCompanies.filter(c => !c.hasEmployees);
    }
    return analyzedCompanies;
  }, [analyzedCompanies, staffFilter]);

  // Active company
  const activeCompany = useMemo(() => {
    return filteredCompanies.find(c => c.id === effectiveSelectedId) 
      || analyzedCompanies.find(c => c.id === effectiveSelectedId) 
      || filteredCompanies[0] 
      || analyzedCompanies[0];
  }, [filteredCompanies, analyzedCompanies, effectiveSelectedId]);

  // Guiding Product Theme (Grey, Green, Blue, Purple)
  const activeTheme = useMemo(() => getCompanyTheme(activeCompany), [activeCompany]);

  // Combined workforce statistics for active company (mathematically aligned with zero double-counting)
  const combinedWorkforceStats = useMemo(() => {
    const workers = activeCompany?.enrichedWorkers || [];
    if (workers.length === 0) return null;
    const combinedDailySalary = workers.reduce((sum, w) => sum + (w.dailyWage || w.dailySalary || 0), 0);
    const totalOutputPp = workers.reduce((sum, w) => sum + (w.dailyOutputPp || (w.hourlyOutputPp ? w.hourlyOutputPp * 24 : 0)), 0);
    const combinedDailyRevenue = workers.reduce((sum, w) => sum + (w.dailyProductionValue || 0), 0);
    const combinedDailyProfit = combinedDailyRevenue - combinedDailySalary;
    const totalProdStat = workers.reduce((sum, w) => sum + (w.breakdown?.production?.total ?? ((w.baseProduction || 0) + (w.trainedProduction || 0))), 0);
    return {
      count: workers.length,
      combinedDailySalary,
      totalOutputPp,
      combinedDailyRevenue,
      combinedDailyProfit,
      totalProduction: totalProdStat,
    };
  }, [activeCompany?.enrichedWorkers]);

  // Whole-portfolio workers for cross-facility synergy searches
  const allPortfolioWorkers = useMemo(() => {
    const list = [];
    (analyzedCompanies || []).forEach(c => {
      (c.enrichedWorkers || c.employees || []).forEach(w => {
        const workerNat = resolveCountry(w.nationality || w.nationalityCode || w.nationalityId || w.countryCode || w.country);
        const wCountryCode = workerNat?.code && workerNat.code !== 'HQ' ? workerNat.code : 'HQ';

        list.push({
          ...w,
          companyName: c.name,
          companyId: c.id,
          countryCode: wCountryCode,
          countryName: workerNat?.name || getCountryName(wCountryCode),
        });
      });
    });
    return list;
  }, [analyzedCompanies]);

  // Safe active worker index for carousel
  const validWorkerIdx = Math.min(
    activeWorkerIdx,
    Math.max(0, (activeCompany?.enrichedWorkers?.length || 1) - 1)
  );
  const currentWorker = activeCompany?.enrichedWorkers?.[validWorkerIdx];
  const totalRosterWorkers = activeCompany?.enrichedWorkers?.length || 0;
  const nextRosterWorker = totalRosterWorkers > 1 
    ? activeCompany.enrichedWorkers[(validWorkerIdx + 1) % totalRosterWorkers] 
    : null;
  const nextRosterWorkerIdx = totalRosterWorkers > 1 
    ? (validWorkerIdx + 1) % totalRosterWorkers 
    : null;
  const prevRosterWorker = totalRosterWorkers > 2 
    ? activeCompany.enrichedWorkers[(validWorkerIdx - 1 + totalRosterWorkers) % totalRosterWorkers] 
    : null;
  const prevRosterWorkerIdx = totalRosterWorkers > 2 
    ? (validWorkerIdx - 1 + totalRosterWorkers) % totalRosterWorkers 
    : null;

  // Handlers for company edits
  const handleUpdate = (id, key, val) => {
    setCompanies(prev => prev.map(c => c.id === id ? { ...c, [key]: val } : c));
  };

  const handleDelete = (id) => {
    if (companies.length <= 1) return;
    setCompanies(prev => prev.filter(c => c.id !== id));
    setSelectedCompanyId(companies.find(c => c.id !== id)?.id || companies[0].id);
  };

  // Live refresh of currently active facility and empire directly from WarEra API
  const handleRefreshActiveCompany = async () => {
    if (isRefreshingLive) return;
    setIsRefreshingLive(true);
    const loadingId = startLoading('Refreshing live company…');
    try {
      // 1. Fetch latest live prices & order books across all commodities
      if (onRefreshPrices) {
        await onRefreshPrices();
      }

      // 2. Fetch latest user dossier & facilities
      if (user?._id) {
        const freshDossier = await api.resolveUserFull(user._id);
        if (freshDossier?.companies && freshDossier.companies.length > 0) {
          const ppMoney = await api.getPpMoneyCached();
          const mapped = freshDossier.companies.map((c, i) => mapCompanyFromDossier(c, i, freshDossier.user, ppMoney));
          setCompanies(mapped);
          if (onUpdateDossier) {
            skipDossierEffectRef.current = freshDossier;
            onUpdateDossier(freshDossier);
          }
        }
      } else if (activeCompany) {
        const targetId = activeCompany._id || activeCompany.id;
        if (targetId && /^[a-f\d]{24}$/i.test(targetId)) {
          const fresh = await api.getCompanyFull(targetId, user);
          if (fresh) {
            const ppMoney = await api.getPpMoneyCached();
            const mapped = mapCompanyFromDossier(fresh, 0, user, ppMoney);
            setCompanies(prev => prev.map(c => (c.id === targetId || c._id === targetId) ? mapped : c));
          }
        }
      }

      // Refresh 24h market price changes
      try {
        const itemCodes = RECIPES.map(r => r.id);
        const changes = await api.get24hPriceChanges(itemCodes);
        if (changes && Object.keys(changes).length > 0) {
          setPriceChanges24h(changes);
        }
      } catch (err) {
        console.warn('Failed to refresh 24h prices:', err);
      }
    } catch (e) {
      console.warn('Live refresh failed:', e);
    } finally {
      stopLoading(loadingId);
      setIsRefreshingLive(false);
    }
  };

  // Expose refresh to parent (header icon)
  useEffect(() => {
    onRegisterRefresh?.(() => handleRefreshActiveCompany());
  }, [onRegisterRefresh]);

  // Notify parent of refreshing state
  useEffect(() => {
    onPortfolioRefreshingChange?.(isRefreshingLive);
  }, [isRefreshingLive, onPortfolioRefreshingChange]);

  // Notify parent of listing view state
  useEffect(() => {
    onListingViewChange?.(viewMode === 'listing');
  }, [viewMode, onListingViewChange]);

  // Dynamic fill theme for warehouse storage
  const storageFillTheme = useMemo(() => {
    const pct = activeCompany?.currentFillPct || 0;
    const isFull = activeCompany?.isStorageFull || pct >= 100;

    if (isFull) {
      return {
        badgeText: 'Storage Full',
        badgeClass: 'bg-rose-200 text-rose-900 border border-rose-300 font-extrabold',
        timerColor: 'text-rose-700',
        bannerBg: 'bg-rose-500/15 border-rose-500/40 text-rose-950',
        liquidGradient: 'from-rose-600 via-red-600 to-rose-500',
        capColor: 'bg-rose-500',
      };
    }
    if (pct >= 90) {
      return {
        badgeText: 'Near Capacity',
        badgeClass: 'bg-rose-100 text-rose-800',
        timerColor: 'text-rose-600',
        bannerBg: 'bg-rose-500/10 border-rose-500/30 text-rose-900',
        liquidGradient: 'from-rose-600 via-red-500 to-amber-500',
        capColor: 'bg-rose-400/80',
      };
    }
    if (pct >= 75) {
      return {
        badgeText: 'Filling Fast',
        badgeClass: 'bg-orange-100 text-orange-800',
        timerColor: 'text-orange-600',
        bannerBg: 'bg-orange-500/10 border-orange-500/30 text-orange-900',
        liquidGradient: 'from-orange-600 via-amber-500 to-yellow-400',
        capColor: 'bg-orange-400/80',
      };
    }
    if (pct >= 50) {
      return {
        badgeText: 'Moderate Fill',
        badgeClass: 'bg-amber-100 text-amber-800',
        timerColor: 'text-amber-600',
        bannerBg: 'bg-amber-500/10 border-amber-500/30 text-amber-900',
        liquidGradient: 'from-amber-600 via-yellow-500 to-amber-400',
        capColor: 'bg-amber-400/70',
      };
    }
    return {
      badgeText: 'Optimal Capacity',
      badgeClass: activeTheme.badgeBg || 'bg-emerald-100 text-emerald-800',
      timerColor: activeTheme.accentText || 'text-emerald-600',
      bannerBg: `${activeTheme.cardHeaderBg} border ${activeTheme.cardBorder}`,
      liquidGradient: activeTheme.liquidGradient || 'from-emerald-600 via-teal-500 to-cyan-500',
      capColor: 'opacity-90',
    };
  }, [activeCompany?.currentFillPct, activeCompany?.isStorageFull, activeTheme]);

  return (
    <div ref={topRef} className={`flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-8 select-none ${viewMode === 'details' ? 'py-2.5 sm:py-3 space-y-3' : 'py-6 space-y-8'}`}>
      {focusLoading ? (
        <div className="py-20 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading company…
        </div>
      ) : focusError ? (
        <div className="py-20 text-center space-y-3">
          <p className="text-sm text-rose-600">{focusError}</p>
          <button
            type="button"
            onClick={() => setFocusError('')}
            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold"
          >
            Back to portfolio
          </button>
        </div>
      ) : (
      <>
      {(viewMode === 'listing' || section === 'compare' || section === 'workers') && (
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl w-fit">
          <button
            type="button"
            onClick={() => changeSection('companies')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              section === 'companies' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Companies
          </button>
          <button
            type="button"
            onClick={() => changeSection('workers')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              section === 'workers' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Workers
          </button>
          <button
            type="button"
            onClick={() => changeSection('compare')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition ${
              section === 'compare' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Compare players
          </button>
        </div>
      )}

      {section === 'compare' ? (
        <PortfolioCompare currentUser={user} currentDossier={dossier} ppMoney={ppMoney} />
      ) : section === 'workers' ? (
        <WorkersSection companies={analyzedCompanies} />
      ) : viewMode === 'listing' ? (
        <StockExchangeListing
          companies={analyzedCompanies}
          user={user}
          dossier={dossier}
          portfolioTotals={portfolioOverview?.totals}
          ownerLabor={portfolioOverview?.ownerLabor}
          supplyChainLedger={portfolioOverview?.supplyChainLedger}
          prices={prices}
          ppMoney={ppMoney}
          priceChanges24h={priceChanges24h}
          onSelectCompany={(compId) => {
            openCompanyDetails(compId);
            window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
            if (topRef.current?.parentElement) {
              topRef.current.parentElement.scrollTop = 0;
            }
          }}
          onRefreshLive={handleRefreshActiveCompany}
          isRefreshingLive={isRefreshingLive}
          onInitialReady={() => markInitialReady('location')}
          managementLevel={managementLevel}
          maxHiringSlots={maxHiringSlots}
        />
      ) : (
        <CompanyDetails
          company={activeCompany}
          theme={activeTheme}
          onBack={closeCompanyDetails}
          onOpenPlayer={onOpenPlayer}
        />
      )}
      </>
      )}





    </div>
  );
}
