// Profit-maximizing allocation of handled worker tools across all active workers and companies.
// Only tools currently held by workers (non-broken) are included in the pool.

const GAIN_THRESHOLDS = {
  profit: 0.005,
  production: 0.05
};

function round1(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10) / 10;
}

function formatToolLabel(tool) {
  const bonus = round1(tool.bonus);
  const cond = tool.pct !== null && tool.pct !== undefined ? ` (${tool.pct}%)` : '';
  return `AnvilBreaker +${bonus}%${cond}`;
}

/**
 * Extracts all working (non-broken) tools currently held by any worker.
 */
export function extractHandledTools(rows = []) {
  const tools = [];
  rows.forEach((w) => {
    const toolObj = w.toolItem || w.tool || w._raw?.toolItem || null;
    const toolState = typeof toolObj?.state === 'number'
      ? toolObj.state
      : (typeof w.toolState === 'number' ? w.toolState : null);
    const isBroken = Boolean(w.toolBroken)
      || (toolState !== null && toolState <= 0)
      || w.toolStatus?.isBroken === true;

    if (isBroken) return;

    const bonus = typeof w.toolBonus === 'number' && w.toolBonus > 0
      ? w.toolBonus
      : (w.toolStatus?.bonusPercent ?? toolObj?.skills?.production ?? 0);

    if (bonus <= 0) return;

    const maxState = toolObj?.maxState || 100;
    const pct = typeof w.toolPct === 'number'
      ? w.toolPct
      : (toolState !== null ? Math.round((toolState / maxState) * 100) : null);

    tools.push({
      id: toolObj?._id || w.rowKey,
      holderRowKey: w.rowKey,
      bonus,
      pct
    });
  });
  return tools;
}

/**
 * Computes a worker's unboosted daily base PP (PP/day per +100% bonus).
 * Disabled workers return 0 so they never receive a tool.
 */
export function workerBaseDailyPp(w) {
  if (!w || w.disabled) return 0;

  const dailyPp = typeof w.dailyPp === 'number'
    ? w.dailyPp
    : (typeof w.dailyOutputPp === 'number'
        ? w.dailyOutputPp
        : (typeof w.hourlyOutputPp === 'number' ? w.hourlyOutputPp * 24 : 0));

  const totalBonus = typeof w.productionBonus === 'number'
    ? w.productionBonus
    : (typeof w.productionBonusData?.total === 'number' ? w.productionBonusData.total : 0);

  const bp = w.baseProduction ?? w._raw?.base?.production ?? 0;
  const tp = w.trainedProduction ?? w._raw?.trained?.production ?? 0;
  const statTotal = w.breakdown?.production?.total ?? (bp + tp);

  const basePp = dailyPp > 0 && totalBonus > -90
    ? dailyPp / (1 + totalBonus / 100)
    : (statTotal > 0 ? statTotal * 6 : 0);

  if (!Number.isFinite(basePp) || basePp <= 0) return 0;
  return basePp;
}

/**
 * Computes a worker's unboosted daily production value (BTC/day per +100% bonus).
 * Disabled workers return 0 so they never receive a tool.
 */
export function workerBaseDailyValue(w, companyById = new Map()) {
  const basePp = workerBaseDailyPp(w);
  if (basePp <= 0) return 0;

  const company = companyById.get(w.companyId);
  const valuePerPp = typeof w.valuePerPp === 'number'
    ? w.valuePerPp
    : (typeof w.ratePerPp === 'number' ? w.ratePerPp : (company?.ratePerPp || 0));

  if (!Number.isFinite(valuePerPp) || valuePerPp <= 0) return 0;
  return basePp * valuePerPp;
}

/**
 * Net daily profit gain (BTC/day) of giving a tool with `toolBonus`% to worker `w`
 * compared to `w` holding no tool, accounting for Handy (+40%) and Improviser (-25%).
 */
export function toolProfitForWorker(toolBonus, baseDailyValue, codes = new Set()) {
  if (baseDailyValue <= 0 || toolBonus <= 0) return 0;
  const hasHandy = codes.has('handy');
  const hasImproviser = codes.has('improviser');
  const netBonusPct = toolBonus + (hasHandy ? 40 : 0) - (hasImproviser ? 25 : 0);
  return baseDailyValue * (netBonusPct / 100);
}

/**
 * Exact maximum-weight rectangular bipartite matching (Hungarian algorithm).
 * Matches `nRows` tools to `nCols` columns (workers + dummy "unassigned" columns).
 * Returns an array `assignedCol` of length `nRows`.
 */
