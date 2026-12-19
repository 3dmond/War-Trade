import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

vi.mock('../services/wareraApi', () => ({
  api: { getToken: () => null, resolveUserFull: vi.fn(), getAllCountries: vi.fn().mockResolvedValue([]), getPrices: vi.fn().mockResolvedValue({}), getOrderBook: vi.fn().mockResolvedValue({}), getTopOrders: vi.fn().mockResolvedValue({}), getPpMoneyValues: vi.fn().mockResolvedValue({}) },
  FALLBACK_PRICES: {},
}));
vi.mock('../services/rankStore', () => ({ isRankScanning: () => false }));
vi.mock('../services/loadingStore', () => ({
  hasActiveUserLoad: () => false,
  startLoading: vi.fn(),
  stopLoading: vi.fn(),
  trackLoading: async (_l, fn) => fn(),
  useLoadingTasks: () => ({ tasks: [], add: vi.fn(), remove: vi.fn() }),
}));
vi.mock('../services/routeStore', () => ({
  readRoute: () => ({ warEraTab: 'portfolio' }),
  saveRoute: vi.fn(),
  clearRouteFields: vi.fn(),
}));
vi.mock('../data/gameData', () => ({ RECIPES: [] }));
vi.mock('../components/portfolio/CompanyPortfolio', () => ({ default: () => null }));
vi.mock('../components/trade/WarEraTerminal', () => ({ default: () => null }));
vi.mock('../components/ranks/RankPage', () => ({ default: () => null }));
vi.mock('../components/layout/LandingPage', () => ({ default: () => null }));
vi.mock('../components/layout/ProfileSyncModal', () => ({ default: () => null }));
vi.mock('../components/common/UserProfilePopup', () => ({ default: () => null }));
const reloadNowMock = vi.fn();
vi.mock('../services/freshVisit', () => ({
  isIdleVisit: () => false,
  reloadNow: (...a) => reloadNowMock(...a),
  startActivityWatch: vi.fn(),
}));

import { ThemeProvider } from '../context/ThemeContext';
import App from '../App';

describe('App ranks leave-and-return reload', () => {
  let nowSpy;
  let fakeNow = 1000;
  beforeEach(() => {
    reloadNowMock.mockClear();
    localStorage.clear();
    localStorage.setItem('warera_dossier', JSON.stringify({
      user: { _id: 'u1', username: 'tester', country: 'us' },
      companies: [],
      totalWorkers: 0,
    }));
    nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => fakeNow);
  });
  afterEach(() => { nowSpy.mockRestore(); });

  it('calls reloadNow when returning to ranks after more than one minute', async () => {
    render(<ThemeProvider><App /></ThemeProvider>);
    const ranksBtn = await screen.findByText(/ranks/i);
    fireEvent.click(ranksBtn);
    const portfolioBtn = screen.getByText(/portfolio/i);
    fireEvent.click(portfolioBtn);
    // advance fake clock
    fakeNow = fakeNow + 61 * 1000;
    fireEvent.click(ranksBtn);
    expect(reloadNowMock).toHaveBeenCalled();
  });
});
