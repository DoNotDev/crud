/**
 * @fileoverview `contains` in a cached query's membership
 * @description A written row joins a cached query with a `contains` clause the way SQL
 * `ILIKE '%value%'` answers: exact when the text holds the value as is or both are ASCII,
 * "cannot tell" (undefined: the query is read again) when other letters leave the case
 * folding to the database's collation.
 */

import { describe, expect, it } from 'vitest';

import { matchesWhere } from '../utils/queryMembership';

const where = (value: unknown) => [{ field: 'texts', operator: 'contains' as const, value }];

describe('matchesWhere: contains', () => {
  it('matches a part of the text, any case (ASCII)', () => {
    expect(matchesWhere({ texts: 'Where is my REFUND?' }, where('refund'))).toBe(true);
    expect(matchesWhere({ texts: 'hello' }, where('refund'))).toBe(false);
  });

  it('matches the value as is, whatever its letters', () => {
    expect(matchesWhere({ texts: 'Réservation confirmée' }, where('confirmée'))).toBe(true);
  });

  it('cannot tell when other letters fold by the collation', () => {
    expect(matchesWhere({ texts: 'RÉSERVATION' }, where('réservation'))).toBeUndefined();
  });

  it('takes % and _ as themselves', () => {
    expect(matchesWhere({ texts: '50% off' }, where('0%'))).toBe(true);
    expect(matchesWhere({ texts: 'abc' }, where('a_c'))).toBe(false);
  });

  it('never matches an absent or null text; cannot tell on another type', () => {
    expect(matchesWhere({}, where('a'))).toBe(false);
    expect(matchesWhere({ texts: null }, where('a'))).toBe(false);
    expect(matchesWhere({ texts: 42 }, where('4'))).toBeUndefined();
    expect(matchesWhere({ texts: 'abc' }, where(1))).toBeUndefined();
  });
});
