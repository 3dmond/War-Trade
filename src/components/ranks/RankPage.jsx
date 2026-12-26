import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Trophy,
  Zap,
  Coins,
  Users,
  Building2,
  Wallet,
  Loader2,
  ChevronDown,
  Check,
  Globe,
  Plus,
  UserPlus,
  UserCheck
} from 'lucide-react';
import { api } from '../../services/wareraApi';
import CompanyBreakdown from './CompanyBreakdown';
import { WorkerDetailPopup } from '../portfolio/CompanyWorkforce';
import {
  AGE_PRESETS,
  SEX_OPTIONS,
  buildRankings,
  buildRankHistory,
  snapshotPlayers,
  filterWorkers,
  snapshotWorkers,
  scanSinglePlayer
} from '../../services/rankEngine';
import { ensureNames, mergeRankStates, useCountriesRank, cancelCountryScan } from '../../services/rankStore';
import { readRankMeta, writeRankMeta } from '../../services/rankCache';
import { useWealthRanking } from '../../services/rankingStore';
import { openUserProfile } from '../../services/userProfileStore';
import { trackLoading } from '../../services/loadingStore';
import LoadingToast from '../common/LoadingToast';
import { useCountriesNetWorth } from '../../services/netWorthStore';
import { getCountryFlag } from '../../data/wareraCountries';
import { WARERA_COUNTRIES } from '../../data/wareraCountriesData';
import CountryMenu from './CountryMenu';
import { applyCountryToggle } from './countryToggle';
import { REGIONS, REGION_BY_ID, isContinent, subregionIdsOf, continentOf } from '../../data/countryRegions';
import { RECIPES } from '../../data/gameData';


// The wealth parts a citizen can be ranked by. Total is the whole net worth:
// companies + items + weapons + equipments + money.
const NET_METRICS = [
  { id: 'total', label: 'Total' },
  { id: 'companies', label: 'Companies' },
  { id: 'items', label: 'Items' },
  { id: 'weapons', label: 'Weapons' },
  { id: 'equipments', label: 'Equipment' },
  { id: 'money', label: 'Cash' }
];

const BOARDS = [
  {
    id: 'playerNetWorth',
    label: 'Citizen Net Worth',
    short: 'Net worth',
    icon: Wallet,
    type: 'netWorth',
    unit: 'BTC'
  },
  {
    id: 'playerProduction',
    label: 'Citizen Production',
    short: 'Production',
    icon: Zap,
    type: 'player',
    metricKey: 'production',
    unit: 'PP/day'
  },
  {
    id: 'playerProfit',
    label: 'Citizen Profit',
    short: 'Profit',
    icon: Coins,
    type: 'player',
    metricKey: 'profit',
    unit: 'per day'
  },
  {
    id: 'workers',
    label: 'Workers',
    short: 'Workers',
    icon: Users,
    type: 'worker',
    metricKey: 'production',
    unit: 'PP/day'
  },
  {
    id: 'companyProfit',
    label: 'Companies',
    short: 'Companies',
    icon: Building2,
    type: 'company',
    metricKey: 'profit',
    unit: 'per day'
  }
];

const ITEM_NAMES = RECIPES.reduce((acc, r) => {
  acc[r.id] = r.name;
  return acc;
}, {});

function pageSizeFor(start) {
  if (start === 0) return 30;
  if (start < 50) return 50 - start;
  if (start < 1000) return 50;
  return 100;
}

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

function timeAgo(timestamp) {
  if (!timestamp) return 'not synced yet';
  const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
  if (seconds < 45) return 'just now';
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`;
  return `${Math.round(seconds / 3600)} h ago`;
}

function initials(name) {
  return (name || '?').replace(/[^a-zA-Z0-9]/g, '').charAt(0).toUpperCase() || '?';
}

// Money: green when it grows, red when it falls, blue when it is zero.
function moneyTone(value) {
  const v = typeof value === 'number' ? value : 0;
  if (v > 0) return 'text-emerald-700';
  if (v < 0) return 'text-rose-600';
  return 'text-blue-600';
}

// A whole-row tint for a rank move. Light, so the text stays easy to read.
function rowTone(previous, rank) {
  if (!previous || previous === rank) return '';
  return previous > rank ? 'bg-emerald-50' : 'bg-rose-50';
}

function Avatar({ src, name, size = 'w-7 h-7' }) {
  if (src) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        className={`${size} rounded-full object-cover shrink-0 border border-slate-200 bg-slate-100`}
      />
    );
  }
  return (
    <div className={`${size} rounded-full bg-slate-900 text-white flex items-center justify-center text-[10px] font-black shrink-0`}>
      {initials(name)}
    </div>
  );
}

function RankBadge({ rank }) {
  const base = 'inline-flex items-center justify-center w-7 h-7 rounded-lg text-[11px] font-black font-mono border';
  if (rank === 1) return <span className={`${base} bg-amber-100 text-amber-800 border-amber-300`}>1</span>;
  if (rank === 2) return <span className={`${base} bg-slate-100 text-slate-700 border-slate-300`}>2</span>;
  if (rank === 3) return <span className={`${base} bg-orange-100 text-orange-800 border-orange-300`}>3</span>;
  return <span className={`${base} bg-slate-50 text-slate-500 border-slate-200`}>{rank}</span>;
}

function RankMove({ previous, rank }) {
  if (!previous || previous === rank) return null;
  const delta = previous - rank;
  return (
    <span
      title={`Was #${previous} on the previous scan`}
      className={`text-[9px] font-bold font-mono ${delta > 0 ? 'text-emerald-600' : 'text-rose-500'}`}
    >
      {delta > 0 ? '▲' : '▼'}{Math.abs(delta)}
    </span>
  );
}

function Flag({ code }) {
  if (!code) return <span className="text-slate-300">🌐</span>;
  return <span className="mr-1.5">{getCountryFlag(code) || '🌐'}</span>;
}

function EmptyState({ text }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center p-10 text-slate-500">
      <Trophy className="w-8 h-8 text-slate-300 mb-3" />
      <p className="text-sm max-w-md">{text}</p>
    </div>
  );
}

