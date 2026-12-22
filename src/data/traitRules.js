// Labs trait rules: turn raw worker data into a plain status, a next step,
// and an estimate of the extra output that step can give.
import { getTraitInfo } from './employeeTraits.js';
import { RECIPES } from './gameData.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const ITEM_NAMES = RECIPES.reduce((acc, r) => {
  acc[r.id] = r.name;
  return acc;
}, {});

function round1(value) {
  return Math.round((Number(value) || 0) * 10) / 10;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function sameCountry(a, b) {
  return Boolean(a && b && a !== 'HQ' && b !== 'HQ' && String(a).toUpperCase() === String(b).toUpperCase());
}

function isAbroad(ctx) {
  const workerCountry = ctx.worker.countryCode || ctx.worker.nationalityCode;
  const companyCountry = ctx.company?.countryCode;
  if (!workerCountry || !companyCountry || companyCountry === 'HQ') return null;
  return !sameCountry(workerCountry, companyCountry);
}

function pctOf(ctx, code) {
  const fromBreakdown = ctx.prodContribs
    .filter((c) => c.code === code && c.percent)
    .reduce((sum, c) => sum + (Number(c.delta) || 0), 0);
  if (fromBreakdown !== 0) return fromBreakdown;
  return ctx.bonusContribs
    .filter((c) => c.source === code)
    .reduce((sum, c) => sum + (Number(c.percent) || 0), 0);
}

function flatOf(ctx, code) {
  return ctx.prodContribs
    .filter((c) => c.code === code && !c.percent)
    .reduce((sum, c) => sum + (Number(c.delta) || 0), 0);
}

function happyOf(ctx, code) {
  return ctx.happyContribs
    .filter((c) => c.reason === 'trait' && c.code === code)
    .reduce((sum, c) => sum + (Number(c.delta) || 0), 0);
}

function hasTraitContrib(ctx, code) {
  return pctOf(ctx, code) !== 0 || flatOf(ctx, code) !== 0 || happyOf(ctx, code) !== 0;
}

function relationTarget(ctx, arg) {
  if (!arg) return null;
  const key = String(arg);
  if (key.length < 12) return null;
  return ctx.allRows.find((w) => w.rowKey !== ctx.worker.rowKey && (w.id === key || w._id === key)) || null;
}

export function buildContext(worker, company, allRows = [], now = Date.now()) {
  const mates = allRows.filter(
    (w) => w.rowKey !== worker.rowKey && w.companyId === worker.companyId && !w.disabled
  );
  const raw = worker._raw || {};
  const prodContribs = worker.breakdown?.production?.contributions || [];
  const happyContribs = worker.happinessBreakdown?.contributions || [];
  const bonusContribs = worker.productionBonusData?.contributions
    || (Array.isArray(worker.productionBonus?.contributions) ? worker.productionBonus.contributions : []);

  let totalBonus = 0;
  if (typeof worker.productionBonus === 'number' && worker.productionBonus !== 0) {
    totalBonus = worker.productionBonus;
  } else if (typeof worker.productionBonus?.total === 'number') {
    totalBonus = worker.productionBonus.total;
  } else if (typeof worker.productionBonusData?.total === 'number') {
    totalBonus = worker.productionBonusData.total;
  } else if (bonusContribs.length > 0) {
    totalBonus = bonusContribs.reduce((sum, c) => sum + (Number(c.percent) || 0), 0);
  }

  const dailyPp = typeof worker.dailyPp === 'number' ? worker.dailyPp : (worker.dailyOutputPp || 0);
  const basePp = totalBonus > -90 ? dailyPp / (1 + totalBonus / 100) : dailyPp;
  const ratePerPp = worker.ratePerPp || worker.valuePerPp || company?.ratePerPp || 0;

  const toolObj = worker.toolItem || worker.tool || null;
  const toolState = typeof toolObj?.state === 'number' ? toolObj.state : null;
  const toolUsable = Boolean(toolObj)
    && !worker.toolBroken
    && (worker.toolStatus?.isUsable ?? (toolState === null || toolState > 0));
  const toolBonus = typeof worker.toolBonus === 'number'
    ? worker.toolBonus
    : (worker.toolStatus?.bonusPercent || 0);

  const itemCode = worker.itemCode || worker.companyItemCode || company?.itemCode || null;
  const recipe = company?.recipe || RECIPES.find((r) => r.id === itemCode) || null;
  const isRawCompany = typeof company?.isRawProducer === 'boolean'
    ? company.isRawProducer
    : (recipe ? (recipe.type === 'raw' || (recipe.inputs || []).length === 0) : null);

  const lastMovedAt = raw.lastMovedAt || worker.lastMovedAt || null;
  const createdAt = raw.createdAt || worker.createdAt || null;
  const tenureStart = lastMovedAt || createdAt;
  const tenureMs = tenureStart ? Date.parse(tenureStart) : NaN;
  const tenureDays = Number.isFinite(tenureMs) ? Math.max(0, (now - tenureMs) / DAY_MS) : null;
  const movedMs = lastMovedAt ? Date.parse(lastMovedAt) : NaN;
  const movedDaysAgo = Number.isFinite(movedMs) ? Math.max(0, (now - movedMs) / DAY_MS) : null;

  return {
    worker,
    company: company || {},
    allRows,
    now,
    raw,
    mates,
    prodContribs,
    happyContribs,
    bonusContribs,
    totalBonus,
    dailyPp,
    basePp,
    ratePerPp,
    toolObj,
    toolState,
    toolUsable,
    toolBonus,
    itemCode,
    recipe,
    isRawCompany,
    tenureDays,
    movedDaysAgo,
    taxPct: typeof company?.incomeTaxPct === 'number' ? company.incomeTaxPct : null
  };
}

function genderCountRule(ctx, code, count, word) {
  const cur = clamp(Math.max(pctOf(ctx, code), Math.min(30, count * 15)), 0, 30);
  if (cur >= 30) {
    return { state: 'active', now: '+30% output (max)', best: `Up to +30% output (+15% per ${word} coworker)` };
  }
  if (cur > 0) {
    return {
      state: 'partial',
      now: `+${cur}% output from ${word} coworker${count === 1 ? '' : 's'}`,
      best: `Up to +30% output (+15% per ${word} coworker)`,
      step: `Add 1 more ${word} coworker for +15%`,
      gapPct: 30 - cur
    };
  }
  return {
    state: 'idle',
    now: `No effect: no ${word} coworkers`,
    best: `Up to +30% output (+15% per ${word} coworker)`,
    step: `Add a ${word} coworker`,
    gapPct: 15
  };
}

function genderPenaltyRule(ctx, code, count, word) {
  const p = pctOf(ctx, code);
  const penalty = p < 0 ? -p : Math.min(30, count * 15);
  if (penalty > 0) {
    return {
      state: 'bad',
      now: `−${penalty}% output from ${word} coworker${count === 1 ? '' : 's'}`,
      best: `No penalty without ${word} coworkers`,
      step: count > 0 ? `Move ${word} coworkers to another company` : `Keep this worker away from ${word} coworkers`,
      gapPct: penalty
    };
  }
  return { state: 'idle', now: `No effect: no ${word} coworkers`, best: `No penalty without ${word} coworkers` };
}

function defaultRule(ctx, info) {
  return {
    state: hasTraitContrib(ctx, info.code) ? 'active' : 'info',
    now: info.description,
    best: null
  };
}

const RULES = {
  // ==================== TOOLS ====================
  handy: (c) => {
    if (c.toolUsable) {
      return { state: 'active', now: '+40% output while holding a tool', best: '+40% output with a working tool' };
    }
    return {
      state: 'idle',
      now: c.toolObj ? 'No effect: the tool is broken' : 'No effect: no tool equipped',
      best: '+40% output with a working tool',
      step: c.toolObj ? 'Repair or replace this worker’s tool' : 'Give this worker a working tool',
      gapPct: 40
    };
  },
  improviser: (c) => {
    if (!c.toolUsable) {
      return { state: 'active', now: '+25% output while holding no tool', best: '+25% output with no tool' };
    }
    const tb = round1(c.toolBonus);
    if (tb >= 25) {
      return {
        state: 'idle',
        now: `No effect: a tool is equipped (+${tb}%)`,
        best: 'Works only with no tool; keep the tool, it gives more'
      };
    }
    return {
      state: 'idle',
      now: `No effect: a tool is equipped (+${tb}%)`,
      best: '+25% output with no tool',
      step: `Remove the tool for +25% instead of +${tb}%`,
      gapPct: Math.max(0, 25 - tb)
    };
  },

  // ==================== COWORKERS ====================
  comic: (c) => {
    if (c.mates.length === 0) {
      return {
        state: 'idle',
        now: 'No effect while working alone',
        best: 'Gives +10 Happiness to each coworker',
        step: 'Add a coworker to this company'
      };
    }
    return {
      state: 'active',
      now: 'Gives +10 Happiness to each coworker (−1 to them)',
      best: 'Gives +10 Happiness to each coworker'
    };
  },
  mentor: (c) => {
    const weaker = c.mates.some((m) => (m.dailyPp || 0) < (c.worker.dailyPp || 0));
    if (weaker) {
      return {
        state: 'active',
        now: 'Gives +2 production to weaker coworkers (−1 to them)',
        best: 'Gives +2 production to each weaker coworker'
      };
    }
    return {
      state: 'idle',
      now: 'No effect: no weaker coworker in the company',
      best: 'Gives +2 production to weaker coworkers',
      step: 'Add a coworker with lower output'
    };
  },
  foreman: (c) => {
    if (c.mates.length === 0) {
      return {
        state: 'idle',
        now: 'No effect while working alone',
        best: 'Gives +9 Happiness to every coworker',
        step: 'Add a coworker to this company'
      };
    }
    return { state: 'active', now: 'Gives +9 Happiness to every coworker', best: 'Gives +9 Happiness to every coworker' };
  },
  nationalist: (c) => {
    const total = c.mates.length;
    const same = c.mates.filter((m) => sameCountry(m.countryCode, c.worker.countryCode)).length;
    if (total > 0 && same >= Math.ceil(total / 2)) {
      return {
        state: 'active',
        now: '+10 Happiness (most coworkers share their country)',
        best: '+10 Happiness when half or more coworkers are from their country'
      };
    }
    const country = c.worker.countryName || 'their country';
    return {
      state: 'idle',
      now: 'No effect: fewer than half of the coworkers are from their country',
      best: '+10 Happiness when half or more coworkers are from their country',
      step: total === 0
        ? `Team them with coworkers from ${country}`
        : `Add coworkers from ${country}, or move them to a team with more ${country} workers`,
      stepNote: '+10 Happiness'
    };
  },
  cosmopolitan: (c) => {
    const foreign = c.mates.filter(
      (m) => m.countryCode && c.worker.countryCode && !sameCountry(m.countryCode, c.worker.countryCode)
    ).length;
    const cur = clamp(Math.max(flatOf(c, 'cosmopolitan'), Math.min(4, foreign * 2)), 0, 4);
    if (cur >= 4) {
      return { state: 'active', now: '+4 production (max) from foreign coworkers', best: 'Up to +4 production' };
    }
    if (cur > 0) {
      const add = (4 - cur) / 2;
      return {
        state: 'partial',
        now: `+${cur} production from ${foreign} foreign coworker${foreign === 1 ? '' : 's'}`,
        best: 'Up to +4 production (+2 per foreign coworker)',
        step: `Add ${add} more foreign coworker${add === 1 ? '' : 's'} for +${4 - cur} production`,
        gapFlat: 4 - cur
      };
    }
    return {
      state: 'idle',
      now: 'No effect: no foreign coworkers',
      best: 'Up to +4 production (+2 per foreign coworker)',
      step: 'Add a coworker from another country',
      gapFlat: 2
    };
  },
  loner: (c) => {
    if (c.mates.length === 0) {
      return {
        state: 'active',
        now: '+100% output and +5 Happiness (working alone)',
        best: '+100% output and +5 Happiness while working alone'
      };
    }
    return {
      state: 'idle',
      now: 'No effect: coworkers are in this company',
      best: '+100% output and +5 Happiness while working alone',
      step: 'Move them to a company where they work alone',
      gapPct: 100,
      big: true
    };
  },
  sociable: (c) => {
    if (c.mates.length === 0) {
      return {
        state: 'bad',
        now: '−10 Happiness while working alone',
        best: '+25% per coworker, up to +50%',
        step: 'Add a coworker → +25% output',
        gapPct: 25
      };
    }
    const cur = clamp(Math.max(pctOf(c, 'sociable'), Math.min(50, c.mates.length * 25)), 0, 50);
    if (cur >= 50) {
      return { state: 'active', now: '+50% output (max)', best: 'Up to +50% output (+25% per coworker)' };
    }
    const add = Math.ceil((50 - cur) / 25);
    return {
      state: 'partial',
      now: `+${cur}% output from coworkers`,
      best: 'Up to +50% output (+25% per coworker)',
      step: `Add ${add} more coworker${add === 1 ? '' : 's'} for +${50 - cur}%`,
      gapPct: 50 - cur
    };
  },
  rival: (c) => {
    const flat = flatOf(c, 'rival');
    const outProduced = c.mates.some((m) => (m.dailyPp || 0) > (c.worker.dailyPp || 0));
    const isBad = flat < 0 || (flat === 0 && !outProduced);
    if (!isBad) {
      return {
        state: 'active',
        now: '+3 production (a coworker out-produces them)',
        best: '+3 production while a coworker out-produces them'
      };
    }
    return {
      state: 'bad',
      now: '−1 production: nobody out-produces them',
      best: '+3 production while a coworker out-produces them',
      step: 'Team them with a worker who has higher output',
      gapFlat: 4
    };
  },
  primaDonna: (c) => {
    if (c.mates.length === 0) {
      return {
        state: 'idle',
        now: 'No effect while working alone',
        best: '+20% output when paid more than every coworker',
        step: 'Put them with coworkers and pay them the most'
      };
    }
    const p = pctOf(c, 'primaDonna');
    if (p > 0) {
      return { state: 'active', now: '+20% output (top pay in the company)', best: '+20% output when paid more than every coworker' };
    }
    return {
      state: 'bad',
      now: '−10% output: not the top-paid worker',
      best: '+20% output when paid more than every coworker',
      step: 'Make their pay higher than every coworker',
      gapPct: 30
    };
  },
  oldFriends: (c, arg) => {
    const target = relationTarget(c, arg);
    const together = target && target.companyId === c.worker.companyId && !target.disabled;
    if (together) {
      return {
        state: 'active',
        now: `+15% output with their friend ${target.name}`,
        best: '+15% output with their friend in the same company'
      };
    }
    const step = target
      ? `Move ${target.name} (${target.companyName || 'another company'}) into this company, or move this worker to them`
      : 'Work beside their friend: move both into the same company';
    return {
      state: 'idle',
      now: 'No effect: their friend is not in this company',
      best: '+15% output with their friend in the same company',
      step,
      gapPct: 15,
      big: Boolean(target)
    };
  },
  sweethearts: (c, arg) => {
    const target = relationTarget(c, arg);
    const together = target && target.companyId === c.worker.companyId && !target.disabled;
    if (together) {
      return {
        state: 'active',
        now: `+20% output with their sweetheart ${target.name}`,
        best: '+20% output with their sweetheart in the same company'
      };
    }
    const step = target
      ? `Move ${target.name} (${target.companyName || 'another company'}) into this company, or move this worker to them`
      : 'Work beside their sweetheart: move both into the same company';
    return {
      state: 'idle',
      now: 'No effect: their sweetheart is not in this company',
      best: '+20% output with their sweetheart in the same company',
      step,
      gapPct: 20,
      big: Boolean(target)
    };
  },
  nemesis: (c, arg) => {
    const target = relationTarget(c, arg);
    const together = target && target.companyId === c.worker.companyId && !target.disabled;
    if (together) {
      return {
        state: 'bad',
        now: `−15% output beside their nemesis ${target.name}`,
        best: 'No penalty when kept apart',
        step: `Separate them: move this worker or ${target.name} to another company`,
        gapPct: 15,
        priority: 12
      };
    }
    return { state: 'idle', now: 'No effect: not working with their nemesis', best: 'No penalty when kept apart' };
  },
  girlPower: (c) => {
    const count = c.mates.filter((m) => String(m.gender).toLowerCase() === 'female').length;
    return genderCountRule(c, 'girlPower', count, 'female');
  },
  bandOfBrothers: (c) => {
    const count = c.mates.filter((m) => String(m.gender).toLowerCase() === 'male').length;
    return genderCountRule(c, 'bandOfBrothers', count, 'male');
  },
  xenophobe: (c) => {
    const foreign = c.mates.filter(
      (m) => m.countryCode && c.worker.countryCode && !sameCountry(m.countryCode, c.worker.countryCode)
    ).length;
    const flat = flatOf(c, 'xenophobe');
    if (foreign > 0 || flat < 0) {
      const penalty = flat < 0 ? -flat : 2;
      return {
        state: 'bad',
        now: `−${penalty} production and −5 Happiness (foreign coworker present)`,
        best: 'No penalty with same-country coworkers',
        step: 'Keep only coworkers from their country in this company',
        gapFlat: penalty
      };
    }
    return { state: 'idle', now: 'No effect: no foreign coworkers', best: 'No penalty with same-country coworkers' };
  },
  bully: (c) => {
    if (c.mates.length === 0) {
      return { state: 'idle', now: 'No effect while working alone', best: 'No effect while working alone' };
    }
    return {
      state: 'mixed',
      now: '+2 production to them, −10 Happiness to every coworker',
      best: '−10 Happiness to every coworker'
    };
  },
  envious: (c) => {
    const better = c.mates.filter((m) => (m.dailyWage || 0) > (c.worker.dailyWage || 0)).length;
    const flat = flatOf(c, 'envious');
    const penalty = flat < 0 ? -flat : Math.min(10, better * 5);
    if (penalty > 0) {
      return {
        state: 'bad',
        now: `−${penalty} production (${better} better-paid coworker${better === 1 ? '' : 's'})`,
        best: 'No penalty when nobody earns more',
        step: 'Raise their pay to at least the top coworker pay',
        gapFlat: penalty
      };
    }
    return { state: 'idle', now: 'No effect: no better-paid coworker', best: 'No penalty when nobody earns more' };
  },
  misandrist: (c) => {
    const count = c.mates.filter((m) => String(m.gender).toLowerCase() === 'male').length;
    return genderPenaltyRule(c, 'misandrist', count, 'male');
  },
  misogynist: (c) => {
    const count = c.mates.filter((m) => String(m.gender).toLowerCase() === 'female').length;
    return genderPenaltyRule(c, 'misogynist', count, 'female');
  },

  // ==================== WORK ====================
  quickStudy: () => ({ state: 'info', now: 'Doubles specialization speed', best: 'Doubles specialization speed' }),
  stockpiler: (c) => {
    if (c.company?.isStorageFull) {
      return { state: 'active', now: 'No Happiness loss while storage is full', best: 'No Happiness loss while storage is full' };
    }
    return { state: 'info', now: 'Prevents Happiness loss when company storage is full', best: 'No Happiness loss while storage is full' };
  },
  talksToMachines: (c) => {
    if (c.mates.length === 0) {
      return {
        state: 'active',
        now: 'Doubles the company engine output (working alone)',
        best: 'Doubles the company engine output while working alone'
      };
    }
    return {
      state: 'idle',
      now: 'No effect: coworkers are in this company',
      best: 'Doubles the company engine output while working alone',
      step: 'Works only when this worker is alone in the company',
      passive: true
    };
  },
  specialist: (c, arg) => {
    const target = typeof arg === 'string' && arg ? arg : null;
    const currentName = ITEM_NAMES[c.itemCode] || c.itemCode || 'this good';
    if (target && target === c.itemCode) {
      return {
        state: 'active',
        now: `+3 production and +5 Happiness (specialized in ${ITEM_NAMES[target] || target})`,
        best: 'Up to +3 production and +5 Happiness in their good'
      };
    }
    if (!target) {
      return {
        state: 'idle',
        now: 'No effect: no specialization chosen',
        best: 'Up to +3 production and +5 Happiness in their good',
        step: 'Pick a specialization for them',
        gapFlat: 3,
        stepNote: '+5 Happiness too'
      };
    }
    const name = ITEM_NAMES[target] || target;
    return {
      state: 'idle',
      now: `No effect: this company makes ${currentName}, not ${name}`,
      best: 'Up to +3 production and +5 Happiness in their good',
      step: `Move them to a ${name} company`,
      gapFlat: 3,
      stepNote: '+5 Happiness too',
      big: true
    };
  },
  craftsman: (c) => {
    if (c.isRawCompany === true) {
      return {
        state: 'bad',
        now: '−1 production on raw goods',
        best: '+3 production on manufactured goods',
        step: 'Move them to a company that makes a manufactured good',
        gapFlat: 4,
        big: true
      };
    }
    if (c.isRawCompany === false) {
      return { state: 'active', now: '+3 production on manufactured goods', best: '+3 production on manufactured goods' };
    }
    return { state: 'info', now: 'Gives +3 production on manufactured goods, −1 on raw goods' };
  },
  laborer: (c) => {
    if (c.isRawCompany === false) {
      return {
        state: 'bad',
        now: '−1 production on manufactured goods',
        best: '+3 production on raw goods',
        step: 'Move them to a raw resource company',
        gapFlat: 4,
        big: true
      };
    }
    if (c.isRawCompany === true) {
      return { state: 'active', now: '+3 production on raw goods', best: '+3 production on raw goods' };
    }
    return { state: 'info', now: 'Gives +3 production on raw goods, −1 on anything manufactured' };
  },
  claustrophobe: (c) => {
    const lvl = c.company?.storageLevel;
    if (typeof lvl === 'number' && lvl < 3) {
      return {
        state: 'bad',
        now: `−20% output until company storage reaches level 3 (now level ${lvl})`,
        best: 'No penalty at storage level 3 or higher',
        step: 'Upgrade this company’s storage to level 3',
        gapPct: 20
      };
    }
    if (typeof lvl === 'number') {
      return { state: 'idle', now: `No effect: storage is level ${lvl}`, best: 'No penalty at storage level 3 or higher' };
    }
    return { state: 'info', now: 'Gives −20% output while company storage is below level 3' };
  },

  // ==================== AGE AND TENURE ====================
  veteran: (c) => {
    if (c.tenureDays === null) {
      return {
        state: 'idle',
        now: 'Needs 30 days at the same company',
        best: '+20% output after 30 days at the same company',
        step: 'Keep them at this company for 30 days',
        gapPct: 20
      };
    }
    if (c.tenureDays >= 30) {
      return {
        state: 'active',
        now: `+20% output (${Math.floor(c.tenureDays)} days at this company)`,
        best: '+20% output after 30 days at the same company'
      };
    }
    const left = Math.max(1, Math.ceil(30 - c.tenureDays));
    return {
      state: 'idle',
      now: `Needs 30 days at this company (${Math.floor(c.tenureDays)} days now)`,
      best: '+20% output after 30 days at the same company',
      step: `Keep them here ${left} more day${left === 1 ? '' : 's'} → +20% output`,
      gapPct: 20
    };
  },
  diamondInTheRough: (c, arg) => {
    const stat = typeof arg === 'string' && ['production', 'luck', 'responsibility'].includes(arg) ? arg : 'production';
    const flat = flatOf(c, 'diamondInTheRough');
    const fromTenure = c.tenureDays !== null ? Math.min(4, Math.floor(c.tenureDays / 10)) : 0;
    const cur = clamp(flat > 0 ? flat : fromTenure, 0, 4);
    if (cur >= 4) {
      return { state: 'active', now: `+4 ${stat} (max)`, best: `Up to +4 ${stat} (+1 every 10 days)` };
    }
    const nextIn = c.tenureDays !== null ? Math.max(1, Math.ceil(10 - (c.tenureDays % 10))) : null;
    return {
      state: cur > 0 ? 'partial' : 'idle',
      now: cur > 0 ? `+${cur} ${stat} so far` : 'No bonus yet',
      best: `Up to +4 ${stat} (+1 every 10 days at the same company)`,
      step: nextIn
        ? `Keep them here ${nextIn} more day${nextIn === 1 ? '' : 's'} for +1 ${stat}`
        : 'Keep them at the same company for 10 days per point',
      gapFlat: stat === 'production' ? 1 : 0,
      stepNote: stat === 'production' ? null : `+1 ${stat}`
    };
  },
  lateBloomer: (c) => {
    const age = c.worker.age;
    const recomputed = typeof age === 'number' && age >= 40 ? Math.min(6, Math.floor((age - 40) / 10) * 2) : 0;
    const flat = flatOf(c, 'lateBloomer');
    const cur = flat > 0 ? flat : recomputed;
    if (cur > 0) {
      return { state: 'active', now: `+${cur} production (age ${age})`, best: 'Up to +6 production (+2 per 10 years past 40)' };
    }
    return { state: 'idle', now: 'No effect before age 40', best: 'Up to +6 production (+2 per 10 years past 40)' };
  },
  earlyBloomer: (c) => {
    const age = c.worker.age;
    const recomputed = typeof age === 'number'
      ? (age < 40 ? 6 : age < 50 ? 4 : age < 60 ? 2 : 0)
      : 0;
    const flat = flatOf(c, 'earlyBloomer');
    const cur = flat !== 0 ? flat : recomputed;
    if (cur > 0) {
      return {
        state: age >= 40 ? 'mixed' : 'active',
        now: `+${cur} production (age ${age})`,
        best: '+6 production until age 40'
      };
    }
    return { state: 'idle', now: `No effect from age 60${typeof age === 'number' ? ` (age ${age})` : ''}`, best: '+6 production until age 40' };
  },
  creatureOfHabit: (c) => {
    if (c.movedDaysAgo !== null && c.movedDaysAgo < 3) {
      const left = Math.max(1, Math.ceil(3 - c.movedDaysAgo));
      return {
        state: 'bad',
        now: `−30% output after a company move (${left} day${left === 1 ? '' : 's'} left)`,
        best: 'No penalty 3 days after a move',
        step: `Wait ${left} day${left === 1 ? '' : 's'} — the penalty ends on its own`,
        gapPct: 30,
        wait: true
      };
    }
    return { state: 'idle', now: 'No effect: only 3 days after a company move', best: 'No penalty 3 days after a move' };
  },
  burnout: (c) => {
    const flat = flatOf(c, 'burnout');
    const fromTenure = c.tenureDays !== null ? -Math.min(3, Math.floor(c.tenureDays / 20)) : 0;
    const cur = clamp(flat < 0 ? flat : fromTenure, -3, 0);
    if (cur < 0) {
      return {
        state: 'bad',
        now: `${cur} to all stats${c.tenureDays !== null ? ` (${Math.floor(c.tenureDays)} days at this company)` : ''}`,
        best: 'No penalty after a company move',
        step: 'Move them to another company to reset the timer',
        gapFlat: -cur
      };
    }
    // Warn 5 days before the next Burnout step (day 20, 40 or 60), so the
    // player can move the worker before the penalty starts.
    const tenure = c.tenureDays;
    if (typeof tenure === 'number') {
      const nextDay = (Math.floor(tenure / 20) + 1) * 20;
      const left = nextDay - tenure;
      if (nextDay <= 60 && left <= 5) {
        const days = Math.max(1, Math.ceil(left));
        return {
          state: 'bad',
          now: `Warning: −1 to all stats in ${days} day${days === 1 ? '' : 's'} (day ${nextDay} at this company)`,
          best: 'No penalty after a company move',
          step: `Move them before day ${nextDay} to avoid −1 to all stats`
        };
      }
    }
    return { state: 'idle', now: 'No effect yet: starts after 20 days', best: 'No penalty after a company move' };
  },
  wornOut: (c) => {
    const age = c.worker.age;
    const recomputed = typeof age === 'number' && age >= 50
      ? -Math.min(6, Math.floor((age - 50) / 10) * 2)
      : 0;
    const flat = flatOf(c, 'wornOut');
    const cur = flat < 0 ? flat : recomputed;
    if (cur < 0) {
      return { state: 'bad', now: `−${-cur} production (age ${age})`, best: 'No penalty before age 50' };
    }
    return { state: 'idle', now: 'No effect before age 50', best: 'No penalty before age 50' };
  },

  // ==================== GEOGRAPHY ====================
  patriot: (c) => {
    if (flatOf(c, 'patriot') > 0 || happyOf(c, 'patriot') > 0) {
      return {
        state: 'active',
        now: '+2 production and +10 Happiness (homeland core region)',
        best: '+2 production and +10 Happiness in a homeland core region'
      };
    }
    const abroad = isAbroad(c);
    if (abroad === true) {
      return {
        state: 'idle',
        now: 'No effect: working outside their home country',
        best: '+2 production and +10 Happiness in a homeland core region',
        step: 'Move them to a company in their home country’s core region',
        gapFlat: 2,
        stepNote: '+10 Happiness too',
        big: true
      };
    }
    return {
      state: 'idle',
      now: 'No effect: this region is not a homeland core region',
      best: '+2 production and +10 Happiness in a homeland core region',
      step: 'Move the company to a core region of their home country',
      gapFlat: 2,
      stepNote: '+10 Happiness too',
      big: true
    };
  },
  expat: (c) => {
    const abroad = isAbroad(c);
    if (abroad === true) {
      return { state: 'active', now: '+2 production (working abroad)', best: '+2 production when working abroad' };
    }
    if (abroad === false) {
      return {
        state: 'idle',
        now: 'No effect: working in their home country',
        best: '+2 production when working abroad',
        step: 'Move them to a company outside their home country',
        gapFlat: 2,
        big: true
      };
    }
    return { state: 'info', now: 'Gives +2 production when working abroad', best: '+2 production when working abroad' };
  },
  homesick: (c) => {
    const abroad = isAbroad(c);
    if (abroad === true) {
      return {
        state: 'bad',
        now: '−2 production and −10 Happiness (working abroad)',
        best: 'No penalty in their home country',
        step: 'Move them to a company in their home country',
        gapFlat: 2,
        stepNote: '+10 Happiness too',
        priority: 6
      };
    }
    return { state: 'idle', now: 'No effect: working in their home country', best: 'No penalty in their home country' };
  },

  // ==================== POLITICS ====================
  statist: (c) => {
    const tax = c.taxPct;
    if (happyOf(c, 'statist') > 0 || (typeof tax === 'number' && tax >= 20)) {
      return { state: 'active', now: '+6 Happiness (employee tax is 20%+)', best: '+6 Happiness when employee tax is 20% or more' };
    }
    return {
      state: 'idle',
      now: typeof tax === 'number' ? `No effect: employee tax is ${round1(tax)}%` : 'No effect: employee tax is under 20%',
      best: '+6 Happiness when employee tax is 20% or more',
      step: 'Raise the employee tax in their country to 20% or more',
      stepNote: '+6 Happiness'
    };
  },
  taxShy: (c) => {
    const tax = c.taxPct;
    const p = pctOf(c, 'taxShy');
    const cur = p < 0 ? p : (typeof tax === 'number' ? -Math.min(30, tax) : 0);
    if (cur < 0) {
      return {
        state: 'bad',
        now: `−${round1(-cur)}% output (employee tax ${typeof tax === 'number' ? `${round1(tax)}%` : 'applies'})`,
        best: 'No penalty at 0% employee tax',
        step: 'Lower the employee tax in their country',
        gapPct: -cur
      };
    }
    return { state: 'idle', now: 'No effect: no employee tax', best: 'No penalty at 0% employee tax' };
  },

  // ==================== WAGES ====================
  modest: () => ({ state: 'info', now: 'Expects 15% less pay than the market rate', best: 'Expects 15% less pay than the market rate' }),
  greedy: () => ({ state: 'info', now: 'Expects 20% more pay than the market rate', best: 'Expects 20% more pay than the market rate' }),
  climber: () => ({ state: 'info', now: 'Pay multiplier rises by 0.02 every week hired', best: 'Pay multiplier rises by 0.02 every week hired' }),

  // ==================== STAYING OR LEAVING ====================
  loyal: () => ({ state: 'info', now: 'Halves Happiness losses', best: 'Halves Happiness losses' }),
  anchor: (c) => {
    const h = c.worker.happiness;
    if (typeof h === 'number' && h < 30) {
      return {
        state: 'bad',
        now: `−50% output below 30 Happiness (now ${round1(h)})`,
        best: 'Never quits; full output at 30+ Happiness',
        step: 'Raise their Happiness above 30',
        gapPct: 50,
        stepNote: '−50% output',
        priority: 16
      };
    }
    return { state: 'active', now: 'Never quits (full output at 30+ Happiness)', best: 'Never quits' };
  },
  flightRisk: (c) => {
    const h = c.worker.happiness;
    if (typeof h === 'number' && h < 50) {
      return {
        state: 'bad',
        now: `May quit: Happiness ${round1(h)} is below 50`,
        best: 'Stays above 50 Happiness',
        step: 'Raise their Happiness above 50 now',
        stepNote: 'Quit risk',
        priority: 20
      };
    }
    return {
      state: 'mixed',
      now: `Quits below 50 Happiness (now ${typeof h === 'number' ? round1(h) : '—'})`,
      best: 'Stays above 50 Happiness'
    };
  },

  // ==================== LOOT ====================
  salvager: () => ({ state: 'info', now: 'Still finds toolboxes when company storage is full', best: 'Still finds toolboxes when company storage is full' }),
  luckyCharm: (c) => {
    const charm = c.raw?.charmLuck ?? c.worker.charmLuck;
    if (typeof charm === 'number' && charm > 0) {
      return { state: 'active', now: `+${charm} from a coworker’s Lucky Charm`, best: 'Gets +3 from Lucky Charm' };
    }
    if (c.mates.length === 0) {
      return {
        state: 'idle',
        now: 'No coworkers to give +3 to',
        best: 'Gives +3 to every coworker',
        step: 'Add a coworker to share +3'
      };
    }
    return { state: 'active', now: 'Gives +3 to every coworker', best: 'Gives +3 to every coworker' };
  },
  scavenger: () => ({ state: 'mixed', now: 'Doubles toolbox chance, −25% output', best: 'Doubles toolbox chance, −25% output' }),
  gambler: (c) => {
    const p = pctOf(c, 'gambler');
    const pctText = p < 0 ? `−${round1(-p)}%` : '−15%';
    return {
      state: 'mixed',
      now: `+3 production, ${pctText} output; critical events happen twice as often`,
      best: 'Trade-off that stays while the trait is held'
    };
  },
  jinx: (c) => {
    if (c.mates.length === 0) {
      return { state: 'idle', now: 'No effect while working alone', best: 'No penalty without coworkers' };
    }
    return {
      state: 'bad',
      now: '−2 to every coworker',
      best: 'No penalty without coworkers',
      step: 'Move them to a company with no coworkers',
      stepNote: '−2 to coworkers',
      priority: 5
    };
  },

  // ==================== SUPPORT ====================
  recruiter: () => ({
    state: 'info',
    now: 'Scouts 1 extra recruit per day for the company, as if it had +5 Management',
    best: 'Scouts 1 extra recruit per day (only on days worked; refills at 00:00 UTC)'
  }),
  trainer: (c) => {
    if (c.mates.length === 0) {
      return {
        state: 'idle',
        now: 'No coworkers to train',
        best: 'Gives coworkers 2 extra training sessions per day, shared between them',
        step: 'Add a coworker to share 2 training sessions'
      };
    }
    return {
      state: 'active',
      now: 'Coworkers get 2 extra training sessions per day, shared between them',
      best: 'Gives coworkers 2 extra training sessions per day, shared between them'
    };
  }
};

export function evaluateWorker(worker, company, allRows = [], now = Date.now()) {
  const ctx = buildContext(worker, company, allRows, now);
  const seen = new Set();
  const items = [];

  for (const trait of (Array.isArray(worker.traits) ? worker.traits : [])) {
    if (!trait) continue;
    const info = getTraitInfo(trait);
    if (!info || info.code === 'unknown' || seen.has(info.code)) continue;
    seen.add(info.code);
    const arg = typeof trait === 'string' ? null : (trait.arg ?? null);

    let res;
    try {
      res = RULES[info.code] ? RULES[info.code](ctx, arg) : defaultRule(ctx, info);
    } catch {
      res = defaultRule(ctx, info);
    }

    const state = res.state || 'info';
    const gapPct = Math.max(0, Number(res.gapPct) || 0);
    const gapFlat = Math.max(0, Number(res.gapFlat) || 0);
    const ppPct = gapPct > 0 && ctx.basePp > 0 ? (ctx.basePp * gapPct) / 100 : 0;
    const ppFlat = gapFlat > 0 ? gapFlat * 6 * (1 + ctx.totalBonus / 100) : 0;
    const pp = ppPct + ppFlat;
    const money = ctx.ratePerPp > 0 ? pp * ctx.ratePerPp : 0;

    items.push({
      code: info.code,
      name: info.name,
      icon: info.icon,
      categoryLabel: info.categoryLabel,
      description: info.description,
      isNegative: info.isNegative,
      arg,
      state,
      now: res.now || info.description,
      best: res.best || null,
      step: res.step || null,
      stepNote: res.stepNote || null,
      priority: res.priority || 0,
      big: Boolean(res.big),
      wait: Boolean(res.wait),
      passive: Boolean(res.passive),
      gapPct,
      gapFlat,
      impact: { pp, money }
    });
  }

  const codes = new Set(items.map((i) => i.code));
  let currentPct = 0;
  if (ctx.bonusContribs.length > 0) {
    currentPct = ctx.bonusContribs
      .filter((c) => codes.has(c.source))
      .reduce((sum, c) => sum + (Number(c.percent) || 0), 0);
  } else {
    currentPct = ctx.prodContribs
      .filter((c) => codes.has(c.code) && c.percent)
      .reduce((sum, c) => sum + (Number(c.delta) || 0), 0);
  }

  const working = items.filter((i) => i.state === 'active' || i.state === 'partial').length;
  const fix = items.filter((i) => i.state === 'bad').length;
  const idle = items.filter((i) => i.state === 'idle').length;

  const sortedSteps = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.step)
    .sort((a, b) => {
      if (a.item.big !== b.item.big) return a.item.big ? 1 : -1;
      if (a.item.wait !== b.item.wait) return a.item.wait ? 1 : -1;
      if (b.item.priority !== a.item.priority) return b.item.priority - a.item.priority;
      if (b.item.impact.pp !== a.item.impact.pp) return b.item.impact.pp - a.item.impact.pp;
      return a.index - b.index;
    })
    .map(({ item }) => item);

  const countable = sortedSteps.filter((i) => !i.big && !i.wait);
  const reachablePct = countable.reduce((sum, i) => sum + i.gapPct, 0);
  const reachablePp = countable.reduce((sum, i) => sum + i.impact.pp, 0);
  const reachableMoney = countable.reduce((sum, i) => sum + i.impact.money, 0);

  return {
    ctx,
    items,
    steps: sortedSteps,
    summary: {
      total: items.length,
      working,
      fix,
      idle,
      currentPct: round1(currentPct),
      reachablePct: round1(reachablePct),
      reachablePp,
      reachableMoney
    }
  };
}
