// packages/features/crud/src/__tests__/CrudService.bulk.cache.test.ts

/**
 * @fileoverview A confirmed write patches every cached query of its collection
 * @description Regression tests (owner decision 2026-12-04 F1,
 * `docs/decisions/2026-12-04-crud-cache-ssot.html`): `bulk()` patches each confirmed
 * row into every cached query of the collection (lists `{ items, total }`, extension
 * reads as plain arrays, mounted or not) by the query's own filter and sort, before
 * its overlay is removed, without a refetch. Refused rows are reverted and refetched;
 * an unknown outcome is refetched. `updateListCaches` places a row only into the
 * queries whose filter it matches. Real QueryClient, real cache module, real CRUD rules.
 *
 * @version 0.1.0
 * @since 0.3.12
 * @author AMBROISE PARK Consulting
 */

import { productOfferEntity } from '@dndev/test-entities';
import { QueryClient } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@donotdev/components', () => ({ toast: vi.fn() }));

vi.mock('@donotdev/core', async () => ({
  // The CRUD rules run for real (core/schemas crud/).
  ...(await vi.importActual<Record<string, unknown>>('@donotdev/core')),
  generateUUID: () => 'uuid',
  getI18nInstance: () => ({ t: (key: string) => key }),
  handleError: (error: unknown) =>
    error instanceof Error ? error : new Error(String(error)),
  hasProvider: () => true,
  getProvider: vi.fn(),
  hasRestrictedVisibility: () => false,
  withTimeout: <T>(p: Promise<T>) => p,
  DEFAULT_CRUD_TIMEOUT: 30_000,
  DEFAULT_STATUS_VALUE: 'available',
}));

import type { BulkResult } from '@donotdev/core';

import { bulkImpl } from '../CrudService.bulk';
import {
  extensionQueryKey,
  listQueryKey,
  updateListCaches,
} from '../CrudService.cache';
import { CRUD_OPERATION } from '../types';
import type { CrudServiceInternal } from '../types';

type Row = Record<string, unknown> & { id: string };

const OFFERS = productOfferEntity.collection;
const o1: Row = { id: 'o1', productId: 'A', price: 10, status: 'available' };
const o2: Row = { id: 'o2', productId: 'B', price: 20, status: 'available' };
const byProduct = (productId: string) =>
  listQueryKey(OFFERS, {
    where: [{ field: 'productId', operator: '==', value: productId }],
  });
/** The product page's extension read (ids A and C), not mounted. */
const EXT_KEY = extensionQueryKey(OFFERS, 'productId', {}, ['A', 'C']);
const LIST_A = byProduct('A');
const LIST_B = byProduct('B');
const BY_PRICE = listQueryKey(OFFERS, {
  orderBy: [{ field: 'price', direction: 'asc' }],
});

let queryClient: QueryClient;

function makeStore() {
  return {
    setLoading: vi.fn(),
    setError: vi.fn(),
    addOptimistic: vi.fn(),
    confirmOptimistic: vi.fn(),
    rejectOptimistic: vi.fn(),
    updateOptimistic: vi.fn(),
    confirmUpdate: vi.fn(),
    rejectUpdate: vi.fn(),
    deleteOptimistic: vi.fn(),
    confirmDelete: vi.fn(),
    rejectDelete: vi.fn(),
  };
}

function makeService(
  bulk: (collection: string, ops: unknown) => Promise<BulkResult>
) {
  const store = makeStore();
  const service = {
    adapter: {
      bulk: vi.fn(bulk),
      // The stored row the update rules check a patch against (no document cache).
      get: vi.fn(
        async (_collection: string, id: string) =>
          [o1, o2].find((row) => row.id === id) ?? null
      ),
      serverSideOnly: false,
      dbLevelSecurity: true,
    },
    store: { getState: () => store },
    security: null,
    currentUserId: 'admin-1',
    _inflightMutations: new Map(),
    initialize: vi.fn(async () => {}),
    getQueryClient: () => queryClient,
    invalidateCollection: vi.fn(async () => {}),
  };
  return {
    service: service as unknown as CrudServiceInternal,
    store,
    spy: service,
  };
}

