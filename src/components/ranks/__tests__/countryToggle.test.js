import { describe, it, expect } from 'vitest';
import { applyCountryToggle } from '../countryToggle';

describe('applyCountryToggle', () => {
  it('blocks adding a 13th country', () => {
    const current = Array.from({ length: 12 }, (_, i) => `c${i}`);
    const { next, limitReached } = applyCountryToggle(current, 'new', 'home', 12);
    expect(limitReached).toBe(true);
    expect(next).toEqual(current);
  });

  it('unselects a single country from many', () => {
    const current = ['a', 'b', 'c'];
    const { next, limitReached } = applyCountryToggle(current, 'b', 'home', 12);
    expect(limitReached).toBe(false);
    expect(next).toEqual(['a', 'c']);
  });

  it('returns home country when all are unselected', () => {
    const { next } = applyCountryToggle(['x'], 'x', 'home', 12);
    expect(next).toEqual(['home']);
  });

  it('keeps home country last when adding', () => {
    const { next } = applyCountryToggle(['home', 'a'], 'b', 'home', 12);
    expect(next).toEqual(['a', 'b', 'home']);
  });

  it('keeps home country last when unselecting', () => {
    const { next } = applyCountryToggle(['a', 'home', 'b'], 'a', 'home', 12);
    expect(next).toEqual(['b', 'home']);
  });
});
