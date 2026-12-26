// Evaluates open-slot company moves and pairwise worker swaps across active companies.
import { workerBaseDailyPp } from './toolAllocation.js';

const GAIN_THRESHOLDS = {
  profit: 0.005,
  production: 0.05
};

const FACILITY_SOURCES = new Set(['management', 'manager', 'coreRegion', 'regional', 'deposit']);

function isDisabledCompany(c) {
  return Boolean(c?.isCompanyDisabled || c?.disabled || c?.companyDisabled);
}

/**
 * Resolves a company's facility bonus % (management + manager + regional/deposit).
 */
export function getCompanyFacilityBonusPct(company, sampleWorker = null) {
  if (sampleWorker?.productionBonusData?.contributions) {
    return sampleWorker.productionBonusData.contributions
      .filter((x) => FACILITY_SOURCES.has(x.source))
      .reduce((sum, x) => sum + (Number(x.percent) || 0), 0);
  }
  if (!company) return 0;
  const base = typeof company.totalBonusPct === 'number'
    ? company.totalBonusPct
    : (typeof company.productionBonus === 'number' ? company.productionBonus : 0);
  const managerPct = company.managerBonusPct
    ?? company.manager?.productionBonusPercent
    ?? (company.manager?.managementLevel ? company.manager.managementLevel * 2 : 0)
    ?? 0;
  return base + managerPct;
}

function getCompanyRatePerPp(company, sampleWorker = null) {
  if (typeof company?.ratePerPp === 'number' && company.ratePerPp > 0) return company.ratePerPp;
  if (typeof sampleWorker?.valuePerPp === 'number' && sampleWorker.valuePerPp > 0) return sampleWorker.valuePerPp;
  if (typeof sampleWorker?.ratePerPp === 'number' && sampleWorker.ratePerPp > 0) return sampleWorker.ratePerPp;
  return 0;
}

/**
 * Computes profitable open-slot moves and pairwise company swaps across active companies.
 * @param {'profit'|'production'} mode
 */