const items = (key: readonly unknown[]) =>
  queryClient.getQueryData<{ items: Row[]; total?: number }>(key);

beforeEach(() => {
  queryClient = new QueryClient();
  queryClient.setQueryData(EXT_KEY, [o1]);
  queryClient.setQueryData(LIST_A, { items: [o1], total: 1 });
  queryClient.setQueryData(LIST_B, { items: [o2], total: 1 });
  queryClient.setQueryData(BY_PRICE, { items: [o1, o2], total: 2 });
});

describe('bulk() patches confirmed rows into every cached query', () => {
  it('an update reaches an unmounted extension read and a filtered list before its overlay goes; no refetch', async () => {
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const { service, store, spy } = makeService(async () => ({
      insertedIds: [],
      updatedIds: ['o1'],
      deletedIds: [],
      failed: [],
    }));
    // Overlay removed only once the caches hold the new row: no flash of the old one.
    store.confirmUpdate.mockImplementation(() => {
      expect(queryClient.getQueryData<Row[]>(EXT_KEY)?.[0]).toMatchObject({
        price: 12,
      });
    });

    await bulkImpl(
      service,
      OFFERS,
      { updates: [{ id: 'o1', patch: { price: 12 } }] },
      {}
    );

    expect(store.confirmUpdate).toHaveBeenCalledWith(OFFERS, 'o1');
    expect(queryClient.getQueryData<Row[]>(EXT_KEY)).toEqual([
      expect.objectContaining({ id: 'o1', productId: 'A', price: 12 }),
    ]);
    expect(items(LIST_A)).toEqual({
      items: [expect.objectContaining({ id: 'o1', price: 12 })],
      total: 1,
    });
    expect(items(LIST_B)).toEqual({ items: [o2], total: 1 });
    expect(invalidate).not.toHaveBeenCalled();
    expect(spy.invalidateCollection).not.toHaveBeenCalled();
  });

  it('an insert lands only in the queries whose filter it matches, under its server id, total +1, at its sort position', async () => {
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const { service, store, spy } = makeService(async () => ({
      insertedIds: ['o3'],
      updatedIds: [],
      deletedIds: [],
      failed: [],
    }));

    await bulkImpl(
      service,
      OFFERS,
      { inserts: [{ productId: 'A', price: 15 }] },
      {}
    );

    const o3 = expect.objectContaining({ id: 'o3', productId: 'A', price: 15 });
    expect(items(LIST_A)).toEqual({ items: [o1, o3], total: 2 });
    expect(items(LIST_B)).toEqual({ items: [o2], total: 1 });
    expect(queryClient.getQueryData(EXT_KEY)).toEqual([o1, o3]);
    expect(items(BY_PRICE)).toEqual({ items: [o1, o3, o2], total: 3 });
    expect(store.confirmOptimistic).toHaveBeenCalledWith(
      OFFERS,
      'temp_uuid',
      'o3',
      expect.objectContaining({ id: 'o3' })
    );
    const cachedIds = queryClient
      .getQueriesData({ queryKey: ['crud', OFFERS] })
      .flatMap(([, data]) =>
        Array.isArray(data)
          ? data
          : ((data as { items?: Row[] } | undefined)?.items ?? [])
      )
      .map((row) => (row as Row).id);
    expect(cachedIds.some((id) => id.startsWith('temp_'))).toBe(false);
    expect(invalidate).not.toHaveBeenCalled();
    expect(spy.invalidateCollection).not.toHaveBeenCalled();
  });

  it('a delete leaves every query, total −1; no refetch', async () => {
    const { service, store, spy } = makeService(async () => ({
      insertedIds: [],
      updatedIds: [],
      deletedIds: ['o1'],
      failed: [],
    }));

    await bulkImpl(service, OFFERS, { deletes: ['o1'] }, {});

    expect(items(LIST_A)).toEqual({ items: [], total: 0 });
    expect(queryClient.getQueryData(EXT_KEY)).toEqual([]);
    expect(items(BY_PRICE)).toEqual({ items: [o2], total: 1 });
    expect(store.confirmDelete).toHaveBeenCalledWith(OFFERS, 'o1');
    expect(spy.invalidateCollection).not.toHaveBeenCalled();
  });

  it('a refused row is reverted, without a refetch; the written row is patched', async () => {
    const { service, store, spy } = makeService(async () => ({
      insertedIds: [],
      updatedIds: ['o1'],
      deletedIds: [],
      failed: [{ op: 'update', id: 'o2', error: 'denied' }],
    }));

    await bulkImpl(
      service,
      OFFERS,
      {
        updates: [
          { id: 'o1', patch: { price: 12 } },
          { id: 'o2', patch: { price: 99 } },
        ],
      },
      {}
    );

    expect(items(LIST_A)?.items[0]).toMatchObject({ price: 12 });
    expect(items(LIST_B)).toEqual({ items: [o2], total: 1 });
    expect(store.rejectUpdate).toHaveBeenCalledWith(OFFERS, 'o2');
    expect(store.confirmUpdate).not.toHaveBeenCalledWith(OFFERS, 'o2');
    expect(spy.invalidateCollection).not.toHaveBeenCalled();
  });

  it('an unknown outcome leaves the caches as they were and refetches', async () => {
    const { service, store, spy } = makeService(async () => {
      throw new Error('Failed to fetch');
    });

    await expect(
      bulkImpl(
        service,
        OFFERS,
        { updates: [{ id: 'o1', patch: { price: 12 } }] },
        {}
      )
    ).rejects.toThrow('Failed to fetch');

    expect(queryClient.getQueryData(EXT_KEY)).toEqual([o1]);
    expect(items(LIST_A)).toEqual({ items: [o1], total: 1 });
    expect(store.rejectUpdate).toHaveBeenCalledWith(OFFERS, 'o1');
    expect(spy.invalidateCollection).toHaveBeenCalledTimes(1);
  });
});

