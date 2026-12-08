import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import * as v from 'valibot';
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Rule: a view is a report. It loads each time it is shown, reloads after a confirmed
// write made while shown, is never kept across visits and never shares the CRUD cache key.

// The real CrudService reads through a fake adapter (the configured `crud` provider):
// the report flag must reach `adapter.query`.
const { readSpy, adapter } = vi.hoisted(() => {
  const readSpy = vi.fn(async () => ({ items: [{ id: 'r1' }], total: 1 }));
  const adapter = { dbLevelSecurity: true, query: readSpy };
  return { readSpy, adapter };
});

vi.mock('@donotdev/core', async (orig) => ({
  ...(await orig<object>()),
  useFeatureConsent: () => true,
  hasProvider: (name: string) => name === 'crud',
  getProvider: () => adapter,
}));

import { useCrudStore } from '../../CrudStore';
import { useReport } from '../useReport';

type ReportSchema = Parameters<typeof useReport>[1]['schema'];
/** A view's read schema (an object schema: its field names are the columns read). */
const viewSchema = (entries: v.ObjectEntries) =>
  Object.assign(v.object(entries), { metadata: {} }) as unknown as ReportSchema;
const schema = viewSchema({ product_id: v.string(), available: v.number() });

const queryClient = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client: queryClient }, children);

describe('useReport', () => {
  beforeEach(() => {
    readSpy.mockClear();
    queryClient.clear();
  });

  it('loads the view on mount', async () => {
    const { result } = renderHook(() => useReport('sales_view', { schema }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.rows).toEqual([{ id: 'r1' }]));
    expect(result.current.loading).toBe(false);
    expect(readSpy).toHaveBeenCalledTimes(1);
  });

  it('reloads on every mount (nothing kept across visits)', async () => {
    const first = renderHook(() => useReport('sales_view', { schema }), {
      wrapper,
    });
    await waitFor(() => expect(first.result.current.rows).toHaveLength(1));
    first.unmount();
    const second = renderHook(() => useReport('sales_view', { schema }), {
      wrapper,
    });
    await waitFor(() => expect(second.result.current.rows).toHaveLength(1));
    expect(readSpy).toHaveBeenCalledTimes(2);
  });

  it('reloads after a confirmed write while mounted', async () => {
    const { result } = renderHook(
      () => useReport('sales_view', { schema }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.rows).toHaveLength(1));
    expect(readSpy).toHaveBeenCalledTimes(1);

    act(() => useCrudStore.getState().confirmUpdate('sales', 'x'));
    await waitFor(() => expect(readSpy).toHaveBeenCalledTimes(2));
  });

  it('refresh reloads the view', async () => {
    const { result } = renderHook(() => useReport('sales_view', { schema }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.rows).toHaveLength(1));
    await act(() => result.current.refresh());
    expect(readSpy).toHaveBeenCalledTimes(2);
  });

  it('never uses the CRUD cache key', async () => {
    const { result } = renderHook(() => useReport('sales_view', { schema }), {
      wrapper,
    });
    await waitFor(() => expect(result.current.rows).toHaveLength(1));
    const keys = queryClient.getQueryCache().getAll().map((q) => q.queryKey);
    expect(keys).toHaveLength(1);
    expect(keys[0][0]).toBe('report');
    expect(keys.some((k) => k[0] === 'crud')).toBe(false);
  });

  it('reads through the real CrudService as a report: `report: true` reaches adapter.query', async () => {
    const queryOptions = { where: [{ field: 'zone', operator: '==' as const, value: 'A' }] };
    const { result } = renderHook(
      () => useReport('stock_availability', { schema, queryOptions }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.rows).toHaveLength(1));
    expect(readSpy).toHaveBeenCalledWith(
      'stock_availability',
      queryOptions,
      schema,
      'list',
      { report: true }
    );
  });

  it('the same view and filters read with other columns are separate entries', async () => {
    const queryOptions = { where: [{ field: 'zone', operator: '==' as const, value: 'A' }] };
    const other = viewSchema({ product_id: v.string(), on_hand: v.number() });
    const { result } = renderHook(
      () => ({
        stock: useReport('stock_availability', { schema, queryOptions }),
        onHand: useReport('stock_availability', { schema: other, queryOptions }),
      }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.onHand.rows).toHaveLength(1));
    const keys = queryClient.getQueryCache().getAll().map((q) => q.queryKey);
    expect(keys).toHaveLength(2);
    expect(keys.map((k) => k[2]).sort()).toEqual(['available,product_id', 'on_hand,product_id']);
    expect(readSpy).toHaveBeenCalledTimes(2);
    // `['report', view]` still prefixes both (invalidation by view).
    expect(
      queryClient.getQueryCache().findAll({ queryKey: ['report', 'stock_availability'] })
    ).toHaveLength(2);
  });
});