export function planCompanyMoves(rows = [], companyById = new Map(), mode = 'profit') {
  const isProdMode = mode === 'production';
  const threshold = isProdMode ? GAIN_THRESHOLDS.production : GAIN_THRESHOLDS.profit;

  const activeWorkers = rows.filter((w) => !w.disabled && w.companyId);
  if (activeWorkers.length === 0 || companyById.size < 2) {
    return { changed: false, totalGain: 0, actions: [], mode };
  }

  const workersByCompany = new Map();
  activeWorkers.forEach((w) => {
    const list = workersByCompany.get(w.companyId) || [];
    list.push(w);
    workersByCompany.set(w.companyId, list);
  });

  // Build active company metadata
  const companies = new Map();
  companyById.forEach((c, id) => {
    if (isDisabledCompany(c)) return;
    const members = workersByCompany.get(id) || [];
    const sample = members[0] || null;
    const facilityBonus = getCompanyFacilityBonusPct(c, sample);
    const ratePerPp = getCompanyRatePerPp(c, sample);
    const maxEmp = typeof c.maxEmployees === 'number' ? c.maxEmployees : members.length;
    const openSlots = Math.max(0, maxEmp - members.length);
    companies.set(id, {
      id,
      name: c.name || 'Company',
      facilityBonus,
      ratePerPp,
      openSlots
    });
  });

  if (companies.size < 2) {
    return { changed: false, totalGain: 0, actions: [], mode };
  }

  const evaluateMove = (w, targetCompany) => {
    const fromComp = companies.get(w.companyId);
    if (!fromComp || !targetCompany || fromComp.id === targetCompany.id) return null;

    const basePp = workerBaseDailyPp(w);
    if (basePp <= 0) return null;

    const curPp = typeof w.dailyPp === 'number' && w.dailyPp > 0
      ? w.dailyPp
      : (typeof w.dailyOutputPp === 'number' && w.dailyOutputPp > 0
          ? w.dailyOutputPp
          : basePp * (1 + (w.productionBonus || 0) / 100));

    const curBonus = typeof w.productionBonus === 'number' ? w.productionBonus : 0;
    const personalBonus = curBonus - fromComp.facilityBonus;
    const nextBonus = personalBonus + targetCompany.facilityBonus;
    const nextPp = Math.max(0, basePp * (1 + nextBonus / 100));

    const curRate = getCompanyRatePerPp(companyById.get(w.companyId), w);
    const nextRate = targetCompany.ratePerPp;
    if (!isProdMode && (curRate <= 0 || nextRate <= 0)) return null;

    const curProfit = typeof w.dailyProfit === 'number'
      ? w.dailyProfit
      : (curPp * curRate - (w.dailyWage || 0));
    const nextProfit = curProfit + (nextPp * nextRate - curPp * curRate);

    const current = isProdMode ? curPp : curProfit;
    const next = isProdMode ? nextPp : nextProfit;
    const delta = next - current;

    return {
      current,
      next,
      delta
    };
  };

  const actions = [];
  const movedKeys = new Set();
  let totalGain = 0;

  // 1. Greedy open-slot moves (best gain first)
  while (true) {
    let best = null;
    for (const w of activeWorkers) {
      if (movedKeys.has(w.rowKey)) continue;
      for (const comp of companies.values()) {
        if (comp.openSlots <= 0 || comp.id === w.companyId) continue;
        const res = evaluateMove(w, comp);
        if (!res || res.delta < threshold) continue;
        if (!best || res.delta > best.res.delta) {
          best = { w, comp, res };
        }
      }
    }
    if (!best) break;
    movedKeys.add(best.w.rowKey);
    const fromComp = companies.get(best.w.companyId);
    if (fromComp) fromComp.openSlots += 1;
    best.comp.openSlots -= 1;
    totalGain += best.res.delta;
    actions.push({
      rowKey: best.w.rowKey,
      name: best.w.name || 'Worker',
      company: best.w.companyName || '',
      action: `Move to ${best.comp.name}`,
      metric: { mode, ...best.res }
    });
  }

  // 2. Pairwise swaps between full companies
  while (true) {
    let bestSwap = null;
    for (let i = 0; i < activeWorkers.length; i++) {
      const w1 = activeWorkers[i];
      if (movedKeys.has(w1.rowKey)) continue;
      const c1 = companies.get(w1.companyId);
      if (!c1) continue;
      for (let j = i + 1; j < activeWorkers.length; j++) {
        const w2 = activeWorkers[j];
        if (movedKeys.has(w2.rowKey) || w2.companyId === w1.companyId) continue;
        const c2 = companies.get(w2.companyId);
        if (!c2) continue;
        const r1 = evaluateMove(w1, c2);
        const r2 = evaluateMove(w2, c1);
        if (!r1 || !r2) continue;
        const net = r1.delta + r2.delta;
        if (net < threshold) continue;
        if (!bestSwap || net > bestSwap.net) {
          bestSwap = { w1, w2, c1, c2, r1, r2, net };
        }
      }
    }
    if (!bestSwap) break;
    movedKeys.add(bestSwap.w1.rowKey);
    movedKeys.add(bestSwap.w2.rowKey);
    totalGain += bestSwap.net;
    actions.push(
      {
        rowKey: bestSwap.w1.rowKey,
        name: bestSwap.w1.name || 'Worker',
        company: bestSwap.w1.companyName || '',
        action: `Swap to ${bestSwap.c2.name}`,
        metric: { mode, ...bestSwap.r1 }
      },
      {
        rowKey: bestSwap.w2.rowKey,
        name: bestSwap.w2.name || 'Worker',
        company: bestSwap.w2.companyName || '',
        action: `Swap to ${bestSwap.c1.name}`,
        metric: { mode, ...bestSwap.r2 }
      }
    );
  }

  return {
    changed: actions.length > 0 && totalGain >= threshold,
    totalGain,
    actions,
    mode
  };
}