describe('updateListCaches places a row by each query filter', () => {
  const { service } = makeService(async () => ({
    insertedIds: [],
    updatedIds: [],
    deletedIds: [],
    failed: [],
  }));

  it('ADD is not appended to a list whose where it does not match', () => {
    const o3: Row = {
      id: 'o3',
      productId: 'A',
      price: 30,
      status: 'available',
    };
    updateListCaches(service, OFFERS, 'o3', o3, CRUD_OPERATION.ADD);

    expect(items(LIST_A)).toEqual({ items: [o1, o3], total: 2 });
    expect(items(LIST_B)).toEqual({ items: [o2], total: 1 });
    expect(items(BY_PRICE)).toEqual({ items: [o1, o2, o3], total: 3 });
  });

  it('UPDATE moving a row to another filter value leaves one list and joins the other', () => {
    updateListCaches(
      service,
      OFFERS,
      'o1',
      { productId: 'B' },
      CRUD_OPERATION.UPDATE
    );

    expect(items(LIST_A)).toEqual({ items: [], total: 0 });
    expect(items(LIST_B)).toEqual({
      items: [o2, { ...o1, productId: 'B' }],
      total: 2,
    });
    expect(queryClient.getQueryData(EXT_KEY)).toEqual([]);
  });

  it('a filter it cannot evaluate refetches that query only', () => {
    const NESTED = listQueryKey(OFFERS, {
      where: [{ field: 'meta.kind', operator: '==', value: 'x' }],
    });
    queryClient.setQueryData(NESTED, { items: [], total: 0 });
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    const o3: Row = {
      id: 'o3',
      productId: 'A',
      price: 30,
      status: 'available',
    };

    updateListCaches(service, OFFERS, 'o3', o3, CRUD_OPERATION.ADD);

    expect(items(NESTED)).toEqual({ items: [], total: 0 });
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: NESTED, exact: true });
  });
});

