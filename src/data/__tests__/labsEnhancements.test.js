import { describe, it, expect } from 'vitest';
import { buildLabsAnswers } from '../labsAnswers.js';

const DAY_MS = 86400000;

describe('Lab enhancements', () => {
  it('flags workers retiring in < 3 days without suggesting actions', () => {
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
    expect(retire.details[0].action).toBe('Retires in 2d');
  });

  it('shows open slots without suggesting actions', () => {
    const companyById = new Map([
      ['c1', { id: 'c1', name: 'Steel Co', maxEmployees: 3 }]
    ]);
    const w = {
      rowKey: 'w1',
      name: 'Alice',
      companyId: 'c1',
      companyName: 'Steel Co',
      dailyPp: 50,
      valuePerPp: 0.05
    };

    const hire = buildLabsAnswers([w], companyById).answers.find((a) => a.id === 'hire');
    expect(hire.yes).toBe(true);
    expect(hire.details[0].action).toBe('2 open slots');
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
});
