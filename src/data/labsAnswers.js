// Lab answers: turn worker data into plain yes/no questions.
// Yes means there is a problem or a missed gain. No means all clear.
// Each answer lists the workers and the step to take. The player decides.
import { evaluateWorker } from './traitRules.js';
import { getTraitInfo } from './employeeTraits.js';
import { planToolAllocations } from './toolAllocation.js';
import { planCompanyMoves } from './companyMoves.js';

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

  // ---------- 1b. Are any workers retiring soon? (<3 days) ----------
  {
    const DAY_MS = 86400000;
    const now = Date.now();
    const expiring = [];
    active.forEach(({ w }) => {
      const retireDays = typeof w.retireInDays === 'number' ? w.retireInDays : null;
      const rawContract = w.contractUntil || w._raw?.contractUntil || null;
      const contractMs = rawContract ? new Date(rawContract).getTime() : NaN;
      const contractDays = Number.isFinite(contractMs) ? (contractMs - now) / DAY_MS : null;

      const retireSoon = retireDays !== null && retireDays < 3;
      const contractSoon = contractDays !== null && contractDays >= 0 && contractDays < 3;
      if (!retireSoon && !contractSoon) return;

      const minDays = Math.min(
        retireSoon ? retireDays : Infinity,
        contractSoon ? Math.ceil(contractDays) : Infinity
      );
      const parts = [];
      if (retireSoon) {
        parts.push(retireDays <= 0 ? 'Retiring today' : `Retires in ${retireDays}d`);
      }
      if (contractSoon) {
        const cd = Math.max(0, Math.ceil(contractDays));
        parts.push(cd === 0 ? 'Contract expires today' : `Contract expires in ${cd}d`);
      }
      if (w.toolBonus > 0) {
        parts.push(`Unassign AnvilBreaker +${w.toolBonus}%`);
      }
      expiring.push({ w, minDays, action: parts.join(' · ') });
    });
    expiring.sort((a, b) => a.minDays - b.minDays);
    const details = expiring.map(({ w, action }) => makeDetail(w, { action }));
    answers.push({
      id: 'retire',
      question: 'Are any workers retiring soon?',
      yes: details.length > 0,
      details,
      empty: 'No worker is retiring or expiring within 3 days.'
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
    const actionable = [];
    const passive = [];
    active.forEach(({ w, items }) => {
      items.forEach((item) => {
        if (item.state !== 'bad' || !item.step) return;
        if (BAD_PAIR.has(item.code) || QUIT.has(item.code) || HARM.has(item.code)) return;
        if (isWaiting(item)) passive.push({ w, item });
        else actionable.push({ w, item });
      });
    });
    actionable.sort((a, b) => (b.item.impact?.pp || 0) - (a.item.impact?.pp || 0));
    const details = actionable.map(({ w, item }) => itemDetail(w, item));
    const passiveNotes = passive.map(({ w, item }) => `${w.name || 'Worker'}: ${item.step}`);
    answers.push({
      id: 'bad',
      question: 'Do any bad traits need a fix?',
      yes: details.length > 0,
      details,
      passiveNotes,
      empty: 'No trait is hurting output now.'
    });
  }

  // ---------- 6. Should anyone move company? ----------
  {
    const traitMoves = [];
    active.forEach(({ w, items }) => {
      items.forEach((item) => {
        if (!item.step || !item.big || GOOD_PAIR.has(item.code)) return;
        traitMoves.push({ w, item });
      });
    });
    traitMoves.sort((a, b) => ((b.item.impact?.pp || 0) - (a.item.impact?.pp || 0)));
    const traitDetails = traitMoves.map(({ w, item }) => makeDetail(w, { action: item.step }));

    const profitMoves = planCompanyMoves(rows, companyById, 'profit');
    const prodMoves = planCompanyMoves(rows, companyById, 'production');

    const buildMoveView = (plan, label, unit, mode) => {
      const merged = [...traitDetails];
      const seenKeys = new Set(traitDetails.map((d) => d.rowKey));
      plan.actions.forEach((a) => {
        if (!seenKeys.has(a.rowKey)) merged.push(a);
      });
      const currentSum = plan.actions.reduce((s, a) => s + (a.metric?.current || 0), 0);
      const nextSum = plan.actions.reduce((s, a) => s + (a.metric?.next || 0), 0);
      return {
        yes: merged.length > 0,
        details: merged,
        summary: plan.changed
          ? { mode, current: currentSum, next: nextSum, delta: plan.totalGain }
          : null,
        note: plan.changed
          ? `Open-slot moves & company swaps · +${plan.totalGain.toFixed(2)}${unit} ${label}`
          : null,
        empty: `No worker gains more in another company (${label}).`
      };
    };

    const profitView = buildMoveView(profitMoves, 'max profit', '/d', 'profit');
    const productionView = buildMoveView(prodMoves, 'max production', ' PP/d', 'production');

    answers.push({
      id: 'move',
      question: 'Should anyone move company?',
      ...profitView,
      modes: {
        profit: profitView,
        production: productionView
      }
    });
  }

  // ---------- 8. Are any tools broken? ----------
  // Only a broken tool needs a fix. A working tool gives its full bonus at any
  // condition, so low condition is not a problem. Tool condition shows in the roster.
  {
    const broken = active.filter(({ w }) => w.toolBroken);
    const details = broken.map(({ w }) => {
      const codes = traitCodes(w);
      let action = 'Replace the broken tool';
      if (codes.has('improviser')) {
        action = 'Remove broken tool (+25% Improviser bonus instead)';
      } else if (codes.has('handy')) {
        action = 'Replace the broken tool (unlocks +40% Handy bonus)';
      }
      return makeDetail(w, { action });
    });
    answers.push({
      id: 'tools',
      question: 'Are any tools broken?',
      yes: details.length > 0,
      details,
      empty: 'No tool is broken.'
    });
  }

  // ---------- 9. Do my handled tools need a different allocation? ----------
  {
    const profitAlloc = planToolAllocations(rows, companyById, traitCodes, 'profit');
    const prodAlloc = planToolAllocations(rows, companyById, traitCodes, 'production');
    const buildModeView = (alloc, label, unit, mode) => {
      const currentSum = alloc.actions.reduce((s, a) => s + (a.metric?.current || 0), 0);
      const nextSum = alloc.actions.reduce((s, a) => s + (a.metric?.next || 0), 0);
      return {
        yes: alloc.changed,
        details: alloc.actions,
        summary: alloc.changed
          ? { mode, current: currentSum, next: nextSum, delta: alloc.totalGain }
          : null,
        note: alloc.changed
          ? `Only handled tools (currently held by workers) are allocated · +${alloc.totalGain.toFixed(2)}${unit} ${label}`
          : 'Only handled tools (currently held by workers) are allocated.',
        empty: alloc.toolCount === 0
          ? 'No handled tools found on your workers.'
          : `Your handled tools are already optimized for ${label}.`
      };
    };
    const profitView = buildModeView(profitAlloc, 'max profit', '/d', 'profit');
    const productionView = buildModeView(prodAlloc, 'max production', ' PP/d', 'production');

    answers.push({
      id: 'toolAlloc',
      question: 'Do my handled tools need a different allocation?',
      ...profitView,
      modes: {
        profit: profitView,
        production: productionView
      }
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
    const actionable = [];
    const passive = [];
    active.forEach(({ w, items }) => {
      items.forEach((item) => {
        if (!item.step || item.big || item.passive) return;
        if (item.state !== 'idle' && item.state !== 'partial') return;
        if (BAD_PAIR.has(item.code) || GOOD_PAIR.has(item.code) || QUIT.has(item.code) || HARM.has(item.code)) return;
        if (isWaiting(item)) passive.push({ w, item });
        else actionable.push({ w, item });
      });
    });
    actionable.sort((a, b) => (b.item.impact?.pp || 0) - (a.item.impact?.pp || 0));
    const details = actionable.map(({ w, item }) => itemDetail(w, item));
    const passiveNotes = passive.map(({ w, item }) => `${w.name || 'Worker'}: ${item.step}`);
    answers.push({
      id: 'idle',
      question: 'Is any good trait not working?',
      yes: details.length > 0,
      details,
      passiveNotes,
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
    'quit', 'retire', 'fire', 'harm', 'badPair', 'bad', 'move', 'tools', 'toolAlloc',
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
