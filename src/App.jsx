import React, { useState, useEffect, useMemo, useRef } from 'react';
import Header from './components/layout/Header';
import WarEraTerminal from './components/trade/WarEraTerminal';
import CompanyPortfolio from './components/portfolio/CompanyPortfolio';
import RankPage from './components/ranks/RankPage';
import ProfileSyncModal from './components/layout/ProfileSyncModal';
import LandingPage from './components/layout/LandingPage';
import UserProfilePopupHost from './components/common/UserProfilePopup';
import LoadingToast from './components/common/LoadingToast';
import { api, FALLBACK_PRICES } from './services/wareraApi';
import { isRankScanning } from './services/rankStore';
import { isIdleVisit, reloadNow } from './services/freshVisit';
import { setInRanks } from './services/ranksSession';
import { shouldReloadOnReturn } from './services/ranksAbsence';
import { readRoute, saveRoute, clearRouteFields } from './services/routeStore';
import { hasActiveUserLoad, startLoading, stopLoading, trackLoading, useLoadingTasks } from './services/loadingStore';
import { RECIPES } from './data/gameData';

const DOSSIER_REFRESH_MS = 30 * 1000;

// The game PP value per item changes slowly, so the background poll reads it
// once a minute. A manual refresh always reads it.
let ppMoneyFetchedAt = 0;

