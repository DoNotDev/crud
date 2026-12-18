// packages/features/crud/src/__tests__/useCrudList.asGuest.test.tsx

/**
 * @fileoverview Lists read as a signed-out visitor (`asGuest`)
 * @description `useCrudList` / `useCrudCardList` with `asGuest` add the entity's visitor
 * filter (hidden statuses, `access.readWhen` resolved when the list mounts) to the list's
 * own query, whatever the caller: an admin signed in on a public page reads what visitors
 * read.
 *
 * @version 0.1.0
 * @since 0.5.1
 * @author AMBROISE PARK Consulting
 */

import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { defineEntity } from '@donotdev/core';

import { useCrudStore } from '../CrudStore';
import { useCrudCardList } from '../useCrudCardList';
import { useCrudList } from '../useCrudList';

const baseCalls = vi.hoisted(() => ({ options: [] as unknown[] }));

vi.mock('../useBaseCrudList', () => ({
  useBaseCrudList: (_entity: unknown, _schema: unknown, _pagination: unknown, options: unknown) => (baseCalls.options.push(options), {
    status: 'ready',
    data: { items: [] },
    items: [],
    loading: false,
    fetching: false,
    error: null,
    mutate: async () => {},
    refresh: async () => {},
    isAvailable: true,
  }),
}));

const notice = defineEntity({
  name: 'GuestNotice',
  collection: 'guest_notices',
  fields: {
    startsOn: { name: 'startsOn', label: 'Starts', type: 'date', visibility: 'guest', validation: { required: true } },
    endsOn: { name: 'endsOn', label: 'Ends', type: 'date', visibility: 'guest', validation: { required: true } },
  },
  access: {
    read: 'guest',
    readWhen: [
      { field: 'startsOn', operator: '<=', value: { now: 'date', timeZone: 'Europe/Paris' } },
      { field: 'endsOn', operator: '>=', value: { now: 'date', timeZone: 'Europe/Paris' } },
    ],
  },
});

type Where = { field: string; operator: string; value: unknown }[];
const lastWhere = () =>
  (baseCalls.options.at(-1) as { queryOptions?: { where?: Where } }).queryOptions?.where;

describe('asGuest', () => {
  beforeEach(() => {
    useCrudStore.setState({ collections: {} });
    baseCalls.options.length = 0;
    // 23:30 UTC on 31 December is already 1 January in Paris
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('adds the visitor filter, the read conditions resolved in their zone, after the list own clauses', () => {
    const own = { field: 'endsOn', operator: '<=', value: '2027-12-31' } as const;
    renderHook(() => useCrudList(notice, { asGuest: true, clientSort: null, queryOptions: { where: [own] } }));
    const where = lastWhere();
    expect(where?.[0]).toEqual(own);
    expect(where).toContainEqual({ field: 'startsOn', operator: '<=', value: '2027-01-01' });
    expect(where).toContainEqual({ field: 'endsOn', operator: '>=', value: '2027-01-01' });
    expect(where).toContainEqual(expect.objectContaining({ field: 'status', operator: 'not-in' }));
  });

  it('the card list takes the same filter', () => {
    renderHook(() => useCrudCardList(notice, { asGuest: true, clientSort: null }));
    expect(lastWhere()).toContainEqual({ field: 'startsOn', operator: '<=', value: '2027-01-01' });
  });

  it('keeps the same query across renders (one cache entry)', () => {
    const { rerender } = renderHook(() => useCrudList(notice, { asGuest: true, clientSort: null }));
    const first = (baseCalls.options.at(-1) as { queryOptions?: unknown }).queryOptions;
    vi.setSystemTime(new Date('2027-01-01T12:00:00Z'));
    rerender();
    expect((baseCalls.options.at(-1) as { queryOptions?: unknown }).queryOptions).toBe(first);
  });

  it('without asGuest the query is the list own', () => {
    renderHook(() => useCrudList(notice, { clientSort: null }));
    expect(lastWhere()).toBeUndefined();
  });

  it('refuses a collection name', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderHook(() => useCrudList('guest_notices', { asGuest: true }))).toThrow(/asGuest/);
  });
});
