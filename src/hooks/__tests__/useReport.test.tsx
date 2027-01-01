import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import * as v from 'valibot';
import { describe, it, expect, vi, beforeEach } from 'vitest';


const { readSpy, adapter } = vi.hoisted(() => {
  /** A read's answer. */
  type Page = { items: Record<string, unknown>[]; total?: number; hasMore?: boolean; lastVisible?: string | null };
  const readSpy = vi.fn(async (..._args: unknown[]): Promise<Page> => ({ items: [{ id: 'r1' }], total: 1 }));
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
import { AUTO_CLIENT_LIMIT } from '../../utils/cursorPages';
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
      { ...queryOptions, limit: AUTO_CLIENT_LIMIT },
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
    expect(
      queryClient.getQueryCache().findAll({ queryKey: ['report', 'stock_availability'] })
    ).toHaveLength(2);
  });

  describe('pages: the CRUD lists\' modes (`pagination`, `page`, `pageSize`)', () => {
    const orderBy = [{ field: 'day', direction: 'desc' as const }];
    /** `n` rows of days `from` down. */
    const days = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ day: `d${from - i}` }));
    /** The query options of each read. */
    const reads = () => readSpy.mock.calls.map((call) => call[1]);

    it("'client': the whole view, no limit, every row", async () => {
      readSpy.mockResolvedValueOnce({ items: days(90, 3) });
      const { result } = renderHook(
        () => useReport('daily', { schema, queryOptions: { orderBy }, pagination: 'client' }),
        { wrapper }
      );
      await waitFor(() => expect(result.current.rows).toEqual(days(90, 3)));
      expect(reads()).toEqual([{ orderBy }]);
      expect(result.current.effectiveMode).toBe('client');
      expect(result.current.total).toBe(3);
    });

    it("'auto' (default, as the lists): one read of up to AUTO_CLIENT_LIMIT rows, every row (the DataTable pages them)", async () => {
      readSpy.mockResolvedValueOnce({ items: days(90, 3), hasMore: false, lastVisible: 'd88' });
      const { result } = renderHook(() => useReport('daily', { schema, queryOptions: { orderBy }, pageSize: 2 }), {
        wrapper,
      });
      await waitFor(() => expect(result.current.rows).toEqual(days(90, 3)));
      expect(reads()).toEqual([{ orderBy, limit: AUTO_CLIENT_LIMIT }]);
      expect(result.current.effectiveMode).toBe('client');
    });

    it("'auto' under AUTO_CLIENT_LIMIT rows needs no orderBy (as today)", async () => {
      readSpy.mockResolvedValueOnce({ items: days(90, 3), hasMore: false });
      const { result } = renderHook(() => useReport('daily', { schema }), { wrapper });
      await waitFor(() => expect(result.current.rows).toEqual(days(90, 3)));
      expect(reads()).toEqual([{ limit: AUTO_CLIENT_LIMIT }]);
    });

    it("'auto': a read with more rows (hasMore) switches to server pages, page 1 read by cursor with the count", async () => {
      readSpy.mockResolvedValueOnce({ items: days(90, 3), hasMore: true, lastVisible: 'd88' });
      readSpy.mockResolvedValueOnce({ items: days(90, 2), total: 5000, lastVisible: 'd89' });
      const { result } = renderHook(
        () => useReport('daily', { schema, queryOptions: { orderBy }, pagination: 'auto', pageSize: 2 }),
        { wrapper }
      );
      await waitFor(() => expect(result.current.effectiveMode).toBe('server'));
      await waitFor(() => expect(result.current.rows).toEqual(days(90, 2)));
      expect(reads()[0]).toEqual({ orderBy, limit: AUTO_CLIENT_LIMIT });
      expect(reads()[1]).toEqual({ orderBy, limit: 2, count: true });
      expect(result.current.total).toBe(5000);
    });

    it("'server': page 1, then page 2 after the cursor ending page 1", async () => {
      readSpy.mockResolvedValueOnce({ items: days(90, 2), total: 5, lastVisible: 'd89' });
      readSpy.mockResolvedValueOnce({ items: days(88, 2), total: 5, lastVisible: 'd87' });
      const { result, rerender } = renderHook(
        ({ page }) => useReport('daily', { schema, queryOptions: { orderBy }, pagination: 'server', page, pageSize: 2 }),
        { wrapper, initialProps: { page: 1 } }
      );
      await waitFor(() => expect(result.current.rows).toEqual(days(90, 2)));
      expect(result.current.total).toBe(5);
      rerender({ page: 2 });
      expect(result.current.loading).toBe(true);
      await waitFor(() => expect(result.current.rows).toEqual(days(88, 2)));
      expect(reads()).toEqual([
        { orderBy, limit: 2, count: true },
        { orderBy, limit: 2, startAfter: 'd89', count: true },
      ]);
    });

    it("'server': a jump past the next page reads the pages between after the last cursor, the last one shown", async () => {
      readSpy.mockResolvedValueOnce({ items: days(90, 2), total: 9, lastVisible: 'd89' });
      readSpy.mockResolvedValueOnce({ items: days(88, 4), total: 9, lastVisible: 'd85' });
      const { result, rerender } = renderHook(
        ({ page }) => useReport('daily', { schema, queryOptions: { orderBy }, pagination: 'server', page, pageSize: 2 }),
        { wrapper, initialProps: { page: 1 } }
      );
      await waitFor(() => expect(result.current.rows).toHaveLength(2));
      rerender({ page: 3 });
      await waitFor(() => expect(result.current.rows).toEqual(days(86, 2)));
      expect(reads()[1]).toEqual({ orderBy, limit: 4, startAfter: 'd89', count: true });
    });

    it("'server': other query options start again from page 1", async () => {
      readSpy.mockResolvedValueOnce({ items: days(90, 4), total: 4, lastVisible: 'd87' });
      readSpy.mockResolvedValueOnce({ items: days(90, 2), total: 4, lastVisible: 'd89' });
      const { result, rerender } = renderHook(
        ({ page, zone }) =>
          useReport('daily', {
            schema,
            queryOptions: { orderBy, where: [{ field: 'zone', operator: '==', value: zone }] },
            pagination: 'server',
            page,
            pageSize: 2,
          }),
        { wrapper, initialProps: { page: 2, zone: 'A' } }
      );
      await waitFor(() => expect(result.current.rows).toEqual(days(88, 2)));
      expect(reads()[0]).toEqual({ orderBy, where: [{ field: 'zone', operator: '==', value: 'A' }], limit: 4, count: true });
      rerender({ page: 1, zone: 'B' });
      await waitFor(() => expect(readSpy).toHaveBeenCalledTimes(2));
      expect(reads()[1]).toEqual({ orderBy, where: [{ field: 'zone', operator: '==', value: 'B' }], limit: 2, count: true });
    });

    it("'server': another page size forgets the cursors of the old one", async () => {
      readSpy.mockResolvedValueOnce({ items: days(90, 2), total: 9, lastVisible: 'd89' });
      readSpy.mockResolvedValueOnce({ items: days(90, 6), total: 9, lastVisible: 'd85' });
      const { result, rerender } = renderHook(
        ({ page, pageSize }) =>
          useReport('daily', { schema, queryOptions: { orderBy }, pagination: 'server', page, pageSize }),
        { wrapper, initialProps: { page: 1, pageSize: 2 } }
      );
      await waitFor(() => expect(result.current.rows).toHaveLength(2));
      rerender({ page: 2, pageSize: 3 });
      await waitFor(() => expect(result.current.rows).toEqual(days(87, 3)));
      expect(reads()[1]).toEqual({ orderBy, limit: 6, count: true });
    });

    it('refuses server pages without an orderBy (a view has no key to page on)', () => {
      expect(() =>
        renderHook(() => useReport('daily', { schema, pagination: 'server', pageSize: 2 }), { wrapper })
      ).toThrow(/server pages need queryOptions.orderBy/);
    });
  });
});
