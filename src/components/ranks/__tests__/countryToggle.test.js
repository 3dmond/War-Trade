import { describe, it, expect } from 'vitest';
import { applyCountryToggle, sortCountriesSelectedFirst } from '../countryToggle';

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

describe('sortCountriesSelectedFirst', () => {
  const options = [
    { id: 'c1', name: 'Argentina' },
    { id: 'c2', name: 'Brazil' },
    { id: 'c3', name: 'Canada' },
    { id: 'c4', name: 'Denmark' }
  ];

  it('places already-selected countries at the top while preserving relative order', () => {
    const sorted = sortCountriesSelectedFirst(options, ['c4', 'c2']);
    expect(sorted.map((c) => c.id)).toEqual(['c2', 'c4', 'c1', 'c3']);
  });

  it('returns the original order when nothing is selected', () => {
    const sorted = sortCountriesSelectedFirst(options, []);
    expect(sorted.map((c) => c.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
  });
});
