import { describe, it, expect } from 'vitest';
import { buildLabsAnswers } from '../labsAnswers.js';

const DAY_MS = 86400000;

function makeWorkerWithTenure(daysAgo, traits) {
  const createdAt = new Date(Date.now() - daysAgo * DAY_MS).toISOString();
  return {
    rowKey: `w-${daysAgo}-${traits[0]?.code}`,
    name: 'Worker',
    companyId: 'c1',
    companyName: 'Co',
    dailyPp: 100,
    productionBonus: 0,
    valuePerPp: 0.05,
    dailyWage: 1,
    traits,
    createdAt
  };
}

describe('countdown traits 3-day threshold', () => {
  it('hides veteran and diamondInTheRough options when > 3 days remain, shows when <= 3 days remain', () => {
    // 25 days tenure -> 5 days left for veteran (30d), 5 days left for diamondInTheRough (30d)
    const far = [
      makeWorkerWithTenure(25, [{ code: 'veteran' }]),
      makeWorkerWithTenure(25, [{ code: 'diamondInTheRough', arg: 'production' }])
    ];
    const farIdle = buildLabsAnswers(far, new Map()).answers.find((a) => a.id === 'idle');
    expect(farIdle.yes).toBe(false);
    expect(farIdle.passiveNotes).toHaveLength(0);

    // 27.5 days tenure -> 3 days left (ceil(2.5) = 3)
    const near = [
      makeWorkerWithTenure(27.5, [{ code: 'veteran' }]),
      makeWorkerWithTenure(27.5, [{ code: 'diamondInTheRough', arg: 'production' }])
    ];
    const nearIdle = buildLabsAnswers(near, new Map()).answers.find((a) => a.id === 'idle');
    expect(nearIdle.yes).toBe(false);
    expect(nearIdle.passiveNotes).toHaveLength(2);
  });

  it('only warns for burnout when <= 3 days remain before penalty', () => {
    // 16 days tenure -> 4 days left before day 20
    const far = [makeWorkerWithTenure(16, [{ code: 'burnout' }])];
    const farBad = buildLabsAnswers(far, new Map()).answers.find((a) => a.id === 'bad');
    expect(farBad.yes).toBe(false);

    // 17.5 days tenure -> 3 days left before day 20
    const near = [makeWorkerWithTenure(17.5, [{ code: 'burnout' }])];
    const nearBad = buildLabsAnswers(near, new Map()).answers.find((a) => a.id === 'bad');
    expect(nearBad.yes).toBe(true);
    expect(nearBad.details).toHaveLength(1);
  });
});
