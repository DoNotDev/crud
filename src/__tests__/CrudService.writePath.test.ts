/**
 * @fileoverview The path every single-row write shares
 * @description Regressions:
 * - the optimistic variants sent private fields unencrypted and skipped the access check;
 * - `add` cached the encrypted value instead of the readable one;
 * - with three writes to one row at once, the third did not wait for the second;
 * - a refused update put the row as it was before the write back in the cache, over a
 *   newer value;
 * - a draft was refused for a unique key drafts are exempt from (`skipForDrafts`).
 *
 * @version 0.1.0
 * @since 0.5.3
 * @author AMBROISE PARK Consulting
 */

import { QueryClient } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@donotdev/components', () => ({ toast: vi.fn() }));

vi.mock('@donotdev/core', async () => ({
  ...(await vi.importActual<Record<string, unknown>>('@donotdev/core')),
  generateUUID: () => 'uuid',
  getI18nInstance: () => ({ t: (key: string) => key }),
  handleError: (error: unknown) =>
    error instanceof Error ? error : new Error(String(error)),
  withTimeout: <T>(p: Promise<T>) => p,
}));

import { createSchemas, defineEntity } from '@donotdev/core';

import { runSerializedMutation } from '../CrudService.internal';
import { addImpl, updateImpl } from '../CrudService.mutations';
import {
  addOptimisticImpl,
  updateOptimisticImpl,
} from '../CrudService.optimistic';
import type { CrudServiceInternal } from '../types';

import { piiSecretEntity } from '@dndev/test-entities';

type Secret = { id?: string; secret: string; status?: string };

const COLLECTION = 'pii_secrets';
const GET_KEY = ['crud', COLLECTION, 'get', 's1'];
const schema = createSchemas(piiSecretEntity).create as never;

const mapPii = (
  row: Record<string, unknown>,
  fields: string[],
  change: (value: string) => string
) =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => [
      key,
      fields.includes(key) ? change(String(value)) : value,
    ])
  );

const security = {
  checkRateLimit: vi.fn(async () => {}),
  audit: vi.fn(),
  encryptPii: (row: Record<string, unknown>, fields: string[]) =>
    mapPii(row, fields, (value) => `enc:${value}`),
  decryptPii: (row: Record<string, unknown>, fields: string[]) =>
    mapPii(row, fields, (value) => value.replace(/^enc:/, '')),
};

let queryClient: QueryClient;
let storeState: Record<string, ReturnType<typeof vi.fn> | boolean>;

function makeService(adapter: unknown): CrudServiceInternal {
  return {
    adapter,
    security,
    store: { getState: () => storeState },
    currentUserId: null,
    _inflightMutations: new Map(),
    initialize: vi.fn(async () => {}),
    getQueryClient: () => queryClient,
    invalidateCollection: vi.fn(async () => {}),
  } as unknown as CrudServiceInternal;
}

function makeAdapter() {
  return {
    serverSideOnly: true,
    add: vi.fn(async (_collection: string, data: Record<string, unknown>) => ({
      id: 's1',
      data: { ...data, id: 's1' },
    })),
    update: vi.fn(
      async (_collection: string, id: string, data: Record<string, unknown>) => ({
        ...data,
        id,
      })
    ),
  };
}

beforeEach(() => {
  queryClient = new QueryClient();
  storeState = {
    hideSuccessToasts: true,
    addOptimistic: vi.fn(),
    confirmOptimistic: vi.fn(),
    rejectOptimistic: vi.fn(),
    updateOptimistic: vi.fn(),
    confirmUpdate: vi.fn(),
    rejectUpdate: vi.fn(),
    setLoading: vi.fn(),
    setError: vi.fn(),
  };
});

describe('private fields', () => {
  it.each([
    ['add', addImpl],
    ['addOptimistic', addOptimisticImpl],
  ])('%s sends them encrypted and caches them readable', async (_name, write) => {
    const adapter = makeAdapter();

    await write<never>(
      makeService(adapter),
      COLLECTION,
      { secret: 'hidden' } as never,
      schema
    );

    expect(adapter.add.mock.calls[0]?.[1]).toMatchObject({ secret: 'enc:hidden' });
    expect(queryClient.getQueryData(GET_KEY)).toMatchObject({ secret: 'hidden' });
  });

  it.each([
    ['update', updateImpl],
    ['updateOptimistic', updateOptimisticImpl],
  ])('%s sends them encrypted and caches them readable', async (_name, write) => {
    queryClient.setQueryData(GET_KEY, { id: 's1', secret: 'before', status: 'available' });
    const adapter = makeAdapter();

    await write<Secret>(makeService(adapter), COLLECTION, 's1', { secret: 'hidden' }, schema);

    expect(adapter.update.mock.calls[0]?.[2]).toEqual({ secret: 'enc:hidden' });
    expect(queryClient.getQueryData(GET_KEY)).toMatchObject({ secret: 'hidden' });
  });
});

