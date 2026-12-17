import React, { useState, useEffect, useMemo } from 'react';
import Header from './components/layout/Header';
import WarEraTerminal from './components/trade/WarEraTerminal';
import CompanyPortfolio from './components/portfolio/CompanyPortfolio';
import RankPage from './components/ranks/RankPage';
import ProfileSyncModal from './components/layout/ProfileSyncModal';
import LandingPage from './components/layout/LandingPage';
import { api, FALLBACK_PRICES } from './services/wareraApi';
import { isRankScanning } from './services/rankStore';
import { isIdleVisit } from './services/freshVisit';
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

  const [activeTab, setActiveTab] = useState('portfolio'); // 'portfolio' | 'terminal'
  const [terminalItemCode, setTerminalItemCode] = useState('ammo');
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  // A company opened from another page (such as Ranks) is shown on its own
  // company page inside the portfolio, without changing the loaded player.
  const [focusCompanyId, setFocusCompanyId] = useState(null);
  // Changes when a new player profile loads, so the portfolio starts fresh on
  // its first page (the portfolio listing).
  const [portfolioKey, setPortfolioKey] = useState(0);

  // Keep one browser history entry per tab, so Back returns to the previous
  // tab instead of leaving the whole site.
  const changeTab = (tab) => {
    if (tab === activeTab) return;
    if (tab !== 'portfolio') setFocusCompanyId(null);
    window.history.pushState({ warEraTab: tab }, '');
    setActiveTab(tab);
  };

  useEffect(() => {
    const onPop = (event) => {
      const tab = event.state?.warEraTab;
      setActiveTab(tab || 'portfolio');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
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
    refreshPrices();
  };

  const handleSyncUser = (newDossier) => {
    const prevId = dossier?.user?._id || dossier?.user?.id || dossier?.user?.username;
    const nextId = newDossier?.user?._id || newDossier?.user?.id || newDossier?.user?.username;
    const isNewProfile = Boolean(nextId && nextId !== prevId);
    setDossier(newDossier);
    try {
      localStorage.setItem('warera_dossier', JSON.stringify(newDossier));
    } catch (e) {
      // Storage quota or error
    }
    if (isNewProfile) {
      // Every newly loaded player lands on the portfolio page first.
      setFocusCompanyId(null);
      setPortfolioKey((key) => key + 1);
      if (activeTab !== 'portfolio') {
        window.history.pushState({ warEraTab: 'portfolio' }, '');
        setActiveTab('portfolio');
      }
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
      if (inFlight || isRankScanning()) return;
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
    setDossier(null);
    setFocusCompanyId(null);
    try {
      localStorage.removeItem('warera_dossier');
    } catch (e) {}
  };

  const handleSwitchUser = async (input) => {
    const freshDossier = await api.resolveUserFull(input);
    if (!freshDossier?.user) {
      throw new Error('Player not found.');
    }
    handleSyncUser(freshDossier);
    setIsSyncModalOpen(false);
  };

  const user = dossier?.user;

  // Open a company page from anywhere in the app (for example Ranks). The
  // loaded player stays the same.
  const handleOpenCompany = (companyId) => {
    if (!companyId) return;
    setFocusCompanyId(companyId);
    if (activeTab !== 'portfolio') {
      window.history.pushState({ warEraTab: 'portfolio' }, '');
      setActiveTab('portfolio');
    }
  };

  // Open another player's profile, the same way the header player switch does.
  const handleOpenPlayer = async (playerId) => {
    if (!playerId) return;
    const currentId = user?._id || user?.id || user?.username;
    if (playerId === currentId) {
      if (activeTab !== 'portfolio') {
        window.history.pushState({ warEraTab: 'portfolio' }, '');
        setActiveTab('portfolio');
      }
      return;
    }
    await handleSwitchUser(playerId);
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
          <div className="flex-1 w-full overflow-y-auto flex flex-col">
            <CompanyPortfolio
              key={portfolioKey}
              dossier={dossier}
              prices={effectivePrices}
              ppMoney={ppMoney}
              focusCompanyId={focusCompanyId}
              onFocusHandled={() => setFocusCompanyId(null)}
              onOpenPlayer={handleOpenPlayer}
              onOpenSyncModal={() => setIsSyncModalOpen(true)}
              onRefreshPrices={() => refreshPrices(true)}
              onUpdateDossier={handleSyncUser}
              onNavigateToTerminal={handleNavigateToTerminal}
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

    </div>
  );
}