describe('updateListCaches on a page of a longer result: never a refetch', () => {
  const { service } = makeService(async () => ({
    insertedIds: [],
    updatedIds: [],
    deletedIds: [],
    failed: [],
  }));
  const row = (id: string, price: number): Row => ({
    id,
    productId: 'A',
    price,
    status: 'available',
  });
  /** First page of product A's offers, 2 rows by price, more after it. */
  const PAGE = listQueryKey(OFFERS, {
    where: [{ field: 'productId', operator: '==', value: 'A' }],
    orderBy: [{ field: 'price', direction: 'asc' }],
    limit: 2,
  });
  const p10 = row('p10', 10);
  const p20 = row('p20', 20);

  beforeEach(() => {
    queryClient.setQueryData(PAGE, {
      items: [p10, p20],
      total: 5,
      hasMore: true,
    });
  });

  it('an add whose place is on the page goes in; the full page drops its last row; total +1', () => {
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    updateListCaches(
      service,
      OFFERS,
      'p15',
      row('p15', 15),
      CRUD_OPERATION.ADD
    );

    expect(items(PAGE)).toEqual({
      items: [p10, row('p15', 15)],
      total: 6,
      hasMore: true,
    });
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('an add whose place is after the page leaves its rows; total +1', () => {
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
    updateListCaches(
      service,
      OFFERS,
      'p90',
      row('p90', 90),
      CRUD_OPERATION.ADD
    );

    expect(items(PAGE)).toEqual({ items: [p10, p20], total: 6, hasMore: true });
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('a page without orderBy keeps its rows (backend order); total +1', () => {
    const UNSORTED = listQueryKey(OFFERS, { limit: 1 });
    queryClient.setQueryData(UNSORTED, {
      items: [o1],
      total: 2,
      hasMore: true,
    });
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    updateListCaches(service, OFFERS, 'o3', row('o3', 30), CRUD_OPERATION.ADD);

    expect(items(UNSORTED)).toEqual({ items: [o1], total: 3, hasMore: true });
    expect(items(LIST_A)).toEqual({ items: [o1, row('o3', 30)], total: 2 });
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('a row of another page that leaves the filter moves only total (−1); a delete too', () => {
    queryClient.setQueryData(['crud', OFFERS, 'get', 'p90'], row('p90', 90));
    queryClient.setQueryData(['crud', OFFERS, 'get', 'p95'], row('p95', 95));

    updateListCaches(
      service,
      OFFERS,
      'p90',
      { productId: 'Z' },
      CRUD_OPERATION.UPDATE
    );
    expect(items(PAGE)).toEqual({ items: [p10, p20], total: 4, hasMore: true });

    updateListCaches(service, OFFERS, 'p95', null, CRUD_OPERATION.DELETE);
    expect(items(PAGE)).toEqual({ items: [p10, p20], total: 3, hasMore: true });
  });

  it('an update moving a row of another page onto this one places it, total unchanged', () => {
    queryClient.setQueryData(['crud', OFFERS, 'get', 'p90'], row('p90', 90));

    updateListCaches(
      service,
      OFFERS,
      'p90',
      { price: 5 },
      CRUD_OPERATION.UPDATE
    );

    expect(items(PAGE)).toEqual({
      items: [row('p90', 5), p10],
      total: 5,
      hasMore: true,
    });
  });

  it('an update moving a loaded row past the page takes it off, total unchanged', () => {
    updateListCaches(
      service,
      OFFERS,
      'p10',
      { price: 99 },
      CRUD_OPERATION.UPDATE
    );

    expect(items(PAGE)).toEqual({ items: [p20], total: 5, hasMore: true });
  });
});
