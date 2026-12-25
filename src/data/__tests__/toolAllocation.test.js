import { describe, it, expect } from 'vitest';
import { planToolAllocations } from '../toolAllocation.js';
import { buildLabsAnswers } from '../labsAnswers.js';

function makeWorker(overrides = {}) {
  return {
    rowKey: overrides.rowKey || `row-${overrides.name || 'w'}`,
    name: overrides.name || 'Worker',
    companyId: overrides.companyId || 'c1',
    companyName: overrides.companyName || 'Comp 1',
    dailyPp: overrides.dailyPp ?? 100,
    productionBonus: overrides.productionBonus ?? 0,
    valuePerPp: overrides.valuePerPp ?? 0.05,
    dailyWage: overrides.dailyWage ?? 1,
    traits: overrides.traits || [],
    disabled: Boolean(overrides.disabled),
    toolItem: overrides.toolItem ?? null,
    toolBonus: overrides.toolBonus ?? 0,
    toolBroken: Boolean(overrides.toolBroken),
    toolPct: overrides.toolPct ?? null
  };
}

function getTraits(w) {
  return new Set((w.traits || []).map((t) => (typeof t === 'string' ? t : t.code)));
}

describe('planToolAllocations', () => {
  it('moves a tool from a low-value worker to a higher-profit worker across companies', () => {
    const low = makeWorker({
      rowKey: 'w1',
      name: 'Alice',
      companyId: 'c1',
      companyName: 'Grain Co',
      dailyPp: 58, // basePp = 58 / 1.16 = 50
      productionBonus: 16,
      valuePerPp: 0.02, // 1.00 BTC per +100%
      toolItem: { _id: 't1', state: 90, maxState: 100, skills: { production: 16 } },
      toolBonus: 16,
      toolPct: 90
    });
    const high = makeWorker({
      rowKey: 'w2',
      name: 'Bob',
      companyId: 'c2',
      companyName: 'Steel Co',
      dailyPp: 100, // basePp = 100
      productionBonus: 0,
      valuePerPp: 0.05 // 5.00 BTC per +100%
    });

    const plan = planToolAllocations([low, high], new Map(), getTraits);
    expect(plan.changed).toBe(true);
    expect(plan.totalGain).toBeCloseTo(0.64, 2); // (5.00 - 1.00) * 0.16 = 0.64
    expect(plan.actions).toHaveLength(2);
    expect(plan.actions[0].action).toBe('Give Bob AnvilBreaker +16% (90%)');
    expect(plan.actions[0].metric.current).toBeCloseTo(4.0, 2); // 100 * 0.05 - 1
    expect(plan.actions[0].metric.next).toBeCloseTo(4.8, 2);    // +0.80
    expect(plan.actions[0].metric.delta).toBeCloseTo(0.8, 2);
    expect(plan.actions[1].action).toBe('Remove AnvilBreaker +16% (90%)');
    expect(plan.actions[1].metric.delta).toBeCloseTo(-0.16, 2);
  });

  it('swaps tools when a more profitable worker holds a weaker tool', () => {
    const w1 = makeWorker({
      rowKey: 'w1',
      name: 'Alice',
      dailyPp: 54, // basePp = 50
      productionBonus: 8,
      valuePerPp: 0.02, // 1.00/100%
      toolItem: { _id: 't1', state: 80, maxState: 100, skills: { production: 8 } },
      toolBonus: 8,
      toolPct: 80
    });
    const w2 = makeWorker({
      rowKey: 'w2',
      name: 'Bob',
      dailyPp: 120, // basePp = 100
      productionBonus: 20,
      valuePerPp: 0.05, // 5.00/100%
      toolItem: { _id: 't2', state: 70, maxState: 100, skills: { production: 20 } },
      toolBonus: 20,
      toolPct: 70
    });

    // Already optimal (Bob has 20%, Alice has 8%)
    expect(planToolAllocations([w1, w2], new Map(), getTraits).changed).toBe(false);

    // Flip them so Alice has 20% and Bob has 8%
    w1.productionBonus = 20;
    w1.dailyPp = 60;
    w1.toolItem = { _id: 't2', state: 70, maxState: 100, skills: { production: 20 } };
    w1.toolBonus = 20;
    w1.toolPct = 70;

    w2.productionBonus = 8;
    w2.dailyPp = 108;
    w2.toolItem = { _id: 't1', state: 80, maxState: 100, skills: { production: 8 } };
    w2.toolBonus = 8;
    w2.toolPct = 80;

    const plan = planToolAllocations([w1, w2], new Map(), getTraits);
    expect(plan.changed).toBe(true);
    expect(plan.totalGain).toBeCloseTo(0.48, 2); // (5 - 1) * (0.20 - 0.08) = 0.48
    expect(plan.actions.map((a) => a.action)).toEqual([
      'Give Bob AnvilBreaker +20% (70%)',
      'Give Alice AnvilBreaker +8% (80%)'
    ]);
  });

  it('does not swap equal-bonus tools', () => {
    const w1 = makeWorker({
      rowKey: 'w1',
      name: 'Alice',
      dailyPp: 58,
      productionBonus: 16,
      toolItem: { _id: 't1', state: 90, maxState: 100, skills: { production: 16 } },
      toolBonus: 16,
      toolPct: 90
    });
    const w2 = makeWorker({
      rowKey: 'w2',
      name: 'Bob',
      dailyPp: 116,
      productionBonus: 16,
      toolItem: { _id: 't2', state: 50, maxState: 100, skills: { production: 16 } },
      toolBonus: 16,
      toolPct: 50
    });
    const plan = planToolAllocations([w1, w2], new Map(), getTraits);
    expect(plan.changed).toBe(false);
    expect(plan.actions).toHaveLength(0);
  });

  it('accounts for Handy (+40% with tool) when maximizing profit', () => {
    const normal = makeWorker({
      rowKey: 'w1',
      name: 'Normal',
      dailyPp: 110, // basePp = 100
      productionBonus: 10,
      valuePerPp: 0.05, // 5.00/100% -> 0.50 gain from +10% tool
      toolItem: { _id: 't1', state: 100, maxState: 100, skills: { production: 10 } },
      toolBonus: 10,
      toolPct: 100
    });
    const handy = makeWorker({
      rowKey: 'w2',
      name: 'Handy',
      dailyPp: 80, // basePp = 80
      productionBonus: 0,
      valuePerPp: 0.05, // 4.00/100% -> 4.00 * (10+40)% = 2.00 gain!
      traits: [{ code: 'handy' }]
    });

    const plan = planToolAllocations([normal, handy], new Map(), getTraits);
    expect(plan.changed).toBe(true);
    expect(plan.totalGain).toBeCloseTo(1.5, 2);
    expect(plan.actions[0].action).toBe('Give Handy AnvilBreaker +10% (100%)');
    expect(plan.actions[1].action).toBe('Remove AnvilBreaker +10% (100%)');
  });

  it('removes a tool <= 25% from an Improviser worker', () => {
    const imp = makeWorker({
      rowKey: 'w1',
      name: 'Improv',
      dailyPp: 116, // basePp = 100
      productionBonus: 16,
      valuePerPp: 0.05,
      traits: [{ code: 'improviser' }],
      toolItem: { _id: 't1', state: 85, maxState: 100, skills: { production: 16 } },
      toolBonus: 16,
      toolPct: 85
    });

    const plan = planToolAllocations([imp], new Map(), getTraits);
    expect(plan.changed).toBe(true);
    expect(plan.totalGain).toBeCloseTo(0.45, 2); // gains +9% (25% - 16%) * 5.00 = 0.45
    expect(plan.actions).toHaveLength(1);
    expect(plan.actions[0].action).toBe('Remove AnvilBreaker +16% (85%)');
  });

  it('ignores broken tools and rescues working tools from disabled companies', () => {
    const disabledHolder = makeWorker({
      rowKey: 'w1',
      name: 'Paused',
      disabled: true,
      dailyPp: 0,
      valuePerPp: 0.1,
      toolItem: { _id: 't1', state: 60, maxState: 100, skills: { production: 15 } },
      toolBonus: 15,
      toolPct: 60
    });
    const brokenHolder = makeWorker({
      rowKey: 'w2',
      name: 'BrokenGuy',
      dailyPp: 50,
      valuePerPp: 0.02,
      toolItem: { _id: 't2', state: 0, maxState: 100, skills: { production: 20 } },
      toolBonus: 0,
      toolBroken: true,
      toolPct: 0
    });
    const activeWorker = makeWorker({
      rowKey: 'w3',
      name: 'Active',
      dailyPp: 100,
      valuePerPp: 0.05
    });

    const plan = planToolAllocations([disabledHolder, brokenHolder, activeWorker], new Map(), getTraits);
    expect(plan.changed).toBe(true);
    expect(plan.toolCount).toBe(1);
    expect(plan.actions).toHaveLength(1);
    expect(plan.actions[0].action).toBe('Give Active AnvilBreaker +15% (60%)');
  });

  it('integrates as a LabsAnswers row with handled-tools notice', () => {
    const w1 = makeWorker({
      rowKey: 'w1',
      name: 'Alice',
      dailyPp: 58,
      productionBonus: 16,
      valuePerPp: 0.02,
      toolItem: { _id: 't1', state: 90, maxState: 100, skills: { production: 16 } },
      toolBonus: 16,
      toolPct: 90
    });
    const w2 = makeWorker({
      rowKey: 'w2',
      name: 'Bob',
      dailyPp: 100,
      productionBonus: 0,
      valuePerPp: 0.05
    });

    const { answers } = buildLabsAnswers([w1, w2], new Map());
    const row = answers.find((a) => a.id === 'toolAlloc');
    expect(row).toBeDefined();
    expect(row.question).toBe('Do my handled tools need a different allocation?');
    expect(row.yes).toBe(true);
    expect(row.note).toContain('Only handled tools');
    expect(row.details[0].action).toBe('Give Bob AnvilBreaker +16% (90%)');
    expect(row.modes?.profit).toBeDefined();
    expect(row.modes?.production).toBeDefined();
  });

  it('allocates by max PP/day in production mode vs max BTC/day in profit mode', () => {
    // High PP worker in a low-value company
    const highPp = makeWorker({
      rowKey: 'w1',
      name: 'HighPP',
      dailyPp: 200, // basePp = 200
      productionBonus: 0,
      valuePerPp: 0.01 // 2.00 BTC per +100%
    });
    // Lower PP worker in a high-value company, currently holding the tool
    const highProfit = makeWorker({
      rowKey: 'w2',
      name: 'HighProfit',
      dailyPp: 116, // basePp = 100
      productionBonus: 16,
      valuePerPp: 0.05, // 5.00 BTC per +100%
      toolItem: { _id: 't1', state: 90, maxState: 100, skills: { production: 16 } },
      toolBonus: 16,
      toolPct: 90
    });

    const profitPlan = planToolAllocations([highPp, highProfit], new Map(), getTraits, 'profit');
    expect(profitPlan.changed).toBe(false);

    const prodPlan = planToolAllocations([highPp, highProfit], new Map(), getTraits, 'production');
    expect(prodPlan.changed).toBe(true);
    expect(prodPlan.totalGain).toBeCloseTo(16, 1); // (200 - 100) * 0.16 = +16 PP/d
    expect(prodPlan.actions[0].action).toBe('Give HighPP AnvilBreaker +16% (90%)');
    expect(prodPlan.actions[1].action).toBe('Remove AnvilBreaker +16% (90%)');
  });
});
