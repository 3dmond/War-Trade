// Lab answers: turn worker data into plain yes/no questions.
// Yes means there is a problem or a missed gain. No means all clear.
// Each answer lists the workers and the step to take. The player decides.
import { evaluateWorker } from './traitRules.js';
import { getTraitInfo } from './employeeTraits.js';

// Traits that cost output or happiness when a bad coworker is present.
const BAD_PAIR = new Set([
  'nemesis', 'xenophobe', 'misandrist', 'misogynist', 'envious', 'primaDonna'
]);
// Traits that hurt the coworkers around the worker.
const HARM = new Set(['bully', 'jinx']);
const GOOD_PAIR = new Set([
  'sociable', 'girlPower', 'bandOfBrothers', 'nationalist', 'cosmopolitan', 'oldFriends', 'sweethearts', 'rival'
]);
const QUIT = new Set(['anchor', 'flightRisk']);
const QUIT_LINE = 30;
const FLIGHT_LINE = 50;

function sum(list) {
  return list.reduce((total, n) => total + (Number(n) || 0), 0);
}

function makeDetail(w, fields) {
  return {
    rowKey: w.rowKey,
    name: w.name || 'Worker',
    company: w.companyName || '',
    action: fields.action || ''
  };
}

function itemDetail(w, item) {
  return makeDetail(w, { action: item.step });
}

// Steps that only ask the player to wait: time passing, or keeping a worker in place.
function isWaiting(item) {
  return Boolean(item.wait) || /^Keep them here/i.test(item.step || '');
}

function traitCodes(w) {
  const set = new Set();
  const list = Array.isArray(w.traits) ? w.traits : [];
  list.forEach((t) => {
    const info = getTraitInfo(t);
    if (info && info.code && info.code !== 'unknown') set.add(info.code);
  });
  return set;
}

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

