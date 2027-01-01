/**
 * @fileoverview Order of two texts in a cached query
 * @description A text order is answered only where every database gives the same one.
 */

import { describe, expect, it } from 'vitest';

import { compareRows } from '../queryMembership';

const order = (a: string, b: string) =>
  compareRows({ v: a }, { v: b }, [{ field: 'v', direction: 'asc' }]);

describe('compareRows on texts', () => {
  it('orders ids, ISO dates and plain words', () => {
    expect(order('2026-01-02', '2026-01-10')).toBe(-1);
    expect(order('9f3a', '9e3a')).toBe(1);
    expect(order('Apple', 'Mango')).toBe(-1);
    expect(order('2026-01-02', '2026-01-02T10:00:00Z')).toBe(-1);
    expect(order('same é', 'same é')).toBe(0);
  });

  it('cannot tell where a collation could differ: case, accents, punctuation', () => {
    expect(order('Zed', 'apple')).toBeUndefined();
    expect(order('apple', 'Apple')).toBeUndefined();
    expect(order('éclair', 'zebra')).toBeUndefined();
    expect(order('a-b', 'ac')).toBeUndefined();
  });
});