export default function App() {
  const [apiToken, setApiToken] = useState(() => api.getToken());
  const [prices, setPrices] = useState(() => {
    if (isIdleVisit()) return FALLBACK_PRICES;
    try {
      const saved = localStorage.getItem('warera_live_prices');
      if (saved) return JSON.parse(saved);
    } catch {}
    return FALLBACK_PRICES;
  });
  // The game's own money value of one PP, per item. This is the figure behind
  // the in-game profit estimate, so every profit in the app uses it.
  const [ppMoney, setPpMoney] = useState(() => {
    if (isIdleVisit()) return {};
    try {
      const saved = localStorage.getItem('warera_pp_money');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {};
  });
  const [orderBook, setOrderBook] = useState({});
  const [isRefreshingPrices, setIsRefreshingPrices] = useState(false);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  
  // Saved player dossier { user, companies, equipment, totalWorkers }
  const [dossier, setDossier] = useState(() => {
    try {
      const saved = localStorage.getItem('warera_dossier');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [activeTab, setActiveTab] = useState(() => {
    const saved = readRoute().warEraTab || window.history.state?.warEraTab;
    return ['portfolio', 'terminal', 'ranks'].includes(saved) ? saved : 'portfolio';
  }); // 'portfolio' | 'terminal' | 'ranks'
  const portfolioRefreshRef = useRef(null);
  const [portfolioRefreshing, setPortfolioRefreshing] = useState(false);
  const [portfolioListing, setPortfolioListing] = useState(true);
  const [terminalItemCode, setTerminalItemCode] = useState(() => readRoute().terminalItemCode || 'ammo');
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  // A company opened from another page (such as Ranks) is shown on its own
  // company page inside the portfolio, without changing the loaded player.
  const [focusCompanyId, setFocusCompanyId] = useState(() => {
    const saved = readRoute();
    if (saved.focusCompanyId) return saved.focusCompanyId;
    if (saved.warEraView === 'details' && saved.companyId) return saved.companyId;
    return null;
  });
  // Changes when a new player profile loads, so the portfolio starts fresh on
  // its first page (the portfolio listing).
  const [portfolioKey, setPortfolioKey] = useState(() => {
    const saved = readRoute().portfolioKey;
    return typeof saved === 'number' ? saved : 0;
  });
  const [profileLoad, setProfileLoad] = useState(null);
  const loadingTasks = useLoadingTasks();
  const profileLoadCancelledRef = useRef(false);
  const profileLoadPausedRef = useRef(false);
  const profileLoadResumeRef = useRef(null);
  const portfolioKeyRef = useRef(portfolioKey);
  portfolioKeyRef.current = portfolioKey;
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const portfolioScrollRef = useRef(null);
  const portfolioHoldRef = useRef(null);
  const portfolioHoldTimerRef = useRef(null);
  const ranksLeftAtRef = useRef(null);

  const releasePortfolioHold = () => {
    if (portfolioHoldTimerRef.current) {
      clearTimeout(portfolioHoldTimerRef.current);
      portfolioHoldTimerRef.current = null;
    }
    if (portfolioHoldRef.current) {
      stopLoading(portfolioHoldRef.current);
      portfolioHoldRef.current = null;
    }
  };

  const beginPortfolioHold = () => {
    releasePortfolioHold();
    portfolioHoldRef.current = startLoading('Loading portfolio…');
    portfolioHoldTimerRef.current = setTimeout(() => {
      releasePortfolioHold();
    }, 20000);
  };

  // Store the initial profile snapshot in the first history entry.
  useEffect(() => {
    window.history.replaceState({ ...(window.history.state || {}), warEraTab: activeTab, dossier, focusCompanyId, portfolioKey }, '');
    saveRoute({ warEraTab: activeTab, terminalItemCode, focusCompanyId, portfolioKey });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the saved route current, so a reload opens the same page.
  useEffect(() => {
    saveRoute({ warEraTab: activeTab, terminalItemCode, focusCompanyId, portfolioKey });
  }, [activeTab, terminalItemCode, focusCompanyId, portfolioKey]);

  // Always start at the top when switching tabs or returning to a page.
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    if (portfolioScrollRef.current) {
      portfolioScrollRef.current.scrollTop = 0;
    }
  }, [activeTab, portfolioKey, focusCompanyId]);

  // Keep one browser history entry per tab, so Back returns to the previous
  // tab instead of leaving the whole site.
  const changeTab = (tab) => {
    if (tab === activeTab) return;
    const enteringPortfolio = tab === 'portfolio';
    let nextKey = portfolioKey;
    if (enteringPortfolio) {
      // Always return to the first portfolio page (companies).
      clearRouteFields(['warEraView', 'section', 'companyId']);
      nextKey = portfolioKey + 1;
      setPortfolioKey(nextKey);
    }
    setFocusCompanyId(null);
    window.history.replaceState({ ...(window.history.state || {}), warEraTab: activeTab, dossier, focusCompanyId, portfolioKey }, '');
    window.history.pushState({ ...(window.history.state || {}), warEraTab: tab, dossier, focusCompanyId: null, portfolioKey: nextKey }, '');
    setActiveTab(tab);
  };

  useEffect(() => {
    const onPop = (event) => {
      const st = event.state || {};
      const nextTab = st.warEraTab || 'portfolio';
      const isNewPortfolio = typeof st.portfolioKey === 'number' && st.portfolioKey !== portfolioKeyRef.current;
      if (st.dossier && isNewPortfolio) beginPortfolioHold();
      if (st.dossier) setDossier(st.dossier);
      const enteringPortfolio = nextTab === 'portfolio' && activeTabRef.current !== 'portfolio' && !st.focusCompanyId;
      if (enteringPortfolio) {
        // Back into the portfolio always opens the companies page first.
        clearRouteFields(['warEraView', 'section', 'companyId']);
        window.history.replaceState({ ...st, warEraView: null, section: null, companyId: null }, '');
        setPortfolioKey(portfolioKeyRef.current + 1);
      } else if (typeof st.portfolioKey === 'number') {
        setPortfolioKey(st.portfolioKey);
      }
      setActiveTab(nextTab);
      setFocusCompanyId(st.focusCompanyId ?? null);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Track time spent away from the ranks section. Returning after more than a
  // minute reloads the page to its default ranks view. While in ranks, disable
  // the automatic idle reload.
  useEffect(() => {
    if (activeTab === 'ranks') {
      setInRanks(true);
      const leftAt = ranksLeftAtRef.current;
      if (shouldReloadOnReturn(leftAt, Date.now())) {
        reloadNow();
        return;
      }
      ranksLeftAtRef.current = null;
    } else {
      setInRanks(false);
      if (ranksLeftAtRef.current === null) ranksLeftAtRef.current = Date.now();
    }
  }, [activeTab]);

  // Reload when the browser tab was hidden for more than a minute while in ranks.
  useEffect(() => {
    let hiddenAt = null;
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        if (activeTabRef.current === 'ranks') hiddenAt = Date.now();
        return;
      }
      if (hiddenAt && activeTabRef.current === 'ranks' && Date.now() - hiddenAt > 60 * 1000) {
        reloadNow();
      }
      hiddenAt = null;
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const handleNavigateToTerminal = (itemCode) => {
    if (itemCode) {
      setTerminalItemCode(itemCode);
    }
    changeTab('terminal');
  };

  // Compute live effective market spot prices directly from the real order book
  // (Mid-point of best bid and best ask represents actual current trading level in game)
  const effectivePrices = useMemo(() => {
    const map = { ...prices };
    if (orderBook && typeof orderBook === 'object') {
      Object.keys(orderBook).forEach(code => {
        const ob = orderBook[code];
        const buy = ob?.buyOrders?.[0]?.price;
        const sell = ob?.sellOrders?.[0]?.price;
        if (typeof buy === 'number' && typeof sell === 'number') {
          map[code] = (buy + sell) / 2;
        } else if (typeof buy === 'number') {
          map[code] = buy;
        } else if (typeof sell === 'number') {
          map[code] = sell;
        }
      });
      if (map.coca !== undefined) map.mysteriousPlant = map.coca;
      if (map.cocain !== undefined) map.pill = map.cocain;
      if (map.pill !== undefined) map.cocain = map.pill;
      if (map.mysteriousPlant !== undefined) map.coca = map.mysteriousPlant;
    }
    return map;
  }, [prices, orderBook]);

  // Refresh live spot prices and order book depth. force = true always gets
  // fresh game data (prices, order book and PP values).
  const refreshPrices = async (force = false) => {
    // Background market refreshes must not overlap a user-started load.
    if (!force && hasActiveUserLoad()) return;
    setIsRefreshingPrices(true);
    try {
      const itemCodes = RECIPES.map(r => r.id);
      const [pricesRes, orderBookRes] = await Promise.allSettled([
        api.getPrices(),
        api.getTopOrders(itemCodes)
      ]);

      if (pricesRes.status === 'fulfilled' && pricesRes.value && Object.keys(pricesRes.value).length > 0) {
        setPrices(pricesRes.value);
        setIsLiveConnected(true);
        try {
          localStorage.setItem('warera_live_prices', JSON.stringify(pricesRes.value));
        } catch {}
      }
      if (orderBookRes.status === 'fulfilled' && orderBookRes.value && Object.keys(orderBookRes.value).length > 0) {
        setOrderBook(orderBookRes.value);
      }

      const now = Date.now();
      if (force || !ppMoneyFetchedAt || now - ppMoneyFetchedAt > 60 * 1000) {
        ppMoneyFetchedAt = now;
        const pp = await api.getPpMoneyValues();
        if (pp && Object.keys(pp).length > 0) {
          setPpMoney(pp);
          try {
            localStorage.setItem('warera_pp_money', JSON.stringify(pp));
          } catch {}
        }
      }
    } catch (err) {
      console.warn('Could not refresh market data:', err);
    } finally {
      setIsRefreshingPrices(false);
    }
  };

  useEffect(() => {
    refreshPrices();
    const interval = setInterval(refreshPrices, 10000); // 10-second responsive refresh for fast-moving market
    return () => clearInterval(interval);
  }, []);

  const handleUpdateToken = (newToken) => {
    api.setToken(newToken);
    setApiToken(newToken);
    refreshPrices(true);
  };

  const handleSyncUser = (newDossier) => {
    const prevId = dossier?.user?._id || dossier?.user?.id || dossier?.user?.username;
    const nextId = newDossier?.user?._id || newDossier?.user?.id || newDossier?.user?.username;
    const isNewProfile = Boolean(nextId && nextId !== prevId);
    try {
      localStorage.setItem('warera_dossier', JSON.stringify(newDossier));
    } catch (e) {
      // Storage quota or error
    }
    if (isNewProfile) {
      beginPortfolioHold();
      clearRouteFields(['warEraView', 'section', 'companyId']);
      window.history.replaceState({ ...(window.history.state || {}), warEraTab: activeTab, dossier, focusCompanyId, portfolioKey }, '');
      const newKey = portfolioKey + 1;
      window.history.pushState({ warEraTab: 'portfolio', dossier: newDossier, focusCompanyId: null, portfolioKey: newKey }, '');
      setDossier(newDossier);
      setFocusCompanyId(null);
      setPortfolioKey(newKey);
      setActiveTab('portfolio');
    } else {
      setDossier(newDossier);
    }
  };

  // Background polling of the user dossier (companies, stored output, workers).
  // One refresh costs many calls, so it runs every 30 seconds and skips a tick
  // while a country scan runs. The scan then gets the whole API budget.
  useEffect(() => {
    if (activeTab === 'ranks') return undefined;
    const targetUserId = dossier?.user?._id || dossier?.user?.id || dossier?.user?.username;
    if (!targetUserId) return undefined;

    let isCancelled = false;
    let inFlight = false;
    const refreshDossier = async () => {
      // One refresh costs many calls and can take longer than the interval, so
      // never overlap two of them. Skip the tick while a country scan runs.
      if (inFlight || isRankScanning() || hasActiveUserLoad()) return;
      inFlight = true;
      try {
        const freshDossier = await api.resolveUserFull(targetUserId);
        if (!isCancelled && freshDossier?.user) {
          setDossier(freshDossier);
          try {
            localStorage.setItem('warera_dossier', JSON.stringify(freshDossier));
          } catch {}
        }
      } catch (err) {
        console.warn('Background dossier refresh:', err.message);
      } finally {
        inFlight = false;
      }
    };

    refreshDossier();
    const interval = setInterval(refreshDossier, DOSSIER_REFRESH_MS);
    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }, [dossier?.user?._id, dossier?.user?.username, activeTab]);

  const handleDisconnect = () => {
    releasePortfolioHold();
    setDossier(null);
    setFocusCompanyId(null);
    try {
      localStorage.removeItem('warera_dossier');
    } catch (e) {}
  };

  const handleSwitchUser = async (input) => {
    await trackLoading('Loading player…', async () => {
      const freshDossier = await api.resolveUserFull(input);
      if (!freshDossier?.user) {
        throw new Error('Player not found.');
      }
      handleSyncUser(freshDossier);
      setIsSyncModalOpen(false);
    });
  };

  const user = dossier?.user;

  // Open a company page from anywhere in the app (for example Ranks). The
  // loaded player stays the same.
  const handleOpenCompany = (companyId) => {
    if (!companyId) return;
    clearRouteFields(['warEraView', 'section', 'companyId']);
    window.history.replaceState({ ...(window.history.state || {}), warEraTab: activeTab, dossier, focusCompanyId, portfolioKey }, '');
    window.history.pushState({ warEraTab: 'portfolio', dossier, focusCompanyId: companyId, portfolioKey }, '');
    setFocusCompanyId(companyId);
    if (activeTab !== 'portfolio') setActiveTab('portfolio');
  };

  // Open another player's profile, the same way the header player switch does.
  const handleOpenPlayer = async (playerId) => {
    if (!playerId) return;
    const currentId = user?._id || user?.id || user?.username;
    if (playerId === currentId) {
      if (activeTab !== 'portfolio') changeTab('portfolio');
      return;
    }

    profileLoadCancelledRef.current = false;
    profileLoadPausedRef.current = false;
    profileLoadResumeRef.current = null;
    setProfileLoad({ targetId: playerId, user: null, progress: 8, status: 'loading' });

    let lite = null;
    try {
      lite = await api.getUserLite(playerId);
    } catch (e) {}
    if (profileLoadCancelledRef.current) {
      setProfileLoad(null);
      return;
    }
    setProfileLoad((prev) => (prev && prev.targetId === playerId ? { ...prev, user: lite, progress: 25 } : prev));

    const timer = setInterval(() => {
      if (profileLoadCancelledRef.current) {
        clearInterval(timer);
        return;
      }
      if (profileLoadPausedRef.current) return;
      setProfileLoad((prev) => {
        if (!prev || prev.targetId !== playerId) return prev;
        return { ...prev, progress: Math.min(85, (prev.progress || 0) + 4) };
      });
    }, 400);

    try {
      const freshDossier = await api.resolveUserFull(playerId);
      if (profileLoadCancelledRef.current) return;
      if (profileLoadPausedRef.current) {
        const decision = await new Promise((resolve) => {
          profileLoadResumeRef.current = resolve;
        });
        if (decision === 'cancel' || profileLoadCancelledRef.current) return;
      }
      if (freshDossier?.user && !profileLoadCancelledRef.current) {
        handleSyncUser(freshDossier);
      }
    } catch (err) {
      console.warn('Open player failed:', err?.message);
    } finally {
      clearInterval(timer);
      profileLoadResumeRef.current = null;
      setProfileLoad(null);
    }
  };

  const handleCancelProfileLoad = () => {
    profileLoadPausedRef.current = true;
    setProfileLoad((prev) => (prev ? { ...prev, status: 'confirm' } : prev));
  };

  const handleProfileLoadDecision = (choice) => {
    if (choice === 'cancel') {
      profileLoadCancelledRef.current = true;
      profileLoadPausedRef.current = false;
      if (profileLoadResumeRef.current) {
        profileLoadResumeRef.current('cancel');
        profileLoadResumeRef.current = null;
      }
      setProfileLoad(null);
    } else {
      profileLoadPausedRef.current = false;
      if (profileLoadResumeRef.current) {
        profileLoadResumeRef.current('continue');
        profileLoadResumeRef.current = null;
      }
      setProfileLoad((prev) => (prev ? { ...prev, status: 'loading' } : prev));
    }
  };

  // First page (Binance-inspired onboarding / profile link gate)
  if (!user) {
    return (
      <LandingPage
        prices={effectivePrices}
        orderBook={orderBook}
        onConnectUser={handleSyncUser}
      />
    );
  }

  return (
    <div className="h-screen bg-[#f8fafc] text-slate-900 flex flex-col font-sans selection:bg-amber-100 selection:text-amber-900 overflow-hidden">
      
      {/* Header */}
      <Header
        userData={user}
        onOpenSyncModal={() => setIsSyncModalOpen(true)}
        onDisconnect={handleDisconnect}
        onSwitchUser={handleSwitchUser}
        activeTab={activeTab}
        setActiveTab={changeTab}
        showRefresh={activeTab === 'portfolio' && portfolioListing || activeTab === 'ranks'}
        isRefreshing={false}
        onRefresh={() => {
          if (activeTab === 'ranks') reloadNow();
          else portfolioRefreshRef.current?.();
        }}
      />

      {/* Main Full-Height Viewport */}
      <main className="flex-1 w-full overflow-hidden flex flex-col">
        {activeTab === 'terminal' && (
          <WarEraTerminal
            prices={effectivePrices}
            vwapPrices={prices}
            orderBook={orderBook}
            onRefreshPrices={() => refreshPrices(true)}
            isRefreshing={isRefreshingPrices}
            initialItemCode={terminalItemCode}
          />
        )}

        {activeTab === 'portfolio' && (
          <div ref={portfolioScrollRef} className="flex-1 w-full overflow-y-auto flex flex-col">
            <CompanyPortfolio
              key={portfolioKey}
              dossier={dossier}
              prices={effectivePrices}
              ppMoney={ppMoney}
              focusCompanyId={focusCompanyId}
              onInitialLoadsReady={releasePortfolioHold}
              onFocusHandled={() => setFocusCompanyId(null)}
              onOpenPlayer={handleOpenPlayer}
              onOpenSyncModal={() => setIsSyncModalOpen(true)}
              onRefreshPrices={() => refreshPrices(true)}
              onUpdateDossier={handleSyncUser}
              onNavigateToTerminal={handleNavigateToTerminal}
              onRegisterRefresh={(fn) => { portfolioRefreshRef.current = fn; }}
              onPortfolioRefreshingChange={setPortfolioRefreshing}
              onListingViewChange={setPortfolioListing}
            />
          </div>
        )}

        {activeTab === 'ranks' && (
          <div className="flex-1 w-full overflow-hidden flex flex-col">
            <RankPage
              currentUser={user}
              onOpenCompany={handleOpenCompany}
              onOpenPlayer={handleOpenPlayer}
            />
          </div>
        )}
      </main>

      {/* Profile Sync Modal */}
      <ProfileSyncModal
        isOpen={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
        onSyncUser={handleSyncUser}
        currentUserData={user}
      />

      {activeTab !== 'terminal' && !profileLoad && loadingTasks.length > 0 ? (
        <LoadingToast
          avatarUrl={user?.avatarUrl}
          username={user?.username}
          label={loadingTasks[loadingTasks.length - 1].label}
        />
      ) : null}

      {activeTab !== 'terminal' && profileLoad ? (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[min(92vw,420px)] rounded-2xl border border-slate-200 bg-white shadow-2xl p-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-slate-200 bg-slate-100 shrink-0 flex items-center justify-center">
              {profileLoad.user?.avatarUrl ? (
                <img src={profileLoad.user.avatarUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <span className="text-slate-500 font-bold text-sm">
                  {(profileLoad.user?.username || '?').slice(0, 1).toUpperCase()}
                </span>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">
                {profileLoad.user?.username || 'Loading profile...'}
              </p>
              <div className="mt-1 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-amber-500 transition-all"
                  style={{ width: `${profileLoad.progress || 0}%` }}
                />
              </div>
            </div>
            <button
              type="button"
              onClick={handleCancelProfileLoad}
              className="px-2 py-1 text-xs font-bold text-slate-600 hover:text-slate-900"
            >
              Cancel
            </button>
          </div>
          {profileLoad.status === 'confirm' ? (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-2.5">
              <p className="text-xs text-slate-700">
                Cancel loading this profile? You will stay on the current profile.
              </p>
              <div className="mt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleProfileLoadDecision('continue')}
                  className="px-2.5 py-1 text-xs font-bold rounded-lg bg-white border border-slate-200 text-slate-700"
                >
                  Continue loading
                </button>
                <button
                  type="button"
                  onClick={() => handleProfileLoadDecision('cancel')}
                  className="px-2.5 py-1 text-xs font-bold rounded-lg bg-rose-600 text-white"
                >
                  Yes, cancel
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <UserProfilePopupHost
        onLoadProfile={handleOpenPlayer}
        currentUserId={user?._id || user?.id || user?.username}
      />

    </div>
  );
}
