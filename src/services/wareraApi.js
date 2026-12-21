// WarEra tRPC API Client — updated for v0.27+ employee system
import { getItemValuePerPp, getGamePpValue } from '../data/marketMath.js';
import { resolveCountry, registerCountry, getCountryFlag, getCountryName } from '../data/wareraCountries.js';

const DEFAULT_TOKEN = 'wae_7152c6d478d157069e449cf27f377458bafc5133686f8c222252af4b8828f09e';

// Fallback baseline prices in case of network downtime
export const FALLBACK_PRICES = {
  grain: 0.078,
  limestone: 0.084,
  iron: 0.091,
  lead: 0.109,
  petroleum: 0.089,
  mysteriousPlant: 0.081,
  livestock: 1.554,
  fish: 3.729,
  wood: 0.100,
  steel: 1.725,
  concrete: 1.703,
  oil: 0.192,
  bread: 1.913,
  steak: 3.959,
  cookedFish: 8.607,
  lightAmmo: 0.202,
  ammo: 0.831,
  heavyAmmo: 3.627,
  pill: 38.68,
  paper: 0.213,
  case1: 3.69,
  case2: 23.67,
  woodenCase: 6.51
};

// Rate limit. The API allows 500 calls a minute with a key. Every call takes a
// slot in one queue: one request per 150 ms is 400 a minute, which leaves room
// for other tools on the same key. A 429 holds the queue, then retries.
const MIN_GAP_MS = 150;
let nextSlotAt = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function request(path, query, token) {
  const base = typeof window === 'undefined' ? 'https://api2.warera.io/trpc' : '/api/warera';
  const url = `${base}/${path}${query}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const now = Date.now();
    const wait = Math.max(0, nextSlotAt - now);
    nextSlotAt = Math.max(now, nextSlotAt) + MIN_GAP_MS;
    if (wait > 0) await sleep(wait);
    const res = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'x-api-key': token }
    });
    if (res.status === 429) {
      nextSlotAt = Date.now() + 2000 * attempt;
      await sleep(2000 * attempt);
      continue;
    }
    if (!res.ok) throw new Error(`API returned status ${res.status}`);
    return res.json();
  }
  throw new Error('API is rate limited');
}

// NOTE: workOffer endpoints were removed in v0.27+. Wages are now calculated from
// employee stats: (baseProduction + trainedProduction) / 4 * marketValue * wageExpectation

export class WarEraService {
  constructor(token = null) {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('warera_token') : null;
    this.token = token || saved || DEFAULT_TOKEN;
  }

  setToken(newToken) {
    this.token = newToken;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('warera_token', newToken);
    }
  }

  getToken() {
    return this.token;
  }

  async callTrpc(endpoint, queryObj = {}, options = {}) {
    // Some v0.28+ procedures (gameStat.*) take void input and reject an input object.
    const query = options.noInput ? '' : `?input=${encodeURIComponent(JSON.stringify(queryObj))}`;
    const payload = await request(endpoint, query, this.token);
    if (payload?.error) throw new Error(payload.error.message || 'Unknown RPC error');
    return payload?.result?.data;
  }

  async getPrices() {
    try {
      const data = await this.callTrpc('itemTrading.getPrices', {});
      if (data && typeof data === 'object' && Object.keys(data).length > 0) {
        // Normalize alias pairs so both naming conventions resolve perfectly
        if (data.coca !== undefined && data.mysteriousPlant === undefined) {
          data.mysteriousPlant = data.coca;
        }
        if (data.cocain !== undefined && data.pill === undefined) {
          data.pill = data.cocain;
        }
        if (data.pill !== undefined && data.cocain === undefined) {
          data.cocain = data.pill;
        }
        if (data.mysteriousPlant !== undefined && data.coca === undefined) {
          data.coca = data.mysteriousPlant;
        }

        // Record persistent live price tick for historical chart integration
        this.recordPriceTick(data);
        this.lastPrices = data;
        return data;
      }
      return FALLBACK_PRICES;
    } catch (e) {
      console.info('Using fallback market prices:', e.message);
      return FALLBACK_PRICES;
    }
  }

  async getTopOrders(itemCodes = []) {
    try {
      const data = await this.callTrpc('tradingOrder.getTopOrdersPerItemCode', { itemCodes });
      if (data && typeof data === 'object') {
        // Normalize alias pairs so both conventions resolve
        if (data.coca && !data.mysteriousPlant) {
          data.mysteriousPlant = data.coca;
        }
        if (data.cocain && !data.pill) {
          data.pill = data.cocain;
        }
        if (data.pill && !data.cocain) {
          data.cocain = data.pill;
        }
        if (data.mysteriousPlant && !data.coca) {
          data.coca = data.mysteriousPlant;
        }
        return data;
      }
      return {};
    } catch (e) {
      console.warn('Failed to fetch top orders:', e.message);
      return {};
    }
  }

  async getItemTrading(itemCode) {
    try {
      const realCode = (itemCode === 'mysteriousPlant') ? 'coca' : (itemCode === 'pill') ? 'cocain' : itemCode;
      const data = await this.callTrpc('itemTrading.getItemTrading', { itemCode: realCode });
      return data;
    } catch (e) {
      console.warn(`Failed to fetch trading data for ${itemCode}:`, e.message);
      return null;
    }
  }

  async getItemTopOrders(itemCode) {
    try {
      const realCode = (itemCode === 'mysteriousPlant') ? 'coca' : (itemCode === 'pill') ? 'cocain' : itemCode;
      const data = await this.callTrpc('tradingOrder.getTopOrders', { itemCode: realCode });
      return data;
    } catch (e) {
      console.warn(`Failed to fetch orders for ${itemCode}:`, e.message);
      return null;
    }
  }

  async getTransactions({ itemCode, limit = 50, cursor = undefined, transactionType = 'trading' } = {}) {
    try {
      const realCode = (itemCode === 'mysteriousPlant') ? 'coca' : (itemCode === 'pill') ? 'cocain' : itemCode;
      const params = { transactionType, limit };
      if (realCode) params.itemCode = realCode;
      if (cursor) params.cursor = cursor;
      const data = await this.callTrpc('transaction.getPaginatedTransactions', params);
      return data;
    } catch (e) {
      console.warn(`Failed to fetch transactions for ${itemCode}:`, e.message);
      return null;
    }
  }

  async get24hPriceChanges(itemCodes = []) {
    const changes = {};
    if (!itemCodes || itemCodes.length === 0) return changes;
    
    const cacheKey = 'warera_24h_price_changes';
    const now = Date.now();
    try {
      const cached = typeof localStorage !== 'undefined' ? localStorage.getItem(cacheKey) : null;
      if (cached) {
        const { timestamp, data } = JSON.parse(cached);
        if (now - timestamp < 60000 && data && Object.keys(data).length > 0) {
          return data;
        }
      }
    } catch {}

    const uniqueCodes = [...new Set(itemCodes)];
    const realCodeOf = (code) => (code === 'mysteriousPlant' ? 'coca' : (code === 'pill' ? 'cocain' : code));
    const realCodes = [...new Set(uniqueCodes.map(realCodeOf))];
    try {
      const rows = await this.callTrpcBatch(
        realCodes.map((realCode) => ({ endpoint: 'itemTrading.getItemTrading', input: { itemCode: realCode } }))
      );
      const entriesByReal = {};
      rows.forEach((row, index) => {
        const data = row?.data;
        const vals = data?.values || [];
        if (vals.length < 2) return;
        const today = vals[vals.length - 1]?.avgValue || data?.currentValue;
        const yesterday = vals[vals.length - 2]?.avgValue;
        if (typeof today !== 'number' || typeof yesterday !== 'number' || !(yesterday > 0)) return;
        entriesByReal[realCodes[index]] = {
          today,
          yesterday,
          changePct: ((today - yesterday) / yesterday) * 100,
          changeDiff: today - yesterday
        };
      });
      uniqueCodes.forEach((code) => {
        const entry = entriesByReal[realCodeOf(code)];
        if (!entry) return;
        changes[code] = entry;
        if (code === 'coca') changes.mysteriousPlant = entry;
        if (code === 'cocain') changes.pill = entry;
        if (code === 'pill') changes.cocain = entry;
        if (code === 'mysteriousPlant') changes.coca = entry;
      });
    } catch (e) {
      console.warn('Failed to fetch 24h price changes:', e.message);
    }

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(cacheKey, JSON.stringify({ timestamp: now, data: changes }));
      }
    } catch {}

    return changes;
  }


  recordPriceTick(pricesObj) {
    if (typeof localStorage === 'undefined') return;
    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const saved = localStorage.getItem('warera_price_ticks');
      const ticks = saved ? JSON.parse(saved) : [];
      
      // Avoid duplicate ticks within the same 30 seconds
      if (ticks.length > 0 && (nowSec - ticks[ticks.length - 1].time) < 30) {
        ticks[ticks.length - 1] = { time: nowSec, prices: pricesObj };
      } else {
        ticks.push({ time: nowSec, prices: pricesObj });
      }

      // Keep up to 1500 historical ticks
      if (ticks.length > 1500) {
        ticks.splice(0, ticks.length - 1500);
      }
      localStorage.setItem('warera_price_ticks', JSON.stringify(ticks));
    } catch (err) {
      // Storage full or private browsing
    }
  }

  getPriceTicks() {
    if (typeof localStorage === 'undefined') return [];
    try {
      const saved = localStorage.getItem('warera_price_ticks');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  }

  async getActiveBattles() {
    try {
      const data = await this.callTrpc('battle.getBattles', { isActive: true, limit: 15 });
      return data?.items || [];
    } catch (e) {
      console.warn('Failed to fetch active battles:', e);
      return [];
    }
  }

  async getLiveBattleData(battleId, roundNumber = undefined) {
    try {
      const params = { battleId };
      if (roundNumber !== undefined) params.roundNumber = roundNumber;
      return await this.callTrpc('battle.getLiveBattleData', params);
    } catch (e) {
      return null;
    }
  }

  async search(query) {
    try {
      const data = await this.callTrpc('search.searchAnything', { searchText: query });
      return data || {};
    } catch (e) {
      return {};
    }
  }

  async searchUsers(query) {
    try {
      const data = await this.callTrpc('search.searchUsers', { searchText: query });
      return Array.isArray(data) ? data : (data?.userIds || []);
    } catch (e) {
      return [];
    }
  }

  /**
   * One page of the current citizens of a country (v0.28+).
   * Returns { items: [{ _id, createdAt }], nextCursor }.
   */
  async getUsersByCountryPage({ countryId, limit = 100, cursor } = {}) {
    if (!countryId) return { items: [], nextCursor: undefined };
    const input = { countryId, limit };
    if (cursor) input.cursor = cursor;
    for (let attempt = 0; attempt < 6; attempt++) {
      try {
        const data = await this.callTrpc('user.getUsersByCountry', input);
        return {
          items: Array.isArray(data?.items) ? data.items : [],
          nextCursor: data?.nextCursor || undefined
        };
      } catch (e) {
        console.warn('Failed to fetch citizens:', e.message);
        await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
    return null;
  }

  /**
   * The game's own money value of one production point, per item (v0.28+).
   * This is the live metric behind the in-game profit estimate.
   */
  /**
   * Batch several tRPC procedures into one HTTP request.
   * tRPC counts a batch as one request against the rate limit, which keeps the
   * country scan well under the live API quota.
   * Returns one { data, error } row per entry, in the same order.
   */
  async callTrpcBatch(entries = []) {
    if (!Array.isArray(entries) || entries.length === 0) return [];
    const paths = entries.map((e) => e.endpoint).join(',');
    const inputObj = {};
    entries.forEach((e, i) => {
      inputObj[i] = e.input ?? {};
    });
    const query = `?batch=1&input=${encodeURIComponent(JSON.stringify(inputObj))}`;
    const payload = await request(paths, query, this.token);
    if (!Array.isArray(payload)) throw new Error('API batch returned an unexpected body');
    return payload.map((row) => (row?.error ? { error: row.error } : { data: row?.result?.data }));
  }

  /**
   * One page of a game ranking, best first. `rankingType: 'userWealth'` is
   * the game's own global net worth rank. Add `countryId` to keep only the
   * players of one country; their ranks stay global. Returns
   * { items: [{ user, country, value, rank }], nextCursor, ranking }.
   */
  async getRankingPage({ rankingType = 'userWealth', limit = 50, cursor, countryId } = {}) {
    const input = { rankingType, limit };
    if (cursor) input.cursor = cursor;
    if (countryId) input.countryId = countryId;
    try {
      return await this.callTrpc('ranking.getRankingPage', input);
    } catch (e) {
      console.warn('Failed to fetch ranking page:', e.message);
      return null;
    }
  }

  async getPpMoneyValues() {
    try {
      const data = await this.callTrpc('gameStat.getPpMoneyValueByItem', {}, { noInput: true });
      return data && typeof data === 'object' ? data : {};
    } catch (e) {
      console.warn('Failed to fetch PP money values:', e.message);
      return {};
    }
  }

  async getPpMoneyCached() {
    const now = Date.now();
    if (this._ppMoneyPromise && (now - (this._ppMoneyAt || 0)) < 300000) {
      return this._ppMoneyPromise;
    }
    this._ppMoneyAt = now;
    this._ppMoneyPromise = this.getPpMoneyValues();
    return this._ppMoneyPromise;
  }

  async getCountryById(countryId) {
    if (!countryId) return null;
    const staticResolved = resolveCountry(countryId);
    if (staticResolved && staticResolved.code !== 'HQ') {
      return {
        _id: staticResolved.id || countryId,
        name: staticResolved.name,
        code: staticResolved.code.toLowerCase()
      };
    }
    if (this._countryCache && this._countryCache.has(countryId)) {
      return this._countryCache.get(countryId);
    }
    try {
      const data = await this.callTrpc('country.getCountryById', { countryId });
      if (data) {
        registerCountry(data);
        if (!this._countryCache) this._countryCache = new Map();
        this._countryCache.set(countryId, data);
      }
      return data;
    } catch (e) {
      return null;
    }
  }

  async getAllCountries() {
    try {
      const data = await this.callTrpc('country.getAllCountries', {});
      if (Array.isArray(data)) {
        if (!this._countryCache) this._countryCache = new Map();
        data.forEach(c => {
          registerCountry(c);
          if (c._id) this._countryCache.set(c._id, c);
        });
      }
      return data;
    } catch (e) {
      console.warn('Failed to fetch all countries:', e.message);
      return null;
    }
  }

  async getUserLite(userId) {
    if (!userId) return null;
    if (this._userLiteCache && this._userLiteCache.has(userId)) {
      return this._userLiteCache.get(userId);
    }
    try {
      const data = await this.callTrpc('user.getUserLite', { userId });
      if (data) {
        if (!this._userLiteCache) this._userLiteCache = new Map();
        this._userLiteCache.set(userId, data);
      }
      return data;
    } catch (e) {
      return null;
    }
  }

  /**
   * Read many lite user records in one batched request. Results are also
   * stored in the lite cache so later single reads are instant.
   */
  async getUserLites(userIds = []) {
    const ids = [...new Set(userIds.filter(Boolean))];
    const result = {};
    if (ids.length === 0) return result;
    if (!this._userLiteCache) this._userLiteCache = new Map();
    const missing = [];
    ids.forEach((id) => {
      if (this._userLiteCache.has(id)) {
        result[id] = this._userLiteCache.get(id);
      } else {
        missing.push(id);
      }
    });
    if (missing.length === 0) return result;
    try {
      const rows = await this.callTrpcBatch(
        missing.map((id) => ({ endpoint: 'user.getUserLite', input: { userId: id } }))
      );
      rows.forEach((row, index) => {
        const data = row?.data || null;
        result[missing[index]] = data;
        if (data) this._userLiteCache.set(missing[index], data);
      });
    } catch (e) {
      const fallback = await Promise.all(missing.map((id) => this.getUserLite(id)));
      missing.forEach((id, index) => { result[id] = fallback[index]; });
    }
    return result;
  }

  async getUserById(userId) {
    try {
      return await this.callTrpc('user.getUserById', { userId });
    } catch (e) {
      return null;
    }
  }

  /**
   * Net worth of many citizens, as one map { userId: wealth }.
   * The game has no bulk wealth call, so users are read in small batches.
   * A failed batch is skipped; the other citizens still load.
   */
  async getUsersWealth(userIds = []) {
    const ids = [...new Set(userIds.filter(Boolean))];
    const wealth = {};
    const chunks = [];
    for (let i = 0; i < ids.length; i += 20) chunks.push(ids.slice(i, i + 20));
    let index = 0;
    const readChunks = async () => {
      while (index < chunks.length) {
        const chunk = chunks[index++];
        let rows = null;
        for (let attempt = 0; attempt < 3 && !rows; attempt++) {
          try {
            rows = await this.callTrpcBatch(
              chunk.map((userId) => ({ endpoint: 'user.getUserById', input: { userId } }))
            );
          } catch (e) {
            console.warn('Could not read a net worth batch:', e.message);
            if (attempt < 2) await sleep(1500 * (attempt + 1));
          }
        }
        (rows || []).forEach((row, i) => {
          const stats = row?.data?.stats?.wealth;
          if (!stats || typeof stats.total !== 'number') return;
          // If the API omits companies, derive it from the other parts.
          const companies = typeof stats.companies === 'number'
            ? stats.companies
            : Math.max(0, stats.total - ((stats.items || 0) + (stats.weapons || 0) + (stats.equipments || 0) + (stats.money || 0)));
          wealth[chunk[i]] = { ...stats, companies };
        });
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, chunks.length) }, readChunks));
    return wealth;
  }

  async getCompanyEmployees(companyId) {
    if (!companyId) return [];
    try {
      const data = await this.callTrpc('employee.getCompanyEmployees', { companyId });
      return Array.isArray(data) ? data : [];
    } catch (e) {
      console.warn(`Failed to fetch employees for company ${companyId}:`, e.message);
      return [];
    }
  }

  async getMyEmployees() {
    try {
      const data = await this.callTrpc('employee.getMyEmployees', {});
      return Array.isArray(data) ? data : [];
    } catch (e) {
      console.warn('Failed to fetch my employees:', e.message);
      return [];
    }
  }

  async getCompanyById(companyId) {
    try {
      return await this.callTrpc('company.getById', { companyId });
    } catch (e) {
      return null;
    }
  }

  /**
   * Enriches employee objects from the v0.27+ live game API.
   * Dynamic in-game conversion based on commodity recipe margins & market spot pricing.
   * Profit = Production Value - Salary
   */
  enrichEmployees(rawEmployees = [], companyContext = {}, prices = {}, ppMoney = {}) {
    if (!Array.isArray(rawEmployees) || rawEmployees.length === 0) return [];
    const itemCode = companyContext.itemCode || 'steel';
    const effectivePrices = (prices && Object.keys(prices).length > 0) ? prices : (this.lastPrices || {});
    const ratePerPp = (ppMoney && typeof ppMoney[itemCode] === 'number')
      ? getGamePpValue(itemCode, ppMoney)
      : getItemValuePerPp(itemCode, effectivePrices);

    return rawEmployees.map((e, idx) => {
      const hourlyWage = typeof e.wage === 'number' ? e.wage : (typeof e.estimate?.wage === 'number' ? e.estimate.wage : (typeof e.salary === 'number' ? e.salary : 0));
      const hourlyOutputPp = typeof e.estimate?.production === 'number' ? e.estimate.production : 0;
      const dailyOutputPp = hourlyOutputPp * 24;
      const dailyWage = hourlyWage * 24;
      const dailyProductionValue = dailyOutputPp * ratePerPp;
      const dailyProfit = dailyProductionValue - dailyWage;

      const baseProd = e.base?.production ?? e.baseProduction ?? 0;
      const trainedProd = e.trained?.production ?? e.trainedProduction ?? 0;
      const luck = (e.base?.luck ?? 0) + (e.trained?.luck ?? 0);
      const resp = (e.base?.responsibility ?? 0) + (e.trained?.responsibility ?? 0);

      // Resolve exact worker country and flag from real nationality MongoDB ObjectId
      const rawNat = e.nationality || e.country || e.countryCode || e.nationalityCode || null;
      const countryResolved = resolveCountry(rawNat);
      const workerCountryCode = countryResolved?.code && countryResolved.code !== 'HQ' ? countryResolved.code : null;
      const workerCountryName = countryResolved?.name && countryResolved.code !== 'HQ' ? countryResolved.name : null;
      const flagEmoji = countryResolved?.flag || (workerCountryCode ? getCountryFlag(workerCountryCode) : '🌐');

      return {
        id: e._id || `emp-${idx}`,
        _id: e._id,
        name: e.name || `Employee #${idx + 1}`,
        username: e.name || `Employee #${idx + 1}`,
        gender: e.gender || 'male',
        age: typeof e.age === 'number' ? e.age : 30,
        avatarUrl: e.avatarUrl || e.user?.avatarUrl || e.profilePicture || null,
        userId: e.user?._id || e.user || e.userId || null,
        level: e.level || e.user?.leveling?.level || null,

        // Production & Stats
        baseProduction: baseProd,
        trainedProduction: trainedProd,
        luck,
        responsibility: resp,
        traits: Array.isArray(e.traits) ? e.traits : [],
        potential: typeof e.potential === 'number' ? e.potential : null,
        potentialMax: typeof e.potentialMax === 'number' ? e.potentialMax : null,
        wageExpectation: typeof e.wageExpectation === 'number' ? e.wageExpectation : 1.0,

        // Compensation & Financials
        wage: hourlyWage,
        salary: hourlyWage,               // BTC/hr
        dailyWage,                        // BTC/day
        dailySalary: dailyWage,
        hourlyOutputPp,                   // PP/hr
        dailyOutputPp,                    // PP/day
        dailyProductionValue,             // BTC/day
        dailyProfit,                      // BTC/day
        ratePerPp,                        // BTC/PP

        // Status & Morale
        happiness: typeof e.happinessBreakdown?.value === 'number' ? e.happinessBreakdown.value : (typeof e.happiness === 'number' ? e.happiness : 50),
        happinessBreakdown: e.happinessBreakdown || null,
        productionBonus: typeof e.productionBonus?.total === 'number' ? e.productionBonus.total : (typeof e.productionBonus === 'number' ? e.productionBonus : 0),
        productionBonusData: e.productionBonus || null,
        breakdown: e.breakdown || null,
        tool: e.toolItem || null,
        toolItem: e.toolItem || null,
        toolStatus: e.toolStatus || null,
        specializations: e.specializations || {},
        eventModifiers: e.eventModifiers || [],
        trainingHistory: e.trainingHistory || [],
        nationality: rawNat,
        nationalityId: typeof rawNat === 'string' && rawNat.length === 24 ? rawNat : (countryResolved?.id || null),
        countryCode: workerCountryCode,
        countryName: workerCountryName,
        nationalityCode: workerCountryCode,
        nationalityName: workerCountryName,
        flagEmoji,

        // Context
        companyId: companyContext.id || e.company || null,
        companyName: companyContext.name || null,
        companyItemCode: companyContext.itemCode || null,
        companyDisabled: Boolean(e.companyDisabled || e._raw?.companyDisabled || companyContext.disabled || companyContext.isDisabled || companyContext.disabledAt),
        isCompanyDisabled: Boolean(e.companyDisabled || e._raw?.companyDisabled || companyContext.disabled || companyContext.isDisabled || companyContext.disabledAt),
        _raw: e
      };
    });
  }

  async getRegionById(regionId) {
    try {
      return await this.callTrpc('region.getById', { regionId });
    } catch (e) {
      return null;
    }
  }

  /**
   * True while map travel is on in the game. Travel was turned off in v0.28,
   * so `user.location` is frozen at the last region a player visited and is
   * stale. If the config cannot be read, assume travel is off.
   */
  async isMovementEnabled() {
    const now = Date.now();
    if (this._movementEnabled !== undefined && (now - (this._movementFetchedAt || 0)) < 300000) {
      return this._movementEnabled;
    }
    if (!this._movementPromise) {
      this._movementPromise = this.callTrpc('gameConfig.getGameConfig', {}, { noInput: true })
        .then((config) => Boolean(config?.mapTravel?.movementEnabled === true))
        .catch(() => false)
        .then((enabled) => {
          this._movementEnabled = enabled;
          this._movementFetchedAt = Date.now();
          this._movementPromise = null;
          return enabled;
        });
    }
    return this._movementPromise;
  }


  // workOffer.getById removed in v0.27 — work offers replaced by embedded employee system

  async getCompanyProductionBonus(companyId) {
    try {
      const data = await this.callTrpc('company.getProductionBonus', { companyId });
      return data || null;
    } catch (e) {
      console.warn(`Failed to fetch production bonus for ${companyId}:`, e.message);
      return null;
    }
  }

  async getCompanyFull(companyId, ownerUser = null, preloaded = null) {
    try {
      const comp = preloaded ? preloaded.comp : await this.getCompanyById(companyId);
      if (!comp) return null;

      // v0.27+: fetch actual company employees and manager in parallel
      const [rawEmployees, regionData, productionBonusData, managerDoc] = preloaded
        ? await Promise.all([
            preloaded.rawEmployees || [],
            comp.region ? this.getRegionById(comp.region) : null,
            preloaded.productionBonusData || null,
            preloaded.managerDoc || null
          ])
        : await Promise.all([
            this.getCompanyEmployees(companyId),
            comp.region ? this.getRegionById(comp.region) : null,
            this.getCompanyProductionBonus(companyId),
            this.callTrpc('manager.getByCompanyId', { companyId }).catch(() => null)
          ]);

      const isCompanyDocDisabled = Boolean(
        comp.disabledAt ||
        comp._raw?.disabledAt ||
        comp.disabled === true ||
        comp.isDisabled === true ||
        comp.companyDisabled === true ||
        comp.isClosed === true ||
        comp.isInactive === true ||
        comp.paused === true ||
        comp.isPaused === true ||
        comp.active === false ||
        comp.isActive === false ||
        comp.enabled === false ||
        comp.status === 'disabled' ||
        comp.status === 'inactive' ||
        comp.status === 'closed' ||
        comp.status === 'paused' ||
        (Array.isArray(rawEmployees) && rawEmployees.some(e => e.companyDisabled === true || e._raw?.companyDisabled === true))
      );

      const ppMoney = await this.getPpMoneyCached();
      const rawEnriched = this.enrichEmployees(
        rawEmployees, 
        { 
          id: companyId, 
          name: comp.name, 
          itemCode: comp.itemCode,
          disabled: isCompanyDocDisabled,
          isDisabled: isCompanyDocDisabled,
          disabledAt: comp.disabledAt || null
        }, 
        this.lastPrices || {},
        ppMoney
      );

      // Resolve each worker's official game profile picture (and name/level) when a
      // linked game account exists, so the workforce can show real avatars.
      const missingAvatarIds = [...new Set((rawEnriched || [])
        .filter((w) => !w.avatarUrl && w.userId)
        .map((w) => w.userId))];
      const liteUsers = missingAvatarIds.length ? await this.getUserLites(missingAvatarIds) : {};
      const employees = (rawEnriched || []).map((w) => {
        if (w.avatarUrl || !w.userId) return w;
        const u = liteUsers[w.userId];
        if (!u) return w;
        return {
          ...w,
          avatarUrl: u.avatarUrl || w.avatarUrl || null,
          username: w.username || u.username || w.name,
          name: w.name || u.username || w.username,
          level: w.level || u?.leveling?.level || null
        };
      });

      let owner = ownerUser;
      if (!owner && comp.user) {
        owner = await this.getUserLite(comp.user);
      }

      // Resolve manager user profile details (username, avatar, country, level)
      let managerUser = null;
      let managerCountryData = null;
      if (managerDoc?.user) {
        managerUser = await this.getUserLite(managerDoc.user).catch(() => null);
        if (managerUser?.country) {
          managerCountryData = await this.getCountryById(managerUser.country).catch(() => null);
        }
      }

      const totalBonusPct = typeof productionBonusData?.total === 'number'
        ? productionBonusData.total
        : undefined;

      const countryId = regionData?.country || comp.country;
      const countryData = countryId ? await this.getCountryById(countryId) : null;
      // v0.27+: country taxes shape is { income, market, manager } (manager replaced selfWork)
      const incomeTaxPct = typeof countryData?.taxes?.income === 'number' ? countryData.taxes.income : 9.0;
      const managerTaxPct = typeof countryData?.taxes?.manager === 'number' ? countryData.taxes.manager : 0;
      const breakRoomLevel = comp.activeUpgradeLevels?.breakRoom ?? 0;

      const manager = managerDoc ? {
        id: managerDoc._id,
        userId: managerDoc.user,
        username: managerUser?.username || 'Hired Manager',
        name: managerUser?.username || 'Hired Manager',
        avatarUrl: managerUser?.avatarUrl || null,
        level: managerUser?.leveling?.level || null,
        countryCode: managerCountryData?.code?.toUpperCase() || (typeof managerUser?.country === 'string' && managerUser.country.length === 2 ? managerUser.country.toUpperCase() : null),
        countryName: managerCountryData?.name || null,
        managementLevel: managerDoc.managementLevel || managerUser?.skills?.management?.level || 1,
        managementValue: managerUser?.skills?.management?.value || (managerDoc.managementLevel ? managerDoc.managementLevel + 1 : 1),
        hourlyWage: managerDoc.hourlyWage || 0,
        dailyWage: (managerDoc.hourlyWage || 0) * 24,
        productionBonusPercent: managerDoc.productionBonusPercent || (managerDoc.managementLevel ? managerDoc.managementLevel * 2 : 0),
        isInactive: managerDoc.isInactive || false
      } : null;
      const managerPay = manager?.dailyWage || 0;

      return {
        ...comp,
        id: comp._id,
        breakRoomLevel,
        maxEmployees: Math.min(breakRoomLevel, 3),
        employees: employees || [],
        workers: employees || [],   // alias for compat
        workerCount: (employees || []).length,
        manager,
        managerPay,
        hasManager: !!manager,
        regionName: regionData?.name || 'Regional Sector',
        countryCode: regionData?.countryCode?.toUpperCase() || 'HQ',
        mainCity: regionData?.mainCity || '',
        regionData: regionData || null,
        countryData: countryData || null,
        countryTaxes: countryData?.taxes || { income: 9, market: 1, manager: 0 },
        incomeTaxPct,
        managerTaxPct,
        productionBonusData: productionBonusData || null,
        productionBonus: totalBonusPct,
        totalBonusPct: totalBonusPct,
        strategicBonus: productionBonusData?.strategicBonus ?? 0,
        depositBonusPct: productionBonusData?.depositBonus ?? 0,
        ethicBonusPct: productionBonusData?.ethicSpecializationBonus ?? 0,
        countryBonusPct: productionBonusData?.strategicBonus ?? 0,
        hasDepositBonus: (productionBonusData?.depositBonus ?? 0) > 0,
        ownerUsername: owner?.username || 'Unknown',
        ownerId: owner?._id || comp.user,
        ownerAvatarUrl: owner?.avatarUrl || null,
        isRealGameCompany: true,
        disabled: isCompanyDocDisabled,
        isDisabled: isCompanyDocDisabled,
        companyDisabled: isCompanyDocDisabled,
        isCompanyDisabled: isCompanyDocDisabled,
        disabledAt: comp.disabledAt || null
      };
    } catch (e) {
      console.warn(`Failed to fetch full company details for ${companyId}:`, e.message);
      return null;
    }
  }

  async getUserCompanies(userId, ownerUser = null) {
    try {
      const allCompanyIds = [];
      let cursor = undefined;
      while (true) {
        const res = await this.callTrpc('company.getCompanies', { userId, cursor });
        if (!res || !Array.isArray(res.items)) break;
        allCompanyIds.push(...res.items);
        if (!res.nextCursor) break;
        cursor = res.nextCursor;
      }

      if (allCompanyIds.length === 0) return [];
      
      // Fetch full company details in batched requests. One batch reads the
      // company doc, workers, production bonus and manager for every company
      // in the chunk, so the rate limiter does not stall on each call.
      const companies = [];
      const batchSize = 4;
      for (let i = 0; i < allCompanyIds.length; i += batchSize) {
        const batch = allCompanyIds.slice(i, i + batchSize);
        const prefetched = new Map();
        try {
          const entries = [];
          batch.forEach((companyId) => {
            entries.push(
              { endpoint: 'company.getById', input: { companyId } },
              { endpoint: 'employee.getCompanyEmployees', input: { companyId } },
              { endpoint: 'company.getProductionBonus', input: { companyId } },
              { endpoint: 'manager.getByCompanyId', input: { companyId } }
            );
          });
          const rows = await this.callTrpcBatch(entries);
          batch.forEach((companyId, index) => {
            const compRow = rows[index * 4];
            const employeesRow = rows[index * 4 + 1];
            // Load this company through the normal path if a key read failed.
            if (compRow?.data && employeesRow?.data) {
              prefetched.set(companyId, {
                comp: compRow.data,
                rawEmployees: employeesRow.data,
                productionBonusData: rows[index * 4 + 2]?.data || null,
                managerDoc: rows[index * 4 + 3]?.data || null
              });
            }
          });
        } catch (e) {
          // Fall through to the normal single-company path.
        }
        const batchResults = await Promise.all(
          batch.map((cid) => this.getCompanyFull(cid, ownerUser, prefetched.get(cid) || null))
        );
        companies.push(...batchResults.filter(Boolean));
      }
      return companies;
    } catch (e) {
      console.warn('Failed to fetch user companies:', e.message);
      return [];
    }
  }

  /**
   * Light company list for the compare view: company id, name, item, staff and
   * manager pay. It skips region, country, bonus and owner lookups, so it
   * loads several times faster than the full dossier.
   */
  async getUserCompaniesLight(userId) {
    if (!userId) return [];
    try {
      const allIds = [];
      let cursor;
      while (true) {
        const res = await this.callTrpc('company.getCompanies', { userId, cursor });
        if (!res || !Array.isArray(res.items)) break;
        allIds.push(...res.items);
        if (!res.nextCursor) break;
        cursor = res.nextCursor;
      }
      if (allIds.length === 0) return [];

      const companies = [];
      const ppMoney = await this.getPpMoneyCached();
      const batchSize = 8;
      const makeCompany = (companyId, comp, rawEmployees, managerDoc) => {
        if (!comp) return null;
        const employees = this.enrichEmployees(
          Array.isArray(rawEmployees) ? rawEmployees : [],
          { id: companyId, name: comp.name, itemCode: comp.itemCode },
          this.lastPrices || {},
          ppMoney
        );
        return {
          _id: comp._id || companyId,
          id: comp._id || companyId,
          name: comp.name,
          itemCode: comp.itemCode,
          employees,
          workers: employees,
          workerCount: employees.length,
          managerPay: (managerDoc?.hourlyWage || 0) * 24,
          manager: managerDoc ? { hourlyWage: managerDoc.hourlyWage || 0 } : null
        };
      };
      const fetchSingle = async (companyId) => {
        try {
          const [comp, rawEmployees, managerDoc] = await Promise.all([
            this.getCompanyById(companyId),
            this.getCompanyEmployees(companyId),
            this.callTrpc('manager.getByCompanyId', { companyId }).catch(() => null)
          ]);
          return makeCompany(companyId, comp, rawEmployees, managerDoc);
        } catch (e) {
          console.warn(`Light company fetch failed for ${companyId}:`, e.message);
          return null;
        }
      };
      for (let i = 0; i < allIds.length; i += batchSize) {
        const chunk = allIds.slice(i, i + batchSize);
        try {
          const entries = [];
          chunk.forEach((companyId) => {
            entries.push(
              { endpoint: 'company.getById', input: { companyId } },
              { endpoint: 'employee.getCompanyEmployees', input: { companyId } },
              { endpoint: 'manager.getByCompanyId', input: { companyId } }
            );
          });
          const rows = await this.callTrpcBatch(entries);
          const failed = [];
          chunk.forEach((companyId, index) => {
            const comp = rows[index * 3]?.data;
            const rawEmployees = rows[index * 3 + 1]?.data;
            const managerDoc = rows[index * 3 + 2]?.data;
            if (!comp || rawEmployees === undefined) {
              failed.push(companyId);
              return;
            }
            const built = makeCompany(companyId, comp, rawEmployees, managerDoc);
            if (built) companies.push(built);
          });
          if (failed.length > 0) {
            const batch = await Promise.all(failed.map(fetchSingle));
            companies.push(...batch.filter(Boolean));
          }
        } catch (batchError) {
          const batch = await Promise.all(chunk.map(fetchSingle));
          companies.push(...batch.filter(Boolean));
        }
      }
      return companies;
    } catch (e) {
      console.warn('Light companies fetch failed:', e.message);
      return [];
    }
  }

  async getUserEquipment(userId) {
    try {
      return await this.callTrpc('inventory.fetchCurrentEquipment', { userId });
    } catch (e) {
      return null;
    }
  }

  async getTotalWorkers(userId) {
    try {
      return await this.callTrpc('worker.getTotalWorkersCount', { userId }) || 0;
    } catch (e) {
      return 0;
    }
  }

  // getWageStats(), getWorkOffersPaginated(), getWorkersByUser() all removed in v0.27+
  // Wages and worker data are now handled via the embedded employee system

  /**
   * Universal User Resolver:
   * Accepts:
   *  1. Direct 24-hex MongoDB user ID (e.g. 68373ebe842134b2efcfd795)
   *  2. WarEra profile URL (e.g. https://app.warera.io/user/68373ebe842134b2efcfd795 or /profile/...)
   *  3. Username string (e.g. -DonPelayo- or DonPelayo, case-insensitive, fuzzy or partial)
   * 
   * Returns a complete Dossier containing:
   *  - user profile (level, xp, skills, stats, rankings, military rank, wealth, dates)
   *  - all owned companies with live production PP, upgrade levels (storage, automatedEngine)
   *  - equipped weapons & armor with stats & durability
   *  - total workers employed and real assigned employees per company
   */
  async resolveUserFull(input) {
    if (!input || typeof input !== 'string') {
      throw new Error('Please enter a valid username, user ID, or profile link.');
    }

    input = input.trim();
    let userId = null;

    // Check 1: WarEra URL match: .../user/68373ebe842134b2efcfd795, .../company/..., or direct 24-hex ID
    const urlMatch = input.match(/[a-f\d]{24}/i);
    if (urlMatch) {
      const hexId = urlMatch[0];
      const maybeUser = await this.getUserById(hexId);
      if (maybeUser) {
        userId = hexId;
      } else {
        const maybeComp = await this.getCompanyById(hexId);
        if (maybeComp?.user) {
          userId = maybeComp.user;
        } else {
          userId = hexId;
        }
      }
    }

    // Check 2: If no 24-hex ID found in input, search by username across both user search endpoints
    if (!userId) {
      const cleanInput = input.replace(/^@/, '').trim();
      const [usersList, anythingRes] = await Promise.all([
        this.searchUsers(cleanInput),
        this.search(cleanInput)
      ]);

      let candidateIds = Array.from(new Set([
        ...(Array.isArray(usersList) ? usersList : []),
        ...(Array.isArray(anythingRes?.userIds) ? anythingRes.userIds : [])
      ]));

      // Fallback: try search without punctuation/spaces, typo permutations, or substring
      if (candidateIds.length === 0) {
        const variants = new Set();
        const stripped = cleanInput.replace(/[^a-zA-Z0-9]/g, '');
        if (stripped && stripped !== cleanInput) variants.add(stripped);
        // Common single-letter typos like double vs single consonants (e.g. Abbadon -> Abaddon)
        variants.add(cleanInput.replace(/([a-zA-Z])\1/g, '$1'));
        variants.add(cleanInput.replace(/bb/g, 'b').replace(/d/g, 'dd'));
        if (cleanInput.length >= 4) {
          variants.add(cleanInput.slice(0, 4));
        }

        for (const variant of variants) {
          if (!variant || variant === cleanInput) continue;
          try {
            const [altUsers, altAny] = await Promise.all([
              this.searchUsers(variant),
              this.search(variant)
            ]);
            const newIds = [
              ...(Array.isArray(altUsers) ? altUsers : []),
              ...(Array.isArray(altAny?.userIds) ? altAny.userIds : [])
            ];
            if (newIds.length > 0) {
              candidateIds = Array.from(new Set([...candidateIds, ...newIds]));
              break;
            }
          } catch (e) {}
        }
      }

      if (candidateIds.length === 0) {
        throw new Error(`No players found matching "${input}". Check the spelling or paste your profile link directly.`);
      }

      // Fetch candidate usernames in one batch to match exact or best match
      const candidateIdsToRead = candidateIds.slice(0, 15);
      const candidateMap = await this.getUserLites(candidateIdsToRead);
      const valid = candidateIdsToRead.map((id) => candidateMap[id]).filter(Boolean);
      
      const cleanTarget = cleanInput.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      valid.sort((a, b) => {
        const aName = a.username || '';
        const bName = b.username || '';
        const aClean = aName.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
        const bClean = bName.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
        const aExact = aName.toLowerCase() === cleanInput.toLowerCase() ? 10 : (aClean === cleanTarget ? 8 : (aClean.startsWith(cleanTarget) ? 4 : 0));
        const bExact = bName.toLowerCase() === cleanInput.toLowerCase() ? 10 : (bClean === cleanTarget ? 8 : (bClean.startsWith(cleanTarget) ? 4 : 0));
        if (aExact !== bExact) return bExact - aExact;
        return (b.leveling?.level || 0) - (a.leveling?.level || 0);
      });
      userId = valid[0]?._id || candidateIds[0];
    }

    // Fetch user profile and equipment in parallel
    const [userProfile, equipment] = await Promise.all([
      this.getUserById(userId),
      this.getUserEquipment(userId),
    ]);

    if (!userProfile) {
      throw new Error(`User with ID ${userId} was not found on WarEra.`);
    }

    // Resolve user country, home region, current location and companies in
    // parallel. The companies read is the slowest part, so it must not wait
    // for the location lookups.
    const companiesPromise = this.getUserCompanies(userId, userProfile);
    try {
      const movementEnabled = await this.isMovementEnabled();
      const [homeRegionData, currentLocationData, userCountryData] = await Promise.all([
        userProfile.region ? this.getRegionById(userProfile.region) : null,
        movementEnabled && userProfile.location ? this.getRegionById(userProfile.location) : null,
        userProfile.country ? this.getCountryById(userProfile.country) : null
      ]);

      if (userCountryData) {
        userProfile.countryData = userCountryData;
        userProfile.countryName = userCountryData.name;
        userProfile.countryCode = userCountryData.code?.toUpperCase();
      }
      if (homeRegionData) {
        userProfile.homeRegionData = homeRegionData;
        userProfile.homeRegionName = homeRegionData.name;
        userProfile.homeCountryCode = homeRegionData.countryCode?.toUpperCase();
        userProfile.homeCity = homeRegionData.mainCity;
      }
      if (currentLocationData) {
        userProfile.currentLocationData = currentLocationData;
        userProfile.currentLocationName = currentLocationData.name;
        userProfile.currentCountryCode = currentLocationData.countryCode?.toUpperCase();
        userProfile.currentCity = currentLocationData.mainCity;
      }
    } catch (e) {
      console.warn('Failed to resolve user regions and country:', e.message);
    }

    // Fetch all user companies — workers embedded in company docs (v0.27+)
    const companies = await companiesPromise;

    // Ensure all companies have complete owner metadata
    const enrichedCompanies = (companies || []).map(comp => ({
      ...comp,
      ownerUsername: comp.ownerUsername || userProfile.username,
      ownerId: comp.ownerId || userProfile._id,
      ownerAvatarUrl: comp.ownerAvatarUrl || userProfile.avatarUrl || null,
      isRealGameCompany: true
    }));

    const totalEmployees = enrichedCompanies.reduce((sum, c) => sum + (c.employees?.length || 0), 0);

    return {
      user: userProfile,
      companies: enrichedCompanies,
      equipment: equipment || null,
      totalWorkers: totalEmployees,
    };
  }
}

export const api = new WarEraService();