export function buildLabsAnswers(rows = [], companyById = new Map()) {
  const evaluations = new Map();
  rows.forEach((w) => {
    const company = companyById.get(w.companyId) || w.company || {};
    evaluations.set(w.rowKey, evaluateWorker(w, company, rows));
  });

  const entries = rows.map((w) => {
    const ev = evaluations.get(w.rowKey);
    return { w, ev, items: ev?.items || [] };
  });
  const active = entries.filter(({ w }) => !w.disabled);

  const answers = [];

  // ---------- 1. Might any worker quit? ----------
  {
    const flagged = [];
    active.forEach(({ w, items }) => {
      const h = typeof w.happiness === 'number' ? w.happiness : null;
      if (h === null) return;
      const hasFlight = items.some((i) => i.code === 'flightRisk');
      const hasAnchor = items.some((i) => i.code === 'anchor');
      if (hasFlight && h < FLIGHT_LINE) {
        const item = items.find((i) => i.code === 'flightRisk');
        flagged.push({ w, kind: 'quit', h, item });
      } else if (h < QUIT_LINE) {
        if (hasAnchor) {
          const item = items.find((i) => i.code === 'anchor');
          flagged.push({ w, kind: 'anchor', h, item });
        } else {
          flagged.push({ w, kind: 'quit', h, item: null });
        }
      }
    });
    flagged.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'quit' ? -1 : 1;
      if (a.kind === 'quit') {
        const ta = a.item ? 50 : 30;
        const tb = b.item ? 50 : 30;
        return (a.h - ta) - (b.h - tb);
      }
      return a.h - b.h;
    });
    const details = flagged.map(({ w, kind, h, item }) => {
      if (kind === 'anchor') {
        return makeDetail(w, {
          action: item?.step || 'Raise Happiness above 30',
        });
      }
      const line = item ? FLIGHT_LINE : QUIT_LINE;
      return makeDetail(w, {
        action: item?.step || `Raise Happiness above ${line}`
      });
    });
    answers.push({
      id: 'quit',
      question: 'Might any worker quit?',
      yes: flagged.length > 0,
      details,
      empty: 'No worker is below the quit line.'
    });
  }

  // ---------- 2. Am I losing money on anyone? ----------
  {
    const losers = active
      .filter(({ w }) => (w.dailyProfit || 0) < -0.005)
      .sort((a, b) => (a.w.dailyProfit || 0) - (b.w.dailyProfit || 0));
    const details = losers.map(({ w }) => makeDetail(w, { action: 'Fire' }));
    answers.push({
      id: 'fire',
      question: 'Am I losing money on anyone?',
      yes: details.length > 0,
      details,
      empty: 'No worker costs more than they produce.'
    });
  }

  // ---------- 3. Is anyone hurting their coworkers? ----------
  {
    const details = [];
    active.forEach(({ w }) => {
      const codes = traitCodes(w);
      const hasBully = codes.has('bully');
      const hasJinx = codes.has('jinx');
      if (!hasBully && !hasJinx) return;
      const mates = active
        .filter((x) => x.w.companyId === w.companyId && x.w.rowKey !== w.rowKey)
        .map((x) => x.w);
      if (mates.length === 0) return;
      const parts = [];
      if (hasBully) {
        let mayQuit = 0;
        mates.forEach((m) => {
          const h = typeof m.happiness === 'number' ? m.happiness : null;
          if (h === null) return;
          const line = traitCodes(m).has('flightRisk') ? FLIGHT_LINE : QUIT_LINE;
          if (h >= line && h - 10 < line) mayQuit += 1;
        });
        parts.push(
          `Bully: −10 Happiness each to ${plural(mates.length, 'coworker', 'coworkers')}`
          + (mayQuit > 0 ? `. May push ${plural(mayQuit, 'worker', 'workers')} below the quit line` : '')
        );
      }
      if (hasJinx) {
        parts.push(`Jinx: −2 production to ${plural(mates.length, 'coworker', 'coworkers')}`);
      }
      details.push(makeDetail(w, { action: `${parts.join('. ')}. Keep alone or fire.` }));
    });
    answers.push({
      id: 'harm',
      question: 'Is anyone hurting their coworkers?',
      yes: details.length > 0,
      details,
      empty: 'Nobody is hurting their coworkers.'
    });
  }

  // ---------- 4. Is anyone in a bad pairing? ----------
  {
    const pairs = [];
    active.forEach(({ w, items }) => {
      items.forEach((item) => {
        if (item.state !== 'bad' || !item.step || !BAD_PAIR.has(item.code)) return;
        pairs.push({ w, item });
      });
    });
    pairs.sort((a, b) => ((b.item.impact?.pp || 0) - (a.item.impact?.pp || 0)));
    const details = pairs.map(({ w, item }) => makeDetail(w, { action: item.step }));
    answers.push({
      id: 'badPair',
      question: 'Is anyone in a bad pairing?',
      yes: details.length > 0,
      details,
      empty: 'No worker is losing output from a bad match.'
    });
  }

  // ---------- 5. Do any bad traits need a fix? ----------
  {
    const bad = [];
    active.forEach(({ w, items }) => {
      items.forEach((item) => {
        if (item.state !== 'bad' || !item.step) return;
        if (BAD_PAIR.has(item.code) || QUIT.has(item.code) || HARM.has(item.code)) return;
        bad.push({ w, item });
      });
    });
    bad.sort((a, b) => {
      const aw = isWaiting(a.item) ? 1 : 0;
      const bw = isWaiting(b.item) ? 1 : 0;
      if (aw !== bw) return aw - bw;
      return (b.item.impact?.pp || 0) - (a.item.impact?.pp || 0);
    });
    const details = bad.map(({ w, item }) => itemDetail(w, item));
    answers.push({
      id: 'bad',
      question: 'Do any bad traits need a fix?',
      yes: details.length > 0,
      details,
      empty: 'No trait is hurting output now.'
    });
  }

  // ---------- 6. Should anyone move company? ----------
  {
    const moves = [];
    active.forEach(({ w, items }) => {
      items.forEach((item) => {
        if (!item.step || !item.big || GOOD_PAIR.has(item.code)) return;
        moves.push({ w, item });
      });
    });
    moves.sort((a, b) => ((b.item.impact?.pp || 0) - (a.item.impact?.pp || 0)));
    const details = moves.map(({ w, item }) => makeDetail(w, { action: item.step }));
    answers.push({
      id: 'move',
      question: 'Should anyone move company?',
      yes: details.length > 0,
      details,
      empty: 'No worker gains more in another company.'
    });
  }

  // ---------- 8. Are any tools broken? ----------
  // Only a broken tool needs a fix. A working tool gives its full bonus at any
  // condition, so low condition is not a problem. Tool condition shows in the roster.
  {
    const broken = active.filter(({ w }) => w.toolBroken);
    const details = broken.map(({ w }) => makeDetail(w, {
      action: 'Replace the broken tool'
    }));
    answers.push({
      id: 'tools',
      question: 'Are any tools broken?',
      yes: details.length > 0,
      details,
      empty: 'No tool is broken.'
    });
  }

  // ---------- 9. Is a tool on the wrong worker? ----------
  // Take every working tool the player has and give each one to a worker.
  // Pick the set of holders that makes the most profit in total.
  // A tool adds its percent to one worker's total bonus, so extra PP is
  // base PP × percent / 100. The wage is a fixed daily salary and does not
  // change with a tool, so extra profit is extra PP × value per PP. Handy
  // needs a working tool (+40%) and Improviser needs no tool (−25% when given
  // one), so traits shift the value too. Worker order is by base PP × value
  // per PP, so the biggest tool goes to the worker with the biggest gain per
  // percent. A worker who loses profit from a tool gets none when another
  // worker gains more. A line shows only when the best total is higher than
  // today's total.
  {
    const HANDY = 40;
    const IMPROVISER = 25;
    const baseOf = (w) => {
      const bonus = w.productionBonus || 0;
      return bonus > -90 ? (w.dailyPp || 0) / (1 + bonus / 100) : (w.dailyPp || 0);
    };
    const traitShift = (w) => {
      const codes = traitCodes(w);
      if (codes.has('handy')) return HANDY;
      if (codes.has('improviser')) return -IMPROVISER;
      return 0;
    };
    // Money from one extra PP. The wage stays the same when a tool is added,
    // so the gain is the full value of the extra PP.
    const valuePerPpOf = (w) => {
      if (typeof w.valuePerPp === 'number' && w.valuePerPp > 0) return w.valuePerPp;
      const pp = w.dailyPp || 0;
      if (pp > 0) {
        if (typeof w.dailyProductionValue === 'number') return w.dailyProductionValue / pp;
        if (typeof w.dailyProfit === 'number' && typeof w.dailyWage === 'number') {
          return (w.dailyProfit + w.dailyWage) / pp;
        }
      }
      return 0;
    };
    const perPercent = (w) => (baseOf(w) * valuePerPpOf(w)) / 100;
    const moneyFrom = (w, pct) => perPercent(w) * pct;

    // Every working tool counts, even one held by a worker in a paused company.
    const tools = rows
      .filter((w) => !w.toolBroken && (w.toolBonus || 0) > 0)
      // The game has one tool only: the AnvilBreaker. Do not show old tool names.
      .map((w) => ({ owner: w, pct: w.toolBonus || 0 }))
      .sort((a, b) => (b.pct - a.pct) || String(a.owner.rowKey).localeCompare(String(b.owner.rowKey)));
    // Any active worker can take a tool.
    const workers = active
      .filter(({ w }) => (w.dailyPp || 0) > 0)
      .map(({ w }) => ({ w, shift: traitShift(w), per: perPercent(w) }))
      .sort((a, b) => ((b.per - a.per) || String(a.w.rowKey).localeCompare(String(b.w.rowKey))));

    const k = tools.length;
    const m = workers.length;
    const NEG = -1e15;
    // best[i][j] = most money from the first i workers with the j best tools.
    const best = Array.from({ length: m + 1 }, () => new Array(k + 1).fill(NEG));
    const take = Array.from({ length: m + 1 }, () => new Array(k + 1).fill(false));
    best[0][0] = 0;
    for (let i = 1; i <= m; i += 1) {
      const worker = workers[i - 1];
      for (let j = 0; j <= Math.min(i, k); j += 1) {
        if (best[i - 1][j] > best[i][j]) {
          best[i][j] = best[i - 1][j];
          take[i][j] = false;
        }
        if (j > 0 && best[i - 1][j - 1] > NEG) {
          const total = best[i - 1][j - 1] + worker.per * (tools[j - 1].pct + worker.shift);
          if (total > best[i][j]) {
            best[i][j] = total;
            take[i][j] = true;
          }
        }
      }
    }

    const holderOfTool = new Array(k).fill(null);
    let j = k;
    for (let i = m; i >= 1 && j > 0; i -= 1) {
      if (take[i][j]) {
        holderOfTool[j - 1] = workers[i - 1].w;
        j -= 1;
      }
    }

    // Today's money. A tool on a paused worker or a worker with no output gives 0.
    const currentTotal = tools.reduce((total, t) => {
      const owner = t.owner;
      if (owner.disabled || (owner.dailyPp || 0) <= 0) return total;
      return total + moneyFrom(owner, t.pct + traitShift(owner));
    }, 0);
    const optimalTotal = k > 0 && m >= k ? best[m][k] : currentTotal;
    const moves = [];
    // Any real gain shows. Whole numbers stay whole, other tools keep one decimal.
    const pctText = (p) => (Math.abs(p - Math.round(p)) < 0.05 ? String(Math.round(p)) : p.toFixed(1));
    if (k > 0 && m >= k && optimalTotal - currentTotal > 0.01) {
      const optimalPct = new Map();
      holderOfTool.forEach((holder, index) => {
        if (holder) optimalPct.set(holder.rowKey, tools[index].pct);
      });
      workers.forEach(({ w }) => {
        const hasWorking = !w.toolBroken && !w.disabled && (w.toolBonus || 0) > 0;
        const currentPct = hasWorking ? w.toolBonus : 0;
        const wantPct = optimalPct.get(w.rowKey) || 0;
        // Two tools with the same percent are the same tool, so no line for them.
        if (wantPct > 0 && Math.abs(wantPct - currentPct) > 0.05) {
          moves.push({ w, pct: wantPct });
        }
      });
    }
    moves.sort((a, b) => b.pct - a.pct);
    const details = moves.map(({ w, pct }) => makeDetail(w, {
      action: `Give ${w.name || 'Worker'} a ${pctText(pct)}% AnvilBreaker`
    }));
    answers.push({
      id: 'toolFit',
      question: 'Is a tool on the wrong worker?',
      yes: details.length > 0,
      details,
      empty: 'Every tool is on the worker who makes the most money from it.'
    });
  }

  // ---------- 10. Am I missing a good pairing? ----------
  {
    const pairs = [];
    active.forEach(({ w, items }) => {
      items.forEach((item) => {
        if (!item.step || item.state === 'active') return;
        if (!GOOD_PAIR.has(item.code)) return;
        pairs.push({ w, item });
      });
    });
    pairs.sort((a, b) => ((b.item.impact?.pp || 0) - (a.item.impact?.pp || 0)));
    const details = pairs.map(({ w, item }) => makeDetail(w, { action: item.step }));
    answers.push({
      id: 'goodPair',
      question: 'Am I missing a good pairing?',
      yes: details.length > 0,
      details,
      empty: 'Your workers already have every good pairing they can get.'
    });
  }

  // ---------- 11. Is any good trait not working? ----------
  {
    const waiting = [];
    active.forEach(({ w, items }) => {
      items.forEach((item) => {
        if (!item.step || item.big || item.passive) return;
        if (item.state !== 'idle' && item.state !== 'partial') return;
        if (BAD_PAIR.has(item.code) || GOOD_PAIR.has(item.code) || QUIT.has(item.code) || HARM.has(item.code)) return;
        waiting.push({ w, item });
      });
    });
    waiting.sort((a, b) => {
      const aw = isWaiting(a.item) ? 1 : 0;
      const bw = isWaiting(b.item) ? 1 : 0;
      if (aw !== bw) return aw - bw;
      return (b.item.impact?.pp || 0) - (a.item.impact?.pp || 0);
    });
    const details = waiting.map(({ w, item }) => itemDetail(w, item));
    answers.push({
      id: 'idle',
      question: 'Is any good trait not working?',
      yes: details.length > 0,
      details,
      empty: 'Every good trait that can work now is working.'
    });
  }

  // ---------- 12. Does anyone earn back less than half their wage? ----------
  {
    const paid = active.filter(({ w }) => (w.dailyWage || 0) > 0);
    const low = paid
      .filter(({ w }) => (w.dailyProfit || 0) >= 0 && (w.dailyProfit || 0) < (w.dailyWage || 0) * 0.5)
      .map(({ w }) => ({ w, ratio: (w.dailyProfit || 0) / (w.dailyWage || 1) }))
      .sort((a, b) => a.ratio - b.ratio);
    const details = low.map(({ w, ratio }) => {
      const pct = Math.round(ratio * 100);
      return makeDetail(w, {
        action: `Earns back only ${pct}% of their wage. Cut pay or fire`
      });
    });
    answers.push({
      id: 'wage',
      question: 'Does anyone earn back less than half their wage?',
      yes: details.length > 0,
      details,
      empty: paid.length === 0
        ? 'No wage data to check.'
        : 'Every paid worker earns back more than half their wage.'
    });
  }

  // ---------- 13. Does any company have an open slot? ----------
  {
    const slots = [];
    companyById.forEach((c) => {
      const id = c.id || c._id;
      const disabled = Boolean(c.isCompanyDisabled || c.disabled || c.companyDisabled);
      if (disabled) return;
      const max = typeof c.maxEmployees === 'number' ? c.maxEmployees : null;
      if (max === null) return;
      const count = active.filter(({ w }) => w.companyId === id).length;
      const open = max - count;
      if (open <= 0) return;
      slots.push({
        rowKey: `slot-${id}`,
        name: c.name || 'Company',
        company: '',
        action: `${plural(open, 'open slot', 'open slots')}: hire ${plural(open, 'more worker', 'more workers')}`
      });
    });
    answers.push({
      id: 'hire',
      question: 'Does any company have an open slot?',
      yes: slots.length > 0,
      details: slots,
      empty: 'Every company has a full team.'
    });
  }

  // Problems first, most urgent first. All-clear answers come last.
  const ORDER = [
    'quit', 'fire', 'harm', 'badPair', 'bad', 'move', 'tools', 'toolFit',
    'goodPair', 'idle', 'wage', 'hire'
  ];
  answers.sort((a, b) => {
    const af = a.yes ? 0 : 1;
    const bf = b.yes ? 0 : 1;
    if (af !== bf) return af - bf;
    return ORDER.indexOf(a.id) - ORDER.indexOf(b.id);
  });

  return { answers, evaluations };
}
