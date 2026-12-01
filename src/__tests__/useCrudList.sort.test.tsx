// packages/features/crud/src/__tests__/useCrudList.sort.test.tsx

/**
 * @fileoverview Lists apply the sort picked in the filters bar
 * @description `useCrudList` / `useCrudCardList` order `processed` by the visitor's
 * choice (CrudStore, set by `EntityFilters`), over `clientSort` and `entity.defaultSort`;
 * `clientSort: null` keeps them off. `useCrudSort` reads newest first until a choice.
 *
 * @version 0.1.0
 * @since 0.3.11
 * @author AMBROISE PARK Consulting
 */

import { act, renderHook } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { defineEntity } from '@donotdev/core';

import { useCrudStore } from '../CrudStore';
import { useCrudSort } from '../hooks/useCrudSort';
import { useCrudCardList } from '../useCrudCardList';
import { useCrudList } from '../useCrudList';

const rows = [
  { id: 'a', name: 'Bravo', createdAt: '2026-01-02T00:00:00Z' },
  { id: 'b', name: 'Alpha', createdAt: '2026-03-01T00:00:00Z' },
  { id: 'c', name: 'Charlie', createdAt: '2026-02-01T00:00:00Z' },
];

const baseCalls = vi.hoisted(() => ({ options: [] as unknown[] }));

vi.mock('../useBaseCrudList', () => ({
  useBaseCrudList: (_entity: unknown, _schema: unknown, _pagination: unknown, options: unknown) => (baseCalls.options.push(options), {
    status: 'ready',
    data: { items: rows },
    items: rows,
    loading: false,
    fetching: false,
    error: null,
    mutate: async () => {},
    refresh: async () => {},
    isAvailable: true,
  }),
}));

const entity = defineEntity({
  name: 'SortList',
  collection: 'sort_list',
  defaultSort: { field: 'name', direction: 'desc' },
  fields: {
    name: { name: 'name', label: 'Name', type: 'text', visibility: 'guest', validation: {} },
  },
});

const plain = defineEntity({
  name: 'SortPlain',
  collection: 'sort_plain',
  fields: {
    name: { name: 'name', label: 'Name', type: 'text', visibility: 'guest', validation: {} },
  },
});

const ids = (items: { id: string }[]) => items.map((row) => row.id);

describe('sort picked in the filters bar', () => {
  beforeEach(() => {
    useCrudStore.setState({ collections: {} });
    baseCalls.options.length = 0;
  });

  const lastQuery = () =>
    (baseCalls.options.at(-1) as { queryOptions?: { orderBy?: unknown; limit?: number } }).queryOptions;

  it('the default sort goes to the query from the first render: entity.defaultSort, else newest first', () => {
    renderHook(() => useCrudCardList(entity, { queryOptions: { limit: 5 } }));
    expect(lastQuery()).toEqual({ limit: 5, orderBy: [{ field: 'name', direction: 'desc' }] });
    renderHook(() => useCrudCardList(plain));
    expect(lastQuery()).toEqual({ orderBy: [{ field: 'createdAt', direction: 'desc' }] });
  });

  it('a choice replaces the default in the query', () => {
    useCrudStore.getState().setSort('sort_list', { field: 'createdAt', direction: 'asc' });
    renderHook(() => useCrudList(entity));
    expect(lastQuery()).toEqual({ orderBy: [{ field: 'createdAt', direction: 'asc' }] });
  });

  it('a list with its own order keeps it until a pick; clientSort null and barSort false keep it always', () => {
    renderHook(() => useCrudCardList(plain, { clientSort: { field: 'name' } }));
    expect(lastQuery()).toBeUndefined();
    const ordered = { orderBy: [{ field: 'name', direction: 'asc' as const }] };
    renderHook(() => useCrudCardList(plain, { queryOptions: ordered }));
    expect(lastQuery()).toEqual(ordered);
    useCrudStore.getState().setSort('sort_plain', { field: 'createdAt', direction: 'desc' });
    renderHook(() => useCrudCardList(plain, { clientSort: null }));
    expect(lastQuery()).toBeUndefined();
    renderHook(() => useCrudList(plain, { barSort: false }));
    expect(lastQuery()).toBeUndefined();
  });

  it('useCrudSort: the default sort until a choice, then the choice', () => {
    const { result } = renderHook(() => useCrudSort({ collection: 'sort_list', entity }));
    expect(result.current.sort).toEqual({ field: 'name', direction: 'desc' });
    expect(result.current.chosen).toBeNull();
    const bare = renderHook(() => useCrudSort({ collection: 'sort_plain' }));
    expect(bare.result.current.sort).toEqual({ field: 'createdAt', direction: 'desc' });
    act(() => result.current.setSort({ field: 'name', direction: 'asc' }));
    expect(result.current.sort).toEqual({ field: 'name', direction: 'asc' });
    expect(result.current.chosen).toEqual({ field: 'name', direction: 'asc' });
  });

  it('without a choice the lists apply entity.defaultSort', () => {
    const { result } = renderHook(() => useCrudCardList(entity));
    expect(ids(result.current.processed)).toEqual(['c', 'a', 'b']);
  });

  it('a choice wins over entity.defaultSort and clientSort, in both hooks', () => {
    useCrudStore.getState().setSort('sort_list', { field: 'createdAt', direction: 'desc' });
    const card = renderHook(() =>
      useCrudCardList(entity, { clientSort: { field: 'name', direction: 'asc' } })
    );
    expect(ids(card.result.current.processed)).toEqual(['b', 'c', 'a']);
    const list = renderHook(() => useCrudList(entity));
    expect(ids(list.result.current.processed)).toEqual(['b', 'c', 'a']);
  });

  it('clientSort null keeps every sort off', () => {
    useCrudStore.getState().setSort('sort_list', { field: 'name', direction: 'asc' });
    const { result } = renderHook(() => useCrudCardList(entity, { clientSort: null }));
    expect(ids(result.current.processed)).toEqual(['a', 'b', 'c']);
  });
});