function solveMaxWeightMatching(weights, nRows, nCols) {
  if (nRows === 0) return [];
  let maxW = 0;
  for (let i = 0; i < nRows; i++) {
    for (let j = 0; j < nCols; j++) {
      if (weights[i][j] > maxW) maxW = weights[i][j];
    }
  }

  // 1-indexed potentials and matching arrays for standard O(nRows^2 * nCols) Hungarian
  const u = new Float64Array(nRows + 1);
  const v = new Float64Array(nCols + 1);
  const p = new Int32Array(nCols + 1);
  const way = new Int32Array(nCols + 1);

  for (let i = 1; i <= nRows; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Float64Array(nCols + 1).fill(Infinity);
    const used = new Uint8Array(nCols + 1);

    do {
      used[j0] = 1;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= nCols; j++) {
        if (used[j]) continue;
        const cost = maxW - weights[i0 - 1][j - 1];
        const cur = cost - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= nCols; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);

    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const assignedCol = new Array(nRows).fill(-1);
  for (let j = 1; j <= nCols; j++) {
    if (p[j] > 0) {
      assignedCol[p[j] - 1] = j - 1;
    }
  }
  return assignedCol;
}

/**
 * Computes the optimal tool allocation across all active workers and companies.
 * @param {'profit'|'production'} mode - 'profit' maximizes BTC/day, 'production' maximizes PP/day.
 */
export function planToolAllocations(rows = [], companyById = new Map(), getTraitCodes = () => new Set(), mode = 'profit') {
  const isProdMode = mode === 'production';
  const threshold = isProdMode ? GAIN_THRESHOLDS.production : GAIN_THRESHOLDS.profit;

  const tools = extractHandledTools(rows);
  if (tools.length === 0) {
    return { changed: false, totalGain: 0, actions: [], toolCount: 0, mode };
  }

  const activeWorkers = rows.filter((w) => !w.disabled);
  const currentToolByRowKey = new Map();
  tools.forEach((t) => currentToolByRowKey.set(t.holderRowKey, t));

  const workerMeta = activeWorkers.map((w) => {
    const baseMetric = isProdMode
      ? workerBaseDailyPp(w)
      : workerBaseDailyValue(w, companyById);
    const codes = getTraitCodes(w);
    const currentTool = currentToolByRowKey.get(w.rowKey) || null;
    return { w, baseMetric, codes, currentTool };
  });

  // Current total daily return (BTC/day or PP/day) from handled tools
  let currentTotal = 0;
  workerMeta.forEach(({ baseMetric, codes, currentTool }) => {
    if (!currentTool) return;
    currentTotal += toolProfitForWorker(currentTool.bonus, baseMetric, codes);
  });

  const nTools = tools.length;
  const nWorkers = workerMeta.length;
  const nCols = nWorkers + nTools; // extra nTools dummy columns = leave tool unassigned (gain 0)

  const weights = Array.from({ length: nTools }, (_, ti) => {
    const tool = tools[ti];
    const row = new Float64Array(nCols);
    for (let wi = 0; wi < nWorkers; wi++) {
      const meta = workerMeta[wi];
      const realGain = toolProfitForWorker(tool.bonus, meta.baseMetric, meta.codes);
      if (realGain <= 0) {
        row[wi] = 0;
      } else {
        // Tiny stability tie-breaker so identical-bonus tools stay put and avoid pointless swaps
        let tie = 0;
        if (tool.holderRowKey === meta.w.rowKey) tie = 1e-7;
        else if (meta.currentTool && meta.currentTool.bonus === tool.bonus) tie = 1e-9;
        row[wi] = realGain + tie;
      }
    }
    return row;
  });

  const assignedCol = solveMaxWeightMatching(weights, nTools, nCols);

  let optimalTotal = 0;
  const assignedToolByWorkerIdx = new Map();
  for (let ti = 0; ti < nTools; ti++) {
    const wi = assignedCol[ti];
    if (wi >= 0 && wi < nWorkers) {
      const meta = workerMeta[wi];
      const realGain = toolProfitForWorker(tools[ti].bonus, meta.baseMetric, meta.codes);
      if (realGain > 0) {
        optimalTotal += realGain;
        assignedToolByWorkerIdx.set(wi, tools[ti]);
      }
    }
  }

  const totalGain = optimalTotal - currentTotal;
  if (totalGain < threshold) {
    return { changed: false, totalGain: 0, actions: [], toolCount: tools.length, mode };
  }

  const actions = [];
  workerMeta.forEach(({ w, baseMetric, codes, currentTool }, wi) => {
    const nextTool = assignedToolByWorkerIdx.get(wi) || null;
    if (!currentTool && !nextTool) return;
    if (currentTool && nextTool && currentTool.bonus === nextTool.bonus) return;

    const basePp = workerBaseDailyPp(w);
    const currentPp = typeof w.dailyPp === 'number' && w.dailyPp > 0
      ? w.dailyPp
      : (typeof w.dailyOutputPp === 'number' && w.dailyOutputPp > 0
          ? w.dailyOutputPp
          : basePp * (1 + (w.productionBonus || 0) / 100));

    const currentMetric = isProdMode
      ? currentPp
      : (typeof w.dailyProfit === 'number'
          ? w.dailyProfit
          : (currentPp * (basePp > 0 ? baseMetric / basePp : 0)) - (w.dailyWage || 0));

    const oldGain = currentTool
      ? toolProfitForWorker(currentTool.bonus, baseMetric, codes)
      : 0;
    const newGain = nextTool
      ? toolProfitForWorker(nextTool.bonus, baseMetric, codes)
      : 0;
    const deltaMetric = newGain - oldGain;
    const nextMetric = currentMetric + deltaMetric;

    if (nextTool) {
      actions.push({
        rowKey: w.rowKey,
        name: w.name || 'Worker',
        company: w.companyName || '',
        kind: 'give',
        bonus: nextTool.bonus,
        pct: nextTool.pct,
        verb: `Give ${w.name || 'Worker'} AnvilBreaker `,
        metric: {
          mode,
          current: currentMetric,
          next: nextMetric,
          delta: deltaMetric
        },
        action: `Give ${w.name || 'Worker'} ${formatToolLabel(nextTool)}`
      });
    } else if (currentTool) {
      actions.push({
        rowKey: w.rowKey,
        name: w.name || 'Worker',
        company: w.companyName || '',
        kind: 'remove',
        bonus: currentTool.bonus,
        pct: currentTool.pct,
        verb: 'Remove AnvilBreaker ',
        metric: {
          mode,
          current: currentMetric,
          next: nextMetric,
          delta: deltaMetric
        },
        action: `Remove ${formatToolLabel(currentTool)}`
      });
    }
  });

  actions.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'give' ? -1 : 1;
    return b.bonus - a.bonus;
  });

  return {
    changed: actions.length > 0,
    totalGain,
    actions,
    toolCount: tools.length,
    mode
  };
}
