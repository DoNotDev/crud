/**
 * @fileoverview Server pages of useBaseCrudList: cursors and refresh
 *
 * @version 0.1.0
 * @since 0.5.3
 * @author AMBROISE PARK Consulting
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { QueryOptions } from '@donotdev/core';

const { fakeCrud, fakeService, reads } = vi.hoisted(() => {
  const reads: QueryOptions[] = [];
  const fakeService = {
    getListQueryOptions: (collection: string, options: QueryOptions) => ({
      queryKey: ['crud', collection, JSON.stringify(options)] as const,
      queryFn: async () => {
        reads.push(options);
        const items = Array.from({ length: options.limit ?? 0 }, (_, i) => ({
          id: `${options.startAfter ?? 'first'}-${i}`,
        }));
        return { items, total: 100, lastVisible: items.at(-1)?.id };
      },
      staleTime: Infinity,
    }),
  };
  const fakeCrud = {
    _collection: 'cars',
    _schemas: { get: {} },
    _cacheOptions: {},
    _scope: undefined,
    invalidate: async () => {},
    error: null,
  };
  return { fakeCrud, fakeService, reads };
});

vi.mock('../useCrud', () => ({
  useCrud: (arg: unknown) => (arg === 'status' ? 'ready' : fakeCrud),
  getCrudServiceInstance: () => fakeService,
  EMPTY_OPTIMISTIC: {},
}));

import { useBaseCrudList } from '../useBaseCrudList';

let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

const byName: QueryOptions = {
  orderBy: [{ field: 'name', direction: 'asc' }],
};
const byPrice: QueryOptions = {
  orderBy: [{ field: 'price', direction: 'asc' }],
};

const renderPages = (enabled = true) =>
  renderHook(
    ({ page, pageSize, queryOptions }) =>
      useBaseCrudList(
        'cars',
        'list',
        { mode: 'server', page, pageSize },
        { queryOptions, enabled }
      ),
    {
      wrapper,
      initialProps: { page: 1, pageSize: 2, queryOptions: byName },
    }
  );

beforeEach(() => {
  reads.length = 0;
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  fakeCrud.invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['crud', 'cars'] });
});

describe('useBaseCrudList server pages', () => {
  it('starts the next page after the last row of the one before', async () => {
    const { result, rerender } = renderPages();
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    rerender({ page: 2, pageSize: 2, queryOptions: byName });
    await waitFor(() => expect(reads).toHaveLength(2));
    expect(reads[1]).toMatchObject({ limit: 2, startAfter: 'first-1' });
  });

  it.each([
    ['sort', { page: 2, pageSize: 2, queryOptions: byPrice }, 4],
    ['page size', { page: 2, pageSize: 3, queryOptions: byName }, 6],
  ])(
    'another %s never reads after an old cursor',
    async (_what, next, limit) => {
      const { result, rerender } = renderPages();
      await waitFor(() => expect(result.current.items).toHaveLength(2));
      rerender(next);
      await waitFor(() => expect(reads).toHaveLength(2));
      expect(reads[1]?.startAfter).toBeUndefined();
      expect(reads[1]?.limit).toBe(limit);
    }
  );

  it('refresh reads the list once, enabled or not', async () => {
    const shown = renderPages();
    await waitFor(() => expect(shown.result.current.items).toHaveLength(2));
    await act(() => shown.result.current.refresh());
    expect(reads).toHaveLength(2);
    shown.unmount();

    reads.length = 0;
    queryClient.clear();
    const manual = renderPages(false);
    expect(reads).toHaveLength(0);
    await act(() => manual.result.current.refresh());
    expect(reads).toHaveLength(1);
  });
});