describe('access check', () => {
  it('addOptimistic refuses a restricted collection on a direct adapter, nothing sent', async () => {
    const restricted = defineEntity({
      name: 'RestrictedNote',
      collection: 'restricted_notes',
      fields: {
        note: { name: 'note', label: 'note', type: 'text', visibility: 'admin' },
      },
    });
    const adapter = {
      ...makeAdapter(),
      serverSideOnly: false,
      caller: vi.fn(async () => ({ uid: 'a1', role: 'admin', tier: 'free', memberships: [] })),
    };

    await expect(
      addOptimisticImpl<{ id?: string; note: string }>(
        makeService(adapter),
        'restricted_notes',
        { note: 'x' },
        createSchemas(restricted).create as never
      )
    ).rejects.toThrow();
    expect(adapter.add).not.toHaveBeenCalled();
    expect(storeState.rejectOptimistic).toHaveBeenCalledWith('restricted_notes', 'temp_uuid');
  });
});

describe('writes to one row at once', () => {
  it('run one after the other, in call order, a failed one included', async () => {
    const self = makeService({});
    const log: string[] = [];
    const write = (name: string, fails = false) =>
      runSerializedMutation(self, COLLECTION, 's1', async () => {
        log.push(`${name} starts`);
        await new Promise((resolve) => setTimeout(resolve, 1));
        log.push(`${name} ends`);
        if (fails) throw new Error(name);
      });

    await Promise.allSettled([write('a'), write('b', true), write('c')]);

    expect(log).toEqual(['a starts', 'a ends', 'b starts', 'b ends', 'c starts', 'c ends']);
    expect(self._inflightMutations.size).toBe(0);
  });
});

describe('a refused update', () => {
  it('leaves the newer value the cache received meanwhile', async () => {
    queryClient.setQueryData(GET_KEY, { id: 's1', secret: 'before', status: 'available' });
    const newer = { id: 's1', secret: 'from another tab', status: 'available' };
    const adapter = {
      ...makeAdapter(),
      update: vi.fn(async () => {
        queryClient.setQueryData(GET_KEY, newer);
        throw new Error('refused');
      }),
    };

    await expect(
      updateImpl<Secret>(makeService(adapter), COLLECTION, 's1', { secret: 'mine' })
    ).rejects.toThrow('refused');

    expect(queryClient.getQueryData(GET_KEY)).toEqual(newer);
    expect(storeState.rejectUpdate).toHaveBeenCalledWith(COLLECTION, 's1');
  });
});

describe('unique keys read from the cache', () => {
  const entity = defineEntity({
    name: 'SlugPage',
    collection: 'slug_pages',
    uniqueKeys: [{ fields: ['slug'], skipForDrafts: true }],
    fields: {
      slug: { name: 'slug', label: 'slug', type: 'text', visibility: 'guest' },
    },
  });
  const pageSchema = createSchemas(entity).create as never;
  const add = (adapter: unknown, status: string) =>
    addImpl<{ slug: string; status: string }>(
      makeService(adapter),
      'slug_pages',
      { slug: 'Home', status },
      pageSchema
    );

  beforeEach(() => {
    queryClient.setQueryData(['crud', 'slug_pages', 'query', '{}'], {
      items: [{ id: 'p1', slug: 'home', status: 'available' }],
    });
  });

  it('refuse a published duplicate, whatever its case', async () => {
    const adapter = makeAdapter();
    await expect(add(adapter, 'available')).rejects.toThrow('Duplicate slug');
    expect(adapter.add).not.toHaveBeenCalled();
  });

  it('let a draft through a key with skipForDrafts', async () => {
    const adapter = makeAdapter();
    await add(adapter, 'draft');
    expect(adapter.add).toHaveBeenCalledTimes(1);
  });
});
