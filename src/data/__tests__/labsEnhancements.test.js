import { describe, it, expect } from 'vitest';
import { buildLabsAnswers } from '../labsAnswers.js';
import { planCompanyMoves } from '../companyMoves.js';

const DAY_MS = 86400000;

describe('Lab enhancements', () => {
  it('flags workers retiring in < 3 days and notes held tools', () => {
    const wSoon = {
      rowKey: 'w1',
      name: 'Soon',
      companyId: 'c1',
      companyName: 'Co 1',
      retireInDays: 2,
      toolBonus: 16,
      dailyPp: 50,
      valuePerPp: 0.05
    };
    const wLater = {
      rowKey: 'w2',
      name: 'Later',
      companyId: 'c1',
      companyName: 'Co 1',
      retireInDays: 3,
      dailyPp: 50,
      valuePerPp: 0.05
    };

    const retire = buildLabsAnswers([wSoon, wLater], new Map()).answers.find((a) => a.id === 'retire');
    expect(retire.yes).toBe(true);
    expect(retire.details).toHaveLength(1);
    expect(retire.details[0].action).toContain('Retires in 2d');
    expect(retire.details[0].action).toContain('Unassign AnvilBreaker +16%');
  });

  it('cross-checks broken tools with Improviser and Handy traits', () => {
    const imp = {
      rowKey: 'w1',
      name: 'Imp',
      companyId: 'c1',
      toolBroken: true,
      traits: [{ code: 'improviser' }],
      dailyPp: 50,
      valuePerPp: 0.05
    };
    const handy = {
      rowKey: 'w2',
      name: 'Handy',
      companyId: 'c1',
      toolBroken: true,
      traits: [{ code: 'handy' }],
      dailyPp: 50,
      valuePerPp: 0.05
    };

    const tools = buildLabsAnswers([imp, handy], new Map()).answers.find((a) => a.id === 'tools');
    expect(tools.yes).toBe(true);
    expect(tools.details[0].action).toContain('Improviser');
    expect(tools.details[1].action).toContain('Handy');
  });

  it('puts passive waiting items into passiveNotes without triggering yes', () => {
    const movedAt = new Date(Date.now() - 1 * DAY_MS).toISOString();
    const createdAt = new Date(Date.now() - 28 * DAY_MS).toISOString();
    const w1 = {
      rowKey: 'w1',
      name: 'Waiter1',
      companyId: 'c1',
      companyName: 'Co 1',
      dailyPp: 70,
      productionBonus: -30,
      valuePerPp: 0.05,
      lastMovedAt: movedAt,
      traits: [{ code: 'creatureOfHabit' }]
    };
    const w2 = {
      rowKey: 'w2',
      name: 'Waiter2',
      companyId: 'c1',
      companyName: 'Co 1',
      dailyPp: 100,
      productionBonus: 0,
      valuePerPp: 0.05,
      createdAt,
      traits: [{ code: 'veteran' }]
    };

    const { answers } = buildLabsAnswers([w1, w2], new Map());
    const bad = answers.find((a) => a.id === 'bad');
    const idle = answers.find((a) => a.id === 'idle');
    expect(bad.yes).toBe(false);
    expect(bad.passiveNotes.length).toBe(1);
    expect(idle.yes).toBe(false);
    expect(idle.passiveNotes.length).toBe(1);
  });

  it('suggests open-slot company moves with profit and production toggles', () => {
    const c1 = { id: 'c1', name: 'Grain Co', totalBonusPct: 0, ratePerPp: 0.02, maxEmployees: 2 };
    const c2 = { id: 'c2', name: 'Steel Co', totalBonusPct: 20, ratePerPp: 0.05, maxEmployees: 2 };
    const companyById = new Map([['c1', c1], ['c2', c2]]);
    const w = {
      rowKey: 'w1',
      name: 'Mover',
      companyId: 'c1',
      companyName: 'Grain Co',
      dailyPp: 100, // basePp = 100
      productionBonus: 0,
      valuePerPp: 0.02,
      dailyProfit: 1.0 // 2.0 - 1.0 wage
    };

    const profitPlan = planCompanyMoves([w], companyById, 'profit');
    expect(profitPlan.changed).toBe(true);
    expect(profitPlan.actions[0].action).toBe('Move to Steel Co');
    expect(profitPlan.actions[0].metric.current).toBeCloseTo(1.0, 2);
    expect(profitPlan.actions[0].metric.next).toBeCloseTo(5.0, 2); // 120 * 0.05 - 1.0
    expect(profitPlan.actions[0].metric.delta).toBeCloseTo(4.0, 2);

    const prodPlan = planCompanyMoves([w], companyById, 'production');
    expect(prodPlan.changed).toBe(true);
    expect(prodPlan.actions[0].metric.current).toBeCloseTo(100, 1);
    expect(prodPlan.actions[0].metric.next).toBeCloseTo(120, 1);
    expect(prodPlan.actions[0].metric.delta).toBeCloseTo(20, 1);
  });
});