export default function RankPage({ currentUser, onOpenCompany, onOpenPlayer }) {
  const [countries, setCountries] = useState([]);
  const [countryIds, setCountryIds] = useState(null);
  const [countryMenuOpen, setCountryMenuOpen] = useState(false);
  const [addCountryMenuOpen, setAddCountryMenuOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const [countryLimitOpen, setCountryLimitOpen] = useState(false);
  const countryMenuRef = useRef(null);
  const addCountryMenuRef = useRef(null);
  // Drop the current synced player into the selected country rankings.
  const [dropPlayer, setDropPlayer] = useState(false);
  const [droppedPlayerData, setDroppedPlayerData] = useState({
    userId: null,
    record: null,
    wealth: null,
    loading: false,
    error: ''
  });
  // A fresh page load always starts from the default local country selection.
  const [globalMode, setGlobalMode] = useState(false);
  const [globalSelected, setGlobalSelected] = useState(false);
  const [regionIds, setRegionIds] = useState([]);
  const [expandedContinents, setExpandedContinents] = useState(() => new Set());
  const [globalPanelOpen, setGlobalPanelOpen] = useState(false);
  const globalPanelRef = useRef(null);
  const pageScrollRef = useRef(null);
  const tableScrollRef = useRef(null);
  const [boardId, setBoardId] = useState('playerNetWorth');
  // Which part of net worth the citizen board ranks by.
  const [netMetric, setNetMetric] = useState('total');
  // Company board range: 'all' is the full ranking; numbers are top slices.
  const [companyRange, setCompanyRange] = useState('all');
  // One workers board, two sort filters. The same two columns stay on screen.
  const [workerMetric, setWorkerMetric] = useState('production');
  const [pageStart, setPageStart] = useState(0);
  const [prevNetRanks, setPrevNetRanks] = useState({});
  const [breakdownWealth, setBreakdownWealth] = useState({});
  const breakdownRequestedRef = useRef(new Set());
  const netCaptureRef = useRef(new Set());
  // Previous combined ranks for the current multi-country selection. The
  // latest completed combined history is kept in the device store, so the next
  // combined scan compares against it, not against one country's ranks.
  const [combinedPreviousRanks, setCombinedPreviousRanks] = useState(null);
  const combinedHistoryRef = useRef(null);
  const combinedScanningRef = useRef(false);
  const scanSelectionKeyRef = useRef(null);
  const [filters, setFilters] = useState({
    age: 'all',
    customMin: '',
    customMax: '',
    nationality: 'all',
    sex: 'all'
  });
  // Worker details popup, opened by clicking a worker on the Workers board.
  const [workerDetails, setWorkerDetails] = useState(null);
  const [workerLoadingId, setWorkerLoadingId] = useState(null);
  // Always start at the top when switching boards, pages, filters, or metrics.
  useEffect(() => {
    if (pageScrollRef.current) {
      pageScrollRef.current.scrollTop = 0;
    }
    if (tableScrollRef.current) {
      tableScrollRef.current.scrollTop = 0;
      tableScrollRef.current.scrollLeft = 0;
    }
  }, [boardId, pageStart, countryId, companyRange, netMetric, workerMetric, globalMode, globalSelected]);

  // Feedback while another player's profile loads from a name click.
  const [playerOpening, setPlayerOpening] = useState(null);
  const [linkError, setLinkError] = useState('');

  // Live country list (also carries current population for the header).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const live = await api.getAllCountries();
      if (cancelled) return;
      // The live list carries the current population. The stored list fills any
      // country the live call leaves out, so every country is always shown.
      const byId = new Map();
      (Array.isArray(live) ? live : []).forEach((c) => {
        if (!c?._id) return;
        byId.set(c._id, {
          id: c._id,
          name: c.name,
          code: (c.code || 'HQ').toUpperCase(),
          population: c.currentPopulation ?? null
        });
      });
      Object.values(WARERA_COUNTRIES).forEach((c) => {
        if (byId.has(c.id)) return;
        byId.set(c.id, { id: c.id, name: c.name, code: (c.code || 'HQ').toUpperCase(), population: null });
      });
      setCountries([...byId.values()].sort((a, b) => a.name.localeCompare(b.name)));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Local country selection, in the same order as the country list. With no
  // saved choice, start from the player's own country.
  const localCountries = useMemo(() => {
    if (countries.length === 0) return [];
    const homeId = currentUser?.country;
    const saved = (countryIds || []).filter((id) => countries.some((c) => c.id === id));
    const ordered = saved.filter((id) => id !== homeId);
    if (saved.includes(homeId)) ordered.push(homeId);
    if (ordered.length > 0) return countries.filter((c) => ordered.includes(c.id));
    const home = countries.find((c) => c.id === currentUser?.country);
    return [home || countries[0]];
  }, [countries, countryIds, currentUser?.country]);

  // Effective selection: local countries, or the Global option / selected
  // regions while global mode is on.
  const selectedCountries = useMemo(() => {
    if (countries.length === 0) return [];
    if (!globalMode) return localCountries;
    if (regionIds.length === 0) return localCountries;
    const codes = new Set();
    regionIds.forEach((id) => {
      (REGION_BY_ID[id]?.countries || []).forEach((code) => codes.add(code));
    });
    return countries.filter((c) => codes.has(c.code));
  }, [countries, localCountries, globalMode, regionIds]);
  const selectedIds = useMemo(() => selectedCountries.map((c) => c.id), [selectedCountries]);
  const selectedKey = selectedIds.join(',');
  const prevSelectedIdsRef = useRef([]);
  useEffect(() => {
    const prev = prevSelectedIdsRef.current || [];
    prev.forEach((id) => {
      if (!selectedIds.includes(id)) cancelCountryScan(id);
    });
    prevSelectedIdsRef.current = selectedIds;
  }, [selectedKey]);
  const selectedCountry = selectedCountries[0] || null;
  const allSelected = countries.length > 0 && selectedCountries.length === countries.length;
  const selectedPopulation = selectedCountries.some((c) => typeof c.population === 'number')
    ? selectedCountries.reduce((sum, c) => sum + (typeof c.population === 'number' ? c.population : 0), 0)
    : null;

  useEffect(() => {
    if (!countryIds && localCountries.length > 0) setCountryIds(localCountries.map((c) => c.id));
  }, [countryIds, localCountries]);

  // Close the single-country menu on a click outside it.
  useEffect(() => {
    if (!countryMenuOpen) return undefined;
    const onDown = (event) => {
      if (countryMenuRef.current && !countryMenuRef.current.contains(event.target)) {
        setCountryMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [countryMenuOpen]);

  // Close the Add country menu on a click outside it.
  useEffect(() => {
    if (!addCountryMenuOpen) return undefined;
    const onDown = (event) => {
      if (addCountryMenuRef.current && !addCountryMenuRef.current.contains(event.target)) {
        setAddCountryMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [addCountryMenuOpen]);

  // Close the global panel on a click outside it. The global scope stays on;
  // the globe button turns it off.
  useEffect(() => {
    if (!globalPanelOpen) return undefined;
    const onDown = (event) => {
      if (globalPanelRef.current && !globalPanelRef.current.contains(event.target)) {
        setGlobalPanelOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [globalPanelOpen]);

  const resetBoardView = () => {
    setCompanyRange('all');
    setFilters({ age: 'all', customMin: '', customMax: '', nationality: 'all', sex: 'all' });
  };

  const openLocalCountryMenu = () => {
    if (globalMode) {
      setGlobalMode(false);
      setGlobalPanelOpen(false);
      resetBoardView();
    }
    setAddCountryMenuOpen(false);
    setCountrySearch('');
    setCountryMenuOpen((open) => !open);
  };

  const openAddCountryMenu = () => {
    if (globalMode) {
      setGlobalMode(false);
      setGlobalPanelOpen(false);
      resetBoardView();
    }
    setCountryMenuOpen(false);
    setCountrySearch('');
    setAddCountryMenuOpen((open) => !open);
  };

  const selectSingleCountry = (id) => {
    if (globalMode) {
      setGlobalMode(false);
      setGlobalPanelOpen(false);
    }
    setCountryIds([id]);
    setCountryMenuOpen(false);
    setCountrySearch('');
    resetBoardView();
  };

  const toggleGlobalMode = () => {
    if (globalMode) {
      if (globalPanelOpen) {
        // The icon is an on/off switch between global and local search.
        setGlobalMode(false);
        setGlobalPanelOpen(false);
        resetBoardView();
      } else {
        setGlobalPanelOpen(true);
      }
      return;
    }
    setCountryMenuOpen(false);
    setAddCountryMenuOpen(false);
    setGlobalMode(true);
    setGlobalPanelOpen(true);
    resetBoardView();
  };

  const toggleCountry = (id) => {
    const localIds = localCountries.map((c) => c.id);
    setCountryIds((prev) => {
      const current = (prev || localIds).filter((x) => countries.some((c) => c.id === x));
      const { next, limitReached } = applyCountryToggle(current, id, currentUser?.country, 12);
      if (limitReached) setCountryLimitOpen(true);
      return next;
    });
    resetBoardView();
  };

  const toggleRegion = (id) => {
    if (isContinent(id)) return;
    const current = regionIds || [];
    if (current.includes(id)) {
      // Unselecting the only region returns to the player's own country.
      setGlobalMode(false);
      setGlobalPanelOpen(false);
      setRegionIds([]);
      setCountryIds(null);
      resetBoardView();
      return;
    }
    // Regions are single-choice (radio).
    setRegionIds([id]);
    resetBoardView();
  };

  // One shared scan per selected country. The results are merged into one
  // snapshot, so every board ranks the selected countries as one group.
  const rankStates = useCountriesRank(selectedCountries);
  const combinedKey = useMemo(() => [...selectedIds].sort().join(','), [selectedKey]);
  const combinedMetaKey = combinedKey ? `combined:${combinedKey}:ranks` : '';
  // Rank states change in place. Their version numbers make the merged result
  // stable between renders, so large worker and company lists are not rebuilt
  // for every click or keystroke.
  const statesKey = rankStates.map((state) => state.version || 0).join(',');
  const { snapshot, scanning, progress, error, names, previousRanks: singlePreviousRanks } = useMemo(
    () => mergeRankStates(selectedCountries, rankStates),
    // selectedKey and statesKey capture the inputs; rankStates holds live state objects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedKey, statesKey]
  );

  // Combined rank history: load the last combined scan for this selection,
  // capture it before a new scan starts, and save the new result when it ends.
  useEffect(() => {
    setPrevNetRanks({});
    netCaptureRef.current.clear();
    combinedScanningRef.current = false;
    if (selectedCountries.length < 2 || !combinedMetaKey) {
      combinedHistoryRef.current = null;
      setCombinedPreviousRanks(null);
      return undefined;
    }
    let cancelled = false;
    combinedHistoryRef.current = null;
    setCombinedPreviousRanks(null);
    readRankMeta(combinedMetaKey).then((stored) => {
      if (cancelled) return;
      combinedHistoryRef.current = stored || null;
      // A scan may have started before the stored history arrived. Capture it
      // then, so the rank arrows still compare against the right baseline.
      if (combinedScanningRef.current) {
        setCombinedPreviousRanks((prev) => (prev === null ? (stored || null) : prev));
      } else {
        setCombinedPreviousRanks(stored || null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [combinedMetaKey, selectedCountries.length]);

  useEffect(() => {
    if (selectedCountries.length < 2) {
      combinedScanningRef.current = scanning;
      return;
    }
    if (scanning && !combinedScanningRef.current) {
      scanSelectionKeyRef.current = selectedKey;
      setCombinedPreviousRanks(combinedHistoryRef.current || null);
    }
    if (!scanning && combinedScanningRef.current && snapshot && combinedMetaKey) {
      // Only save history for the selection that actually scanned. A late
      // completion from a cancelled selection must not overwrite the new one.
      if (scanSelectionKeyRef.current === selectedKey) {
        const nextHistory = buildRankHistory(snapshot);
        combinedHistoryRef.current = nextHistory;
        writeRankMeta(combinedMetaKey, nextHistory);
      }
    }
    combinedScanningRef.current = scanning;
  }, [scanning, selectedCountries.length, snapshot, combinedMetaKey]);

  const previousRanks = selectedCountries.length > 1 ? combinedPreviousRanks : singlePreviousRanks;

  const filteredCountryOptions = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter((c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q));
  }, [countries, countrySearch]);

  const board = BOARDS.find((b) => b.id === boardId) || BOARDS[0];

  const currentUserId = currentUser?._id || currentUser?.id || null;
  const playerAlreadyInSelection = Boolean(
    currentUserId && (selectedIds.includes(currentUser?.country) || snapshot?.players?.[currentUserId])
  );

  // When "Drop player in search" is active and the current player is not in
  // the selected countries, scan just that player's companies and net worth.
  useEffect(() => {
    if (!dropPlayer || !currentUserId || playerAlreadyInSelection) return undefined;
    if (droppedPlayerData.userId === currentUserId && droppedPlayerData.record && droppedPlayerData.wealth) {
      return undefined;
    }
    let cancelled = false;
    setDroppedPlayerData((prev) => ({ ...prev, userId: currentUserId, loading: true, error: '' }));
    Promise.all([
      scanSinglePlayer(currentUserId),
      api.getUsersWealth([currentUserId]).catch(() => ({}))
    ])
      .then(([record, wealthMap]) => {
        if (cancelled) return;
        setDroppedPlayerData({
          userId: currentUserId,
          record,
          wealth: wealthMap?.[currentUserId] || null,
          loading: false,
          error: record ? '' : 'Could not load player stats.'
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setDroppedPlayerData((prev) => ({
          ...prev,
          userId: currentUserId,
          loading: false,
          error: err?.message || 'Could not load player stats.'
        }));
      });
    return () => {
      cancelled = true;
    };
  }, [
    dropPlayer,
    currentUserId,
    playerAlreadyInSelection,
    droppedPlayerData.userId,
    droppedPlayerData.record,
    droppedPlayerData.wealth
  ]);

  const countryById = useMemo(() => {
    const map = {};
    countries.forEach((c) => { map[c.id] = c; });
    return map;
  }, [countries]);

  const isPlayerDroppedIn = Boolean(
    dropPlayer
    && currentUserId
    && !playerAlreadyInSelection
    && droppedPlayerData.userId === currentUserId
    && droppedPlayerData.record
  );

  const effectiveSnapshot = useMemo(() => {
    if (!snapshot) return snapshot;
    if (!isPlayerDroppedIn) return snapshot;
    const homeMeta = countryById[currentUser?.country];
    return {
      ...snapshot,
      players: {
        ...(snapshot.players || {}),
        [currentUserId]: {
          ...droppedPlayerData.record,
          id: currentUserId,
          countryId: currentUser?.country || null,
          countryCode: homeMeta?.code || currentUser?.countryCode || 'HQ',
          countryName: homeMeta?.name || 'Dropped in',
          isDroppedIn: true
        }
      }
    };
  }, [
    snapshot,
    isPlayerDroppedIn,
    currentUserId,
    droppedPlayerData.record,
    countryById,
    currentUser?.country,
    currentUser?.countryCode
  ]);

  // Reset to the first page when the countries, board or company range changes.
  useEffect(() => {
    setPageStart(0);
  }, [selectedKey, board?.id, companyRange]);

  // Ranks state is never persisted: a page reload returns to the default view.
  const rankings = useMemo(
    () => buildRankings(effectiveSnapshot, filters, workerMetric),
    [effectiveSnapshot, filters, workerMetric]
  );

  // Total net worth uses the game's own global userWealth ranking. It arrives
  // in 50-entry pages, so the top rows show at once and later pages load only
  // when the table asks for them. Other net worth parts read live profiles only
  // while one of those metrics is open.
  // Use the game's global ranking only for the whole world. For a selected
  // region or a few countries, rank by the scanned citizens instead, so the
  // scan stays fast and the rank is regional.
  // No global or continental ranking any more: regions are the largest scope.
  const useRankingTotal = false;
  const needsWealth = board.type === 'netWorth';
  const rankingNeeded = useRankingTotal ? pageStart + pageSizeFor(pageStart) : 0;
  const ranking = useWealthRanking({
    countryIds: selectedIds,
    allSelected,
    minRows: rankingNeeded,
    enabled: useRankingTotal
  });

  const citizenKey = effectiveSnapshot ? Object.keys(effectiveSnapshot.players || {}).sort().join(',') : '';
  const citizenIds = useMemo(() => (citizenKey ? citizenKey.split(',') : []), [citizenKey]);
  const wealthCountryIds = useMemo(
    () => (needsWealth ? selectedIds : []),
    [needsWealth, selectedKey]
  );
  const idsByCountry = useMemo(() => {
    if (!needsWealth || !snapshot) return {};
    const map = {};
    Object.values(snapshot.players || {}).forEach((p) => {
      if (!p.countryId) return;
      if (!map[p.countryId]) map[p.countryId] = [];
      map[p.countryId].push(p.id);
    });
    return map;
  }, [snapshot, needsWealth]);
  const { wealth: countryWealth, loading: wealthLoading, error: wealthError } = useCountriesNetWorth(
    wealthCountryIds,
    idsByCountry
  );
  const wealth = useMemo(() => {
    if (!isPlayerDroppedIn || !droppedPlayerData.wealth) return countryWealth;
    if (countryWealth?.[currentUserId]) return countryWealth;
    return { ...(countryWealth || {}), [currentUserId]: droppedPlayerData.wealth };
  }, [countryWealth, isPlayerDroppedIn, currentUserId, droppedPlayerData.wealth]);
  // Rank by total first, so other filters can show how far a citizen moves.
  const totalRanks = useMemo(() => {
    if (!effectiveSnapshot || useRankingTotal) return {};
    const map = {};
    citizenIds
      .map((id) => ({ id, value: typeof wealth?.[id]?.total === 'number' ? wealth[id].total : 0 }))
      .sort((a, b) => b.value - a.value)
      .forEach((row, index) => { map[row.id] = index + 1; });
    return map;
  }, [wealth, citizenIds, effectiveSnapshot, useRankingTotal]);

  const netRows = useMemo(() => {
    if (useRankingTotal) {
      const players = snapshot?.players || {};
      const seen = new Set();
      const list = [];
      ranking.items.forEach((item) => {
        if (!item?.user || seen.has(item.user)) return;
        if (!allSelected && !selectedIds.includes(item.country)) return;
        seen.add(item.user);
        const meta = countryById[item.country];
        const player = players[item.user];
        list.push({
          id: item.user,
          wealth: breakdownWealth[item.user] || null,
          value: item.value,
          totalRank: item.rank || null,
          countryId: item.country,
          countryCode: meta?.code || player?.countryCode,
          countryName: meta?.name || player?.countryName,
          rank: item.rank || 0
        });
      });
      if (allSelected) {
        list.sort((a, b) => (a.rank || 0) - (b.rank || 0));
      } else {
        list.sort((a, b) => (b.value || 0) - (a.value || 0) || (a.totalRank || 0) - (b.totalRank || 0));
        list.forEach((row, index) => { row.rank = index + 1; });
      }
      return list;
    }
    if (!effectiveSnapshot) return [];
    const list = [];
    citizenIds.forEach((id) => {
      const stats = wealth?.[id] || null;
      const value = stats && typeof stats[netMetric] === 'number' ? stats[netMetric] : -Infinity;
      const player = effectiveSnapshot.players?.[id] || {};
      list.push({
        id,
        wealth: stats,
        value,
        totalRank: totalRanks[id] || null,
        countryId: player.countryId,
        countryCode: player.countryCode,
        countryName: player.countryName,
        isDroppedIn: Boolean(player.isDroppedIn)
      });
    });
    list.sort((a, b) => b.value - a.value);
    return list.map((row, index) => ({ ...row, rank: index + 1 }));
  }, [
    useRankingTotal,
    ranking.items,
    allSelected,
    selectedIds,
    countryById,
    breakdownWealth,
    effectiveSnapshot,
    wealth,
    citizenIds,
    netMetric,
    totalRanks
  ]);
  const netWorthLoading = useRankingTotal ? ranking.loading : wealthLoading;
  const netWorthError = useRankingTotal ? ranking.error : wealthError;

  // Company board: full ranking plus visual breakdown ranges. A range is only
  // offered when the country has at least that many companies. Below 30
  // companies the breakdown section and its range filter stay hidden.
  const allCompanyRows = rankings.companyProfit || [];
  const COMPANY_STOPS = [30, 50, 100, 500, 1000];
  const companyStops = COMPANY_STOPS.filter((n) => allCompanyRows.length >= n);
  const showCompanyBreakdown = board.type === 'company' && allCompanyRows.length >= 30;
  const effectiveCompanyRange = companyRange === 'all' || companyRange === 'overview' || companyStops.includes(companyRange)
    ? companyRange
    : 'all';
  const companySliceRows = useMemo(
    () => (board.type === 'company' && typeof effectiveCompanyRange === 'number'
      ? allCompanyRows.slice(0, effectiveCompanyRange)
      : allCompanyRows),
    [board.type, effectiveCompanyRange, allCompanyRows]
  );
  // Overview is the full visual breakdown only. Total Rank is the full table only.
  const companyBreakdownRows = effectiveCompanyRange === 'overview'
    ? allCompanyRows
    : typeof effectiveCompanyRange === 'number'
      ? companySliceRows
      : [];
  const showCompanyBreakdownNow = board.type === 'company'
    && showCompanyBreakdown
    && effectiveCompanyRange !== 'all'
    && companyBreakdownRows.length > 0;
  // Only Total Rank shows the company ranking table. Overview and every Top
  // range show the visual breakdown only, so the table is not repeated.
  const companyRows = board.type === 'company' && effectiveCompanyRange !== 'all'
    ? []
    : companySliceRows;
  const companyRangeLabel = effectiveCompanyRange === 'overview'
    ? 'Overview'
    : `Top ${effectiveCompanyRange}`;

  const rows = board.type === 'worker'
    ? (rankings.workerRows || [])
    : board.type === 'netWorth'
      ? netRows
      : board.type === 'company'
        ? companyRows
        : (rankings[boardId] || []);
  const pageSize = pageSizeFor(pageStart);
  const scannedCitizens = snapshot ? Object.keys(snapshot.players || {}).length : 0;
  const totalRowCount = useRankingTotal
    ? Math.max(rows.length, allSelected ? (ranking.count || 0) : (selectedPopulation ?? scannedCitizens))
    : rows.length;
  const pageEnd = Math.min(pageStart + pageSize, totalRowCount);
  const visibleRows = useMemo(
    () => rows.slice(pageStart, Math.min(pageEnd, rows.length)),
    [rows, pageStart, pageEnd]
  );

  // The breakdown columns of the top rows fill in from live profiles right
  // after the game total shows. Only the rows on screen are read.
  const breakdownKey = useRankingTotal ? visibleRows.map((row) => row.id).join(',') : '';
  useEffect(() => {
    if (!breakdownKey) return;
    const ids = breakdownKey.split(',').filter((id) => id && !breakdownRequestedRef.current.has(id));
    if (ids.length === 0) return;
    ids.forEach((id) => breakdownRequestedRef.current.add(id));
    api.getUsersWealth(ids).then((next) => {
      if (Object.keys(next).length === 0) return;
      setBreakdownWealth((prev) => ({ ...prev, ...next }));
    });
  }, [breakdownKey]);

  const boundaries = [];
  let boundaryCursor = 0;
  while (boundaryCursor < totalRowCount) {
    boundaries.push(boundaryCursor);
    boundaryCursor += pageSizeFor(boundaryCursor);
    if (boundaryCursor >= totalRowCount) break;
  }
  const prevStart = boundaries.filter((b) => b < pageStart).pop() ?? 0;

  // Remember the net worth order before a fresh scan, so the next result can
  // show how far each citizen moved.
  // Remember the order before a fresh scan, so a later scan can show real moves.
  // Do this only when a scan starts, not while rows stream in, to avoid false skips.
  useEffect(() => {
    if (!scanning) {
      netCaptureRef.current.clear();
      return;
    }
    // Total net worth never shows progression, so do not capture a reference.
    if (netMetric === 'total') return;
    if (board.type !== 'netWorth' || netRows.length === 0) return;
    const key = `${selectedKey}:${netMetric}`;
    if (netCaptureRef.current.has(key)) return;
    netCaptureRef.current.add(key);
    const map = {};
    netRows.forEach((row) => { map[row.id] = row.rank; });
    setPrevNetRanks((prev) => ({ ...prev, [netMetric]: map }));
  }, [scanning, board.type, netMetric, netRows, selectedKey]);
  const metricKey = board.type === 'worker' ? workerMetric : (board.metricKey || board.metric);
  // Revenue and salaries live in the player history bucket.
  const historyType = board.type === 'companyMoney'
    ? 'company'
    : board.type === 'playerMoney'
      ? 'player'
      : board.type;
  const historyMetric = board.type === 'companyMoney'
    ? (board.metric === 'dailyWage' ? 'salaries' : 'revenue')
    : board.type === 'playerMoney'
      ? (board.metric === 'dailySalary' ? 'salaries' : 'revenue')
      : metricKey;

  const snapshotWorkerRows = useMemo(
    () => (effectiveSnapshot ? snapshotWorkers(effectiveSnapshot) : []),
    [effectiveSnapshot]
  );
  const allWorkers = useMemo(
    () => filterWorkers(snapshotWorkerRows, filters),
    [snapshotWorkerRows, filters]
  );
  const nationalityOptions = useMemo(() => {
    const map = new Map();
    snapshotWorkerRows.forEach((w) => {
      if (!w.nationalityId || map.has(w.nationalityId)) return;
      map.set(w.nationalityId, {
        id: w.nationalityId,
        label: w.nationalityName || 'Unknown',
        code: w.nationalityCode
      });
    });
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [snapshotWorkerRows]);
  const breakdownWorkers = useMemo(() => {
    if (!showCompanyBreakdownNow) return [];
    const ids = new Set(companyBreakdownRows.map((c) => c.id));
    return snapshotWorkerRows.filter((w) => ids.has(w.companyId));
  }, [showCompanyBreakdownNow, companyBreakdownRows, snapshotWorkerRows]);

  const playersForTotals = snapshot ? snapshotPlayers(snapshot) : [];
  const totals = {
    citizens: playersForTotals.length,
    workers: playersForTotals.reduce((sum, p) => sum + (p.workerCount || 0), 0),
    companies: playersForTotals.reduce((sum, p) => sum + (p.companyCount || 0), 0),
    profit: playersForTotals.reduce((sum, p) => sum + (p.dailyProfit || 0), 0)
  };

  // Ask each country's store for the names on screen, so every row gets its
  // name and photo. The shared store keeps them for next time.
  // Names are shared by id. For a multi-country view, one selected country
  // store fetches the names on screen in one batch instead of one call per
  // country shown in the rows.
  const ensureNamesFor = (playerIds, companyIds) => {
    const host = selectedIds[0];
    if (!host) return;
    ensureNames(host, { players: playerIds, companies: companyIds });
  };

  useEffect(() => {
    if (!effectiveSnapshot && !useRankingTotal) return;
    const playerIds = new Set();
    const companyIds = new Set();
    visibleRows.forEach((row) => {
      if (board.type === 'worker') {
        playerIds.add(row.ownerId);
        companyIds.add(row.companyId);
      } else if (board.type === 'company' || board.type === 'companyMoney') {
        playerIds.add(row.ownerId);
        companyIds.add(row.id);
      } else {
        playerIds.add(row.id);
        if (row.bestCompanyPpId) companyIds.add(row.bestCompanyPpId);
        if (row.bestCompanyProfitId) companyIds.add(row.bestCompanyProfitId);
      }
    });
    ensureNamesFor([...playerIds], [...companyIds]);
  }, [effectiveSnapshot, board.id, selectedKey, visibleRows, useRankingTotal]);

  const playerName = (id) => names[`p:${id}`] || (id === currentUserId ? currentUser?.username : '') || '…';
  const playerAvatar = (id) => names[`pa:${id}`] || (id === currentUserId ? currentUser?.avatarUrl : '') || '';
  const companyName = (id) => names[`c:${id}`] || '…';
  const previousRank = (id) => previousRanks?.[historyType]?.[historyMetric]?.[id] || null;

  const multiScan = selectedCountries.length > 1;
  const loadedCountryCount = rankStates.filter((state) => state?.snapshot && !state.scanning).length;
  const scanningCountryCount = rankStates.filter((state) => state?.scanning).length;
  const scanTotal = multiScan && selectedPopulation !== null ? selectedPopulation : progress.total;
  const progressPct = scanTotal > 0 ? Math.min(100, Math.round((progress.done / scanTotal) * 100)) : 0;

  const scanTitle = progress.phase === 'citizens'
    ? `Reading citizens… ${loadedCountryCount}/${selectedCountries.length}`
    : `Scanning ${loadedCountryCount}/${selectedCountries.length}`;
  const scanDetail = multiScan
    ? (progress.phase === 'citizens'
      ? `Combined: ${progress.total.toLocaleString()} citizens found across ${selectedCountries.length} countries · ${loadedCountryCount}/${selectedCountries.length} countries done`
      : `Combined: ${progress.done.toLocaleString()} / ${scanTotal.toLocaleString()} citizens across ${selectedCountries.length} countries · ${loadedCountryCount}/${selectedCountries.length} countries done`)
    : (progress.phase === 'citizens'
      ? `${progress.total.toLocaleString()} citizens found`
      : `${progress.done.toLocaleString()} / ${progress.total.toLocaleString()} citizens`);
  const workerBoard = board.type === 'worker';

  const activeRegionNames = globalMode
    ? regionIds.map((id) => REGION_BY_ID[id]?.name).filter(Boolean)
    : [];
  const globalScopeLabel = activeRegionNames.length === 0
    ? 'Regions'
    : activeRegionNames.length === 1
      ? activeRegionNames[0]
      : `${activeRegionNames.length} regions`;
  const localLabel = localCountries.length === 1
    ? localCountries[0]?.name || '—'
    : `${localCountries.length} countries`;
  const localSelectedIds = useMemo(() => localCountries.map((c) => c.id), [localCountries]);
  const selectionLabel = activeRegionNames.length > 0
    ? (activeRegionNames.length === 1 ? activeRegionNames[0] : `${activeRegionNames.length} regions`)
    : allSelected
      ? 'All countries'
      : selectedCountries.length === 1
        ? selectedCountries[0]?.name || '—'
        : `${selectedCountries.length} countries`;

  const handleOpenCompanyClick = (companyId) => {
    if (!companyId || !onOpenCompany) return;
    onOpenCompany(companyId);
  };

  const handleOpenPlayerClick = (playerId) => {
    if (!playerId) return;
    setLinkError('');
    openUserProfile({
      userId: playerId,
      user: {
        username: playerName(playerId),
        avatarUrl: playerAvatar(playerId)
      }
    });
  };

  // Workers open the same details popup as in the portfolio. The rank scan
  // keeps only part of a worker's record, so the popup opens at once with the
  // scanned numbers and then updates with the full live worker record.
  const handleOpenWorker = async (row) => {
    if (!row) return;
    const recipe = RECIPES.find((r) => r.id === row.itemCode) || null;
    const fallbackCompany = {
      id: row.companyId,
      name: companyName(row.companyId),
      itemCode: row.itemCode,
      recipe,
      ownerMgmtBonusPct: 0
    };
    const fallbackWorker = {
      ...row,
      gender: row.sex,
      username: row.name,
      name: row.name,
      traits: Array.isArray(row.traits) ? row.traits : [],
      countryCode: row.nationalityCode,
      companyItemCode: row.itemCode,
      hourlyOutputPp: (row.dailyPp || 0) / 24,
      dailyOutputPp: row.dailyPp,
      hourlyWage: (row.dailyWage || 0) / 24,
      dailyWage: row.dailyWage,
      dailyProductionValue: row.dailyValue,
      dailyProfit: row.dailyProfit,
      ratePerPp: row.dailyPp > 0 ? (row.dailyValue || 0) / row.dailyPp : 0
    };
    setWorkerDetails({ worker: fallbackWorker, company: fallbackCompany });
    setWorkerLoadingId(row.id);
    try {
      const full = await trackLoading('Loading worker…', () => api.getCompanyFull(row.companyId));
      if (!full) return;
      const fullWorker = (full.employees || []).find((e) => (
        (row.id && (e._id === row.id || e.id === row.id)) || (row.name && e.name === row.name)
      ));
      setWorkerDetails((prev) => {
        if (!prev) return prev;
        return {
          worker: fullWorker
            ? { ...fallbackWorker, ...fullWorker, gender: fullWorker.gender || row.sex, companyItemCode: row.itemCode }
            : prev.worker,
          company: {
            ...full,
            recipe: RECIPES.find((r) => r.id === (full.itemCode || row.itemCode)) || prev.company.recipe,
            itemCode: full.itemCode || row.itemCode,
            managerBonusPct: full.manager?.productionBonusPercent || (full.manager?.managementLevel ? full.manager.managementLevel * 2 : 0),
            regionalBonusPct: full.productionBonusData?.strategicBonus ?? full.totalBonusPct ?? 0
          }
        };
      });
    } catch {
      // The scanned numbers stay in the popup.
    } finally {
      setWorkerLoadingId(null);
    }
  };

  return (
    <div className="h-full min-h-0 flex flex-col bg-[#f8fafc]">
      {/* Toolbar */}
      <div className="bg-white border-b border-slate-200/80 px-3 sm:px-5 py-2.5 flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative" ref={countryMenuRef}>
            <button
              type="button"
              onClick={openLocalCountryMenu}
              className={`flex items-center gap-2 pl-2.5 pr-2 py-1.5 rounded-lg border bg-white text-xs font-semibold text-slate-800 hover:border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-200 transition ${countryMenuOpen ? 'border-slate-300 ring-2 ring-amber-200' : 'border-slate-200'}`}
              title={globalMode ? 'Switch to single country search' : 'Select a country'}
              aria-expanded={countryMenuOpen}
            >
              <span className="flex items-center gap-0.5">
                {localCountries.slice(0, 3).map((c) => (
                  <span key={c.id} title={c.name}>{getCountryFlag(c.code)}</span>
                ))}
              </span>
              <span className="truncate max-w-[150px]">{localLabel}</span>
              {localCountries.length > 1 && (
                <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-[10px] font-mono text-slate-600">
                  {localCountries.length}
                </span>
              )}
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${countryMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {countryMenuOpen && (
              <CountryMenu
                countrySearch={countrySearch}
                setCountrySearch={setCountrySearch}
                filteredCountryOptions={filteredCountryOptions}
                localSelectedIds={localSelectedIds}
                toggleCountry={selectSingleCountry}
                getCountryFlag={getCountryFlag}
                multiSelect={false}
              />
            )}
          </div>

          <div className="relative" ref={addCountryMenuRef}>
            <button
              type="button"
              onClick={openAddCountryMenu}
              className={`flex items-center gap-1.5 pl-2.5 pr-2 py-1.5 rounded-lg border text-xs font-semibold transition ${addCountryMenuOpen ? 'border-slate-300 ring-2 ring-amber-200 bg-white text-slate-900' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'}`}
              title="Add or remove countries in this search"
              aria-expanded={addCountryMenuOpen}
            >
              <Plus className="w-3.5 h-3.5 text-slate-500" />
              <span>Add country</span>
              {localCountries.length > 1 && (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-[10px] font-mono text-amber-800">
                  {localCountries.length}
                </span>
              )}
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${addCountryMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {addCountryMenuOpen && (
              <CountryMenu
                countrySearch={countrySearch}
                setCountrySearch={setCountrySearch}
                filteredCountryOptions={filteredCountryOptions}
                localSelectedIds={localSelectedIds}
                toggleCountry={toggleCountry}
                getCountryFlag={getCountryFlag}
                multiSelect={true}
              />
            )}
          </div>

          <div className="relative" ref={globalPanelRef}>
            <button
              type="button"
              onClick={toggleGlobalMode}
              title={globalMode ? 'Turn off global search and return to local countries' : 'Global and regional search'}
              aria-expanded={globalPanelOpen}
              className={`flex items-center gap-1.5 pl-2 pr-1.5 py-1.5 rounded-lg border text-xs font-semibold transition ${globalMode ? 'bg-slate-900 text-white border-slate-900 shadow-sm' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
            >
              <Globe className="w-3.5 h-3.5" />
              {globalMode && <span className="max-w-[130px] truncate">{globalScopeLabel}</span>}
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${globalMode ? 'text-slate-300' : 'text-slate-400'} ${globalPanelOpen ? 'rotate-180' : ''}`} />
            </button>

            {globalPanelOpen && (
              <div className="absolute left-0 mt-1 z-50 w-80 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
                <div className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  Regions · select one
                </div>
                <div className="max-h-64 overflow-auto p-1">
                  {REGIONS.map((region) => {
                    const subIds = region.subregions.map((s) => s.id);
                    const selectedSubs = subIds.filter((id) => regionIds.includes(id));
                    const expanded = expandedContinents.has(region.id);
                    return (
                      <div key={region.id} className="mb-0.5">
                        <div className="flex items-center gap-1">
                          <div className="flex-1 flex items-center gap-2 px-2.5 py-1.5 text-xs font-semibold text-slate-700">
                            <span className="flex-1">{region.name}</span>
                            <span className="text-[10px] font-mono text-slate-400">{region.countries.length}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setExpandedContinents((prev) => {
                              const next = new Set(prev);
                              if (next.has(region.id)) next.delete(region.id);
                              else next.add(region.id);
                              return next;
                            })}
                            className="px-1.5 py-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition"
                            aria-expanded={expanded}
                            title={expanded ? 'Collapse' : 'Expand'}
                          >
                            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                          </button>
                        </div>
                        {expanded && (
                          <div className="ml-4 mt-0.5 space-y-0.5">
                            {region.subregions.map((sub) => {
                              const checked = regionIds.includes(sub.id);
                              return (
                                <button
                                  key={sub.id}
                                  type="button"
                                  onClick={() => toggleRegion(sub.id)}
                                  className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left text-xs transition ${checked ? 'bg-amber-50/70 text-slate-900 font-semibold' : 'text-slate-700 hover:bg-slate-50'}`}
                                >
                                  <span className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${checked ? 'border-slate-900' : 'border-slate-300 bg-white'}`}>
                                    {checked && <span className="w-2 h-2 rounded-full bg-slate-900" />}
                                  </span>
                                  <span className="flex-1">{sub.name}</span>
                                  <span className="text-[10px] font-mono text-slate-400">{sub.countries.length}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="px-3 py-2 border-t border-slate-100 text-[10px] leading-relaxed text-slate-500 bg-slate-50">
                  Pick one region to show its countries.
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            disabled={!currentUserId}
            onClick={() => setDropPlayer((prev) => !prev)}
            aria-pressed={dropPlayer}
            title={
              !currentUserId
                ? 'Sync your player profile to rank yourself in another country'
                : playerAlreadyInSelection
                  ? 'You are already included in the selected country'
                  : dropPlayer
                    ? 'Remove yourself from this country search'
                    : 'Rank yourself in the selected country without adding your home country'
            }
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
              !currentUserId
                ? 'bg-slate-50 text-slate-400 border-slate-200 cursor-not-allowed'
                : dropPlayer
                  ? 'bg-amber-500 text-white border-amber-500 shadow-xs hover:bg-amber-600'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
            }`}
          >
            {droppedPlayerData.loading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : dropPlayer ? (
              <UserCheck className="w-3.5 h-3.5" />
            ) : (
              <UserPlus className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>Drop player in search</span>
          </button>


          <span className="text-[10px] text-slate-500 font-mono hidden md:inline">
            {scanning
              ? `${progress.phase === 'citizens'
                ? `${progress.total.toLocaleString()} citizens found`
                : `${progress.done.toLocaleString()} / ${scanTotal.toLocaleString()} citizens`}${multiScan ? ` · ${loadedCountryCount}/${selectedCountries.length} countries` : ''}`
              : `Synced ${timeAgo(snapshot?.updatedAt)}`}
          </span>
        </div>
      </div>

      {/* Progress strip */}
      {scanning && (
        <div className="h-1 bg-slate-100">
          <div
            className="h-full bg-gradient-to-r from-amber-400 to-amber-600 transition-all"
            style={{ width: `${progress.phase === 'citizens' ? 3 : progressPct}%` }}
          />
        </div>
      )}

      {/* Country summary */}
      <div className="px-3 sm:px-5 py-2.5 bg-white border-b border-slate-200/70 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[11px] font-mono text-slate-600">
        <span className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
          {allSelected
            ? <span>🌐</span>
            : selectedCountries.slice(0, 6).map((c) => (
              <span key={c.id} title={c.name}>{getCountryFlag(c.code)}</span>
            ))}
          {selectionLabel}
          
        </span>
        <span>Population <b className="text-slate-900">{selectedPopulation !== null ? selectedPopulation.toLocaleString() : '—'}</b></span>
        {multiScan && (
          <span title="Loaded countries have finished their scan. Scanning countries still have a scan running or queued.">
            Loaded <b className="text-slate-900">{loadedCountryCount}/{selectedCountries.length}</b>
            {' · '}Scanning <b className="text-slate-900">{scanningCountryCount}</b>
          </span>
        )}
        <span>Scanned <b className="text-slate-900">{totals.citizens.toLocaleString()}</b></span>
        <span>Workers <b className="text-slate-900">{totals.workers.toLocaleString()}</b></span>
        <span>Companies <b className="text-slate-900">{totals.companies.toLocaleString()}</b></span>
        <span>
          Country profit/day{' '}
          <b className={moneyTone(totals.profit)}>{money(totals.profit)}</b>
        </span>
        <span className="ml-auto flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${scanning ? 'bg-emerald-500 animate-pulse' : 'bg-emerald-500'}`} />
          {scanning ? 'Live scan running' : 'Live'}
        </span>
      </div>

      {/* Boards */}
      <div className="px-3 sm:px-5 pt-3">
        <div className="flex gap-1.5 overflow-x-auto pb-2">
          {BOARDS.map((b) => {
            const Icon = b.icon;
            const active = b.id === boardId;
            return (
              <button
                key={b.id}
                onClick={() => setBoardId(b.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border transition ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {b.short}
              </button>
            );
          })}
        </div>
      </div>

      {/* Net worth filters */}
      {board.type === 'netWorth' && (
        <div className="px-3 sm:px-5 pb-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-500 font-semibold">Rank by</span>
          {NET_METRICS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setNetMetric(m.id)}
              className={`px-2.5 py-1 rounded-md font-semibold border transition ${
                netMetric === m.id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
              }`}
            >
              {m.label}
            </button>
          ))}
          {netWorthLoading && (
            <span className="text-slate-400 flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" />
              {useRankingTotal ? 'Reading game rank…' : 'Reading net worth…'}
            </span>
          )}
          <span className="text-slate-400 ml-auto">
            {useRankingTotal ? 'Game net worth rank · Each value in BTC' : 'Each value in BTC'}
          </span>
        </div>
      )}

      {/* Company range filters (hidden when the country has under 30 companies) */}
      {board.type === 'company' && showCompanyBreakdown && (
        <div className="px-3 sm:px-5 pb-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="text-slate-500 font-semibold">Range</span>
          {['all', 'overview', ...companyStops].map((r) => {
            const active = effectiveCompanyRange === r;
            return (
              <button
                key={r}
                type="button"
                onClick={() => setCompanyRange(r)}
                className={`px-2.5 py-1 rounded-md font-semibold border transition ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                }`}
              >
                {r === 'all' ? 'Total Rank' : r === 'overview' ? 'Overview' : `Top ${r}`}
              </button>
            );
          })}
          <span className="text-slate-400 ml-auto font-mono">
            {(typeof effectiveCompanyRange === 'number' ? effectiveCompanyRange : allCompanyRows.length).toLocaleString()} of {allCompanyRows.length.toLocaleString()} companies
          </span>
        </div>
      )}

      {/* Worker filters */}
      {workerBoard && (
        <div className="px-3 sm:px-5 pb-2 flex flex-wrap items-center gap-2 text-[11px]">
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => setWorkerMetric('production')}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                workerMetric === 'production' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sort by production
            </button>
            <button
              type="button"
              onClick={() => setWorkerMetric('profit')}
              className={`px-2.5 py-1 rounded-md font-semibold transition ${
                workerMetric === 'profit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sort by profit
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-semibold">Age</span>
            <select
              value={filters.age}
              onChange={(e) => setFilters((f) => ({ ...f, age: e.target.value }))}
              className="px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-800 font-medium"
            >
              {AGE_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
            {filters.age === 'custom' && (
              <span className="flex items-center gap-1">
                <input
                  type="number"
                  min="0"
                  placeholder="from"
                  value={filters.customMin}
                  onChange={(e) => setFilters((f) => ({ ...f, customMin: e.target.value }))}
                  className="w-16 px-1.5 py-1 rounded-md border border-slate-200 bg-white"
                />
                <span className="text-slate-400">–</span>
                <input
                  type="number"
                  min="0"
                  placeholder="to"
                  value={filters.customMax}
                  onChange={(e) => setFilters((f) => ({ ...f, customMax: e.target.value }))}
                  className="w-16 px-1.5 py-1 rounded-md border border-slate-200 bg-white"
                />
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-semibold">Nationality</span>
            <select
              value={filters.nationality}
              onChange={(e) => setFilters((f) => ({ ...f, nationality: e.target.value }))}
              className="px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-800 font-medium max-w-[190px]"
            >
              <option value="all">All nationalities</option>
              {nationalityOptions.map((n) => (
                <option key={n.id} value={n.id}>
                  {getCountryFlag(n.code)} {n.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-500 font-semibold">Sex</span>
            <select
              value={filters.sex}
              onChange={(e) => setFilters((f) => ({ ...f, sex: e.target.value }))}
              className="px-2 py-1 rounded-md border border-slate-200 bg-white text-slate-800 font-medium"
            >
              {SEX_OPTIONS.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </div>

          <span className="text-slate-400 ml-auto">
            {allWorkers.length.toLocaleString()} workers match
          </span>
        </div>
      )}

      {/* Leaderboard */}
      <div ref={pageScrollRef} className="flex-1 min-h-0 overflow-auto px-3 sm:px-5 pb-24">
        {!snapshot && !error && (
          <div className="flex items-center justify-center p-14 text-slate-500 text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading live rank data…
          </div>
        )}

        {error && !scanning && (
          <div className="m-4 p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs">
            {error} Try another selection.
          </div>
        )}

        {board.type === 'netWorth' && rows.length === 0 && !error && (
          <div className="flex items-center justify-center p-14 text-slate-500 text-sm gap-2 text-center">
            {netWorthError ? (
              <span className="text-rose-600">{netWorthError} Try another selection.</span>
            ) : (
              <>
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                {useRankingTotal
                  ? 'Reading the game net worth ranking…'
                  : 'Reading live net worth for the selected countries…'}
              </>
            )}
          </div>
        )}

        {useRankingTotal && ranking.loading && pageStart >= rows.length && rows.length > 0 && (
          <div className="flex items-center justify-center p-10 text-slate-500 text-sm gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Reading the next game rank rows…
          </div>
        )}

        {snapshot && rows.length === 0 && !error && board.type !== 'netWorth' && !(board.type === 'company' && effectiveCompanyRange !== 'all') && (
          <EmptyState
            text={workerBoard
              ? 'No workers match these filters. Widen the age, nationality or sex filter.'
              : 'No citizens with companies are known yet. The live scan may still be running.'}
          />
        )}

        {showCompanyBreakdownNow && (
          <CompanyBreakdown
            rows={companyBreakdownRows}
            allRows={allCompanyRows}
            workers={breakdownWorkers}
            rangeLabel={companyRangeLabel}
            companyName={companyName}
            playerName={playerName}
            showCards={effectiveCompanyRange === 'overview'}
            onOpenCompany={handleOpenCompanyClick}
            onOpenPlayer={handleOpenPlayerClick}
            onEnsureNames={(playerIds, companyIds) => ensureNamesFor(playerIds, companyIds)}
          />
        )}

        {rows.length > 0 && (
          <div className="mt-1 bg-white border border-slate-200/80 rounded-xl overflow-hidden shadow-xs flex flex-col">
            <div ref={tableScrollRef} className="overflow-auto max-h-[calc(100vh-230px)] min-h-[260px]">
              {board.type === 'netWorth' && (
                <table className="ranks-table w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                    <tr>
                      <th className="text-left px-3 py-2.5 w-14">Rank</th>
                      <th className="text-left px-3 py-2.5">Citizen</th>
                      {NET_METRICS.map((m) => (
                        <th
                          key={m.id}
                          className={`text-right px-0 py-0 ${netMetric === m.id ? 'text-slate-900 bg-slate-100' : ''}`}
                        >
                          {/* The column head is a filter button too. */}
                          <button
                            type="button"
                            onClick={() => setNetMetric(m.id)}
                            aria-pressed={netMetric === m.id}
                            title={`Rank citizens by ${m.label.toLowerCase()}`}
                            className={`w-full px-3 py-2.5 text-right uppercase tracking-wide transition hover:text-slate-900 hover:bg-slate-100/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${netMetric === m.id ? 'font-bold' : ''}`}
                          >
                            {m.label}{netMetric === m.id && <span className="ml-1 text-slate-900">↓</span>}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row) => {
                      // Total net worth has no starting reference, so it never shows
                      // progression highlights or movement steps. Other filters keep them.
                      const isTotalNetWorth = netMetric === 'total';
                      const prevRank = prevNetRanks[netMetric]?.[row.id];
                      const scanMoved = !isTotalNetWorth && Boolean(prevRank && prevRank !== row.rank);
                      const filterMoved = Boolean(!isTotalNetWorth && netMetric !== 'total' && row.totalRank && row.totalRank !== row.rank);
                      const highlight = scanMoved
                        ? (prevRank > row.rank ? 'bg-emerald-50' : 'bg-rose-50')
                        : (filterMoved ? (row.totalRank > row.rank ? 'bg-emerald-50' : 'bg-rose-50') : '');
                      const isDroppedRow = isPlayerDroppedIn && row.id === currentUserId;
                      return (
                      <tr key={row.id} className={`border-t border-slate-100 ${isDroppedRow ? 'bg-amber-50/90 ring-1 ring-inset ring-amber-200' : (highlight || 'bg-white hover:bg-slate-50')}`}>
                        <td className="px-3 py-2">
                          <div className="flex flex-col items-start gap-0.5">
                            <RankBadge rank={row.rank} />
                            {scanMoved && <RankMove previous={prevRank} rank={row.rank} />}
                            {netMetric !== 'total' && row.totalRank && row.totalRank !== row.rank && (
                              <span
                                className={`text-[9px] font-bold font-mono ${row.totalRank > row.rank ? 'text-emerald-600' : 'text-rose-600'}`}
                                title={`Was rank ${row.totalRank} on total net worth`}
                              >
                                {row.totalRank > row.rank ? `+${row.totalRank - row.rank}` : `-${row.rank - row.totalRank}`}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => handleOpenPlayerClick(row.id)}
                            title={`Open ${playerName(row.id)}'s profile`}
                            className="flex items-center gap-2 text-left min-w-0 group"
                          >
                            <Avatar src={playerAvatar(row.id)} name={playerName(row.id)} />
                            <div className="min-w-0">
                              <div className={`font-bold truncate max-w-[200px] group-hover:text-amber-700 group-hover:underline underline-offset-2 ${isDroppedRow ? 'text-amber-700' : 'text-slate-900'}`}>
                                {playerName(row.id)}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                                <Flag code={row.countryCode || selectedCountry?.code} />
                                {row.countryName || 'citizen'}
                              </div>
                            </div>
                          </button>
                        </td>
                        {NET_METRICS.map((m) => (
                          <td
                            key={m.id}
                            className={`px-3 py-2 text-right font-mono ${netMetric === m.id ? 'font-bold text-emerald-700' : 'text-slate-600'}`}
                          >
                            {(() => {
                              const value = m.id === netMetric && useRankingTotal
                                ? row.value
                                : row.wealth?.[m.id];
                              return typeof value === 'number' ? money(value) : '—';
                            })()}
                          </td>
                        ))}
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              {board.type === 'player' && (
                <table className="ranks-table w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                    <tr>
                      <th className="text-left px-3 py-2.5 w-14">Rank</th>
                      <th className="text-left px-3 py-2.5">Citizen</th>
                      <th className="text-right px-3 py-2.5">{board.metricKey === 'production' ? 'Production / day' : 'Profit / day'}</th>
                      <th className="text-right px-3 py-2.5">
                        Best company ({board.metricKey === 'production' ? 'production' : 'profit'})
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row) => {
                      const isDroppedRow = isPlayerDroppedIn && row.id === currentUserId;
                      return (
                      <tr key={row.id} className={`border-t border-slate-100 ${isDroppedRow ? 'bg-amber-50/90 ring-1 ring-inset ring-amber-200' : (rowTone(previousRank(row.id), row.rank) || 'bg-white hover:bg-slate-50')}`}>
                        <td className="px-3 py-2">
                          <div className="flex flex-col items-start gap-0.5">
                            <RankBadge rank={row.rank} />
                            <RankMove previous={previousRank(row.id)} rank={row.rank} />
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => handleOpenPlayerClick(row.id)}
                            title={`Open ${playerName(row.id)}'s profile`}
                            className="flex items-center gap-2 text-left min-w-0 group"
                          >
                            <Avatar src={playerAvatar(row.id)} name={playerName(row.id)} />
                            <div className="min-w-0">
                              <div className={`font-bold truncate max-w-[170px] group-hover:text-amber-700 group-hover:underline underline-offset-2 ${isDroppedRow ? 'text-amber-700' : 'text-slate-900'}`}>
                                {playerName(row.id)}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                                <Flag code={row.countryCode || selectedCountry?.code} />
                                {row.countryName || 'citizen'}
                              </div>
                            </div>
                          </button>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                          {board.metricKey === 'production'
                            ? `${pp(row.dailyPp)} PP`
                            : <span className={moneyTone(row.dailyProfit)}>{money(row.dailyProfit)}</span>}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {(() => {
                            const isPp = board.metricKey === 'production';
                            const id = isPp ? row.bestCompanyPpId : row.bestCompanyProfitId;
                            const value = isPp ? row.bestCompanyPp : row.bestCompanyProfit;
                            if (!id) return <span className="text-slate-300">—</span>;
                            return (
                              <div className="flex flex-col items-end leading-tight">
                                <button
                                  type="button"
                                  onClick={() => handleOpenCompanyClick(id)}
                                  title={`Open ${companyName(id)}`}
                                  className="truncate max-w-[150px] text-slate-700 hover:text-amber-700 hover:underline underline-offset-2"
                                >
                                  {companyName(id)}
                                </button>
                                <span className={`text-[10px] font-bold ${isPp ? 'text-slate-500' : moneyTone(value)}`}>
                                  {isPp ? `${pp(value)} PP` : money(value)}
                                </span>
                              </div>
                            );
                          })()}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              {board.type === 'worker' && (
                <table className="ranks-table w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                    <tr>
                      <th className="text-left px-3 py-2.5 w-14">Rank</th>
                      <th className="text-left px-3 py-2.5">Worker</th>
                      <th className="text-left px-3 py-2.5">Owner</th>
                      <th className="text-left px-3 py-2.5">Company</th>
                      <th className={`text-right px-0 py-0 ${workerMetric === 'production' ? 'bg-slate-100' : ''}`}>
                        <button
                          type="button"
                          onClick={() => setWorkerMetric('production')}
                          aria-pressed={workerMetric === 'production'}
                          title="Sort workers by production"
                          className={`w-full px-3 py-2.5 text-right uppercase tracking-wide transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${workerMetric === 'production' ? 'font-bold text-slate-900' : 'hover:text-slate-900'}`}
                        >
                          Production / day {workerMetric === 'production' && <span className="text-slate-900">↓</span>}
                        </button>
                      </th>
                      <th className="text-right px-3 py-2.5">Wage / day</th>
                      <th className={`text-right px-0 py-0 ${workerMetric === 'profit' ? 'bg-slate-100' : ''}`}>
                        <button
                          type="button"
                          onClick={() => setWorkerMetric('profit')}
                          aria-pressed={workerMetric === 'profit'}
                          title="Sort workers by what they earn the owner"
                          className={`w-full px-3 py-2.5 text-right uppercase tracking-wide transition hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${workerMetric === 'profit' ? 'font-bold text-slate-900' : 'hover:text-slate-900'}`}
                        >
                          Earns owner / day {workerMetric === 'profit' && <span className="text-slate-900">↓</span>}
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row) => {
                      const isDroppedRow = isPlayerDroppedIn && row.id === currentUserId;
                      return (
                      <tr key={row.id} className={`border-t border-slate-100 ${isDroppedRow ? 'bg-amber-50/90 ring-1 ring-inset ring-amber-200' : (rowTone(previousRank(row.id), row.rank) || 'bg-white hover:bg-slate-50')}`}>
                        <td className="px-3 py-2">
                          <div className="flex flex-col items-start gap-0.5">
                            <RankBadge rank={row.rank} />
                            <RankMove previous={previousRank(row.id)} rank={row.rank} />
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => handleOpenWorker(row)}
                            title={`Open worker details for ${row.name || 'worker'}`}
                            className="w-full text-left group"
                          >
                            <div className="font-bold text-slate-900 group-hover:text-amber-700 group-hover:underline underline-offset-2">
                              {row.name || '—'}
                              {workerLoadingId === row.id ? <Loader2 className="inline w-3 h-3 ml-1.5 animate-spin text-slate-400" /> : null}
                            </div>
                            <div className="text-[10px] text-slate-500 flex items-center gap-1.5">
                              <Flag code={row.nationalityCode} />
                              <span>{row.nationalityName || 'Unknown'}</span>
                              <span className="text-slate-300">·</span>
                              <span>{row.age ?? '?'} yrs</span>
                              <span className="text-slate-300">·</span>
                              <span className={row.sex === 'female' ? 'text-pink-600' : 'text-sky-700'}>
                                {row.sex === 'female' ? 'F' : 'M'}
                              </span>
                              {row.retireInDays !== null && row.retireInDays <= 10 && (
                                <span className="text-amber-600 font-semibold">· retires in {row.retireInDays}d</span>
                              )}
                            </div>
                          </button>
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          <button
                            type="button"
                            onClick={() => handleOpenPlayerClick(row.ownerId)}
                            title={`Open ${playerName(row.ownerId)}'s profile`}
                            className="flex items-center gap-1.5 min-w-0 text-left hover:text-amber-700 hover:underline underline-offset-2"
                          >
                            <Avatar src={playerAvatar(row.ownerId)} name={playerName(row.ownerId)} size="w-5 h-5" />
                            <span className="truncate max-w-[140px]">{playerName(row.ownerId)}</span>
                          </button>
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => handleOpenCompanyClick(row.companyId)}
                            title={`Open ${companyName(row.companyId)}`}
                            className="block max-w-[160px] truncate text-left text-slate-700 hover:text-amber-700 hover:underline underline-offset-2"
                          >
                            {companyName(row.companyId)}
                          </button>
                          <div className="text-[10px] text-slate-400">{ITEM_NAMES[row.itemCode] || row.itemCode || '—'}</div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">{pp(row.dailyPp)}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-600">{money(row.dailyWage)}</td>
                        <td className={`px-3 py-2 text-right font-mono font-bold ${moneyTone(row.dailyProfit)}`}>
                          {money(row.dailyProfit)}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              {board.type === 'company' && (
                <table className="ranks-table w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                    <tr>
                      <th className="text-left px-3 py-2.5 w-14">Rank</th>
                      <th className="text-left px-3 py-2.5">Company</th>
                      <th className="text-left px-3 py-2.5">Owner</th>
                      <th className="text-left px-3 py-2.5">Product</th>
                      <th className="text-right px-3 py-2.5">Workers</th>
                      <th className="text-right px-3 py-2.5">Production / day</th>
                      <th className="text-right px-3 py-2.5">Manager / day</th>
                      <th className="text-right px-3 py-2.5">Profit / day</th>
                      <th className="text-right px-3 py-2.5">7-day est.</th>
                      <th className="text-right px-3 py-2.5">30-day est.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row) => {
                      const isDroppedRow = isPlayerDroppedIn && row.id === currentUserId;
                      return (
                      <tr key={row.id} className={`border-t border-slate-100 ${isDroppedRow ? 'bg-amber-50/90 ring-1 ring-inset ring-amber-200' : (rowTone(previousRank(row.id), row.rank) || 'bg-white hover:bg-slate-50')}`}>
                        <td className="px-3 py-2">
                          <div className="flex flex-col items-start gap-0.5">
                            <RankBadge rank={row.rank} />
                            <RankMove previous={previousRank(row.id)} rank={row.rank} />
                          </div>
                        </td>
                        <td className="px-3 py-2 font-bold text-slate-900">
                          <button
                            type="button"
                            onClick={() => handleOpenCompanyClick(row.id)}
                            title={`Open ${companyName(row.id)}`}
                            className="block max-w-[200px] truncate text-left font-bold text-slate-900 hover:text-amber-700 hover:underline underline-offset-2"
                          >
                            {companyName(row.id)}
                          </button>
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          <button
                            type="button"
                            onClick={() => handleOpenPlayerClick(row.ownerId)}
                            title={`Open ${playerName(row.ownerId)}'s profile`}
                            className="flex items-center gap-1.5 min-w-0 text-left hover:text-amber-700 hover:underline underline-offset-2"
                          >
                            <Avatar src={playerAvatar(row.ownerId)} name={playerName(row.ownerId)} size="w-5 h-5" />
                            <span className="truncate max-w-[140px]">{playerName(row.ownerId)}</span>
                          </button>
                        </td>
                        <td className="px-3 py-2 text-slate-600">{ITEM_NAMES[row.itemCode] || row.itemCode || '—'}</td>
                        <td className="px-3 py-2 text-right font-mono">{row.workerCount}</td>
                        <td className="px-3 py-2 text-right font-mono">{pp(row.dailyPp)}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-600">
                          {row.managerDailyPay > 0 ? money(row.managerDailyPay) : '—'}
                        </td>
                        <td className={`px-3 py-2 text-right font-mono font-bold ${moneyTone(row.dailyProfit)}`}>
                          {money(row.dailyProfit)}
                        </td>
                        <td className={`px-3 py-2 text-right font-mono ${moneyTone(row.dailyProfit * 7)}`}>{money(row.dailyProfit * 7)}</td>
                        <td className={`px-3 py-2 text-right font-mono ${moneyTone(row.dailyProfit * 30)}`}>{money(row.dailyProfit * 30)}</td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              {board.type === 'playerMoney' && (
                <table className="ranks-table w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                    <tr>
                      <th className="text-left px-3 py-2.5 w-14">Rank</th>
                      <th className="text-left px-3 py-2.5">Citizen</th>
                      <th className="text-right px-3 py-2.5">
                        {board.metric === 'dailyRevenue' ? 'Revenue / day' : 'Salaries / day'}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row) => {
                      const isDroppedRow = isPlayerDroppedIn && row.id === currentUserId;
                      return (
                      <tr key={row.id} className={`border-t border-slate-100 ${isDroppedRow ? 'bg-amber-50/90 ring-1 ring-inset ring-amber-200' : (rowTone(previousRank(row.id), row.rank) || 'bg-white hover:bg-slate-50')}`}>
                        <td className="px-3 py-2">
                          <div className="flex flex-col items-start gap-0.5">
                            <RankBadge rank={row.rank} />
                            <RankMove previous={previousRank(row.id)} rank={row.rank} />
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => handleOpenPlayerClick(row.id)}
                            title={`Open ${playerName(row.id)}'s profile`}
                            className="flex items-center gap-2 text-left min-w-0 group"
                          >
                            <Avatar src={playerAvatar(row.id)} name={playerName(row.id)} />
                            <div className="min-w-0">
                              <div className={`font-bold truncate max-w-[170px] group-hover:text-amber-700 group-hover:underline underline-offset-2 ${isDroppedRow ? 'text-amber-700' : 'text-slate-900'}`}>
                                {playerName(row.id)}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                                <Flag code={row.countryCode || selectedCountry?.code} />
                                {row.countryName || 'citizen'}
                              </div>
                            </div>
                          </button>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                          {money(row[board.metric])}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              {board.type === 'companyMoney' && (
                <table className="ranks-table w-full text-xs">
                  <thead className="bg-slate-50 text-slate-500 uppercase text-[10px] tracking-wide">
                    <tr>
                      <th className="text-left px-3 py-2.5 w-14">Rank</th>
                      <th className="text-left px-3 py-2.5">Company</th>
                      <th className="text-left px-3 py-2.5">Owner</th>
                      <th className="text-left px-3 py-2.5">Product</th>
                      <th className="text-right px-3 py-2.5">Workers</th>
                      <th className="text-right px-3 py-2.5">
                        {board.metric === 'dailyValue' ? 'Revenue / day' : 'Salaries / day'}
                      </th>
                      <th className="text-right px-3 py-2.5">Profit / day</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row) => {
                      const isDroppedRow = isPlayerDroppedIn && row.id === currentUserId;
                      return (
                      <tr key={row.id} className={`border-t border-slate-100 ${isDroppedRow ? 'bg-amber-50/90 ring-1 ring-inset ring-amber-200' : (rowTone(previousRank(row.id), row.rank) || 'bg-white hover:bg-slate-50')}`}>
                        <td className="px-3 py-2">
                          <div className="flex flex-col items-start gap-0.5">
                            <RankBadge rank={row.rank} />
                            <RankMove previous={previousRank(row.id)} rank={row.rank} />
                          </div>
                        </td>
                        <td className="px-3 py-2 font-bold text-slate-900">
                          <button
                            type="button"
                            onClick={() => handleOpenCompanyClick(row.id)}
                            title={`Open ${companyName(row.id)}`}
                            className="block max-w-[200px] truncate text-left font-bold text-slate-900 hover:text-amber-700 hover:underline underline-offset-2"
                          >
                            {companyName(row.id)}
                          </button>
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          <button
                            type="button"
                            onClick={() => handleOpenPlayerClick(row.ownerId)}
                            title={`Open ${playerName(row.ownerId)}'s profile`}
                            className="flex items-center gap-1.5 min-w-0 text-left hover:text-amber-700 hover:underline underline-offset-2"
                          >
                            <Avatar src={playerAvatar(row.ownerId)} name={playerName(row.ownerId)} size="w-5 h-5" />
                            <span className="truncate max-w-[140px]">{playerName(row.ownerId)}</span>
                          </button>
                        </td>
                        <td className="px-3 py-2 text-slate-600">{ITEM_NAMES[row.itemCode] || row.itemCode || '—'}</td>
                        <td className="px-3 py-2 text-right font-mono">{row.workerCount}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-900">
                          {money(row[board.metric])}
                        </td>
                        <td className={`px-3 py-2 text-right font-mono font-bold ${moneyTone(row.dailyProfit)}`}>
                          {money(row.dailyProfit)}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
            {totalRowCount > 30 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-t border-slate-200 bg-slate-50 text-xs">
                <span className="text-slate-500 font-mono">
                  Showing {pageStart + 1}–{pageStart + visibleRows.length} of {totalRowCount.toLocaleString()}
                </span>
                <div className="flex items-center gap-1.5">
                  {pageStart > 0 && (
                    <button
                      type="button"
                      onClick={() => setPageStart(prevStart)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    >
                      Previous
                    </button>
                  )}
                  {pageStart > 0 && (
                    <button
                      type="button"
                      onClick={() => setPageStart(0)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    >
                      Top 30
                    </button>
                  )}
                  {pageEnd < totalRowCount && (
                    <button
                      type="button"
                      onClick={() => setPageStart(pageEnd)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                    >
                      Next {pageSizeFor(pageEnd) > 0 ? pageSizeFor(pageEnd) : 100}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}


      </div>

      {scanning && (
        <LoadingToast
          avatarUrl={currentUser?.avatarUrl}
          username={currentUser?.username}
          label={scanTitle}
          detail={scanDetail}
          progress={progress.phase === 'citizens' ? 4 : progressPct}
          icon={Globe}
        />
      )}

      {workerDetails ? (
        <WorkerDetailPopup
          worker={workerDetails.worker}
          company={workerDetails.company}
          onClose={() => setWorkerDetails(null)}
        />
      ) : null}

      {countryLimitOpen ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-xl bg-white border border-slate-200 shadow-xl p-4">
            <p className="text-sm font-semibold text-slate-900">You can select up to 12 countries.</p>
            <p className="text-xs text-slate-500 mt-1">Remove a country to add another.</p>
            <div className="mt-3 flex justify-end">
              <button type="button" onClick={() => setCountryLimitOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold">OK</button>
            </div>
          </div>
        </div>
      ) : null}

      {playerOpening ? (
        <div className="fixed bottom-4 right-4 z-[90] flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold shadow-lg">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading player…
        </div>
      ) : null}
      {linkError ? (
        <div className="fixed bottom-4 right-4 z-[90] max-w-xs px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold shadow-lg">
          {linkError}
        </div>
      ) : null}
    </div>
  );
}
