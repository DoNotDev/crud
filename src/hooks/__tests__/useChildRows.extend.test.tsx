// packages/features/crud/src/hooks/__tests__/useChildRows.extend.test.tsx

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { productCostEntity as secretEntity, productEntity, productOfferEntity as offerEntity } from '@dndev/test-entities';

import { useEntityForm } from '../../forms/hooks/useEntityForm';
import { useFormStore } from '../../stores';
import { useChildRows } from '../useChildRows';
import { callerAs } from '../../__tests__/fixtures/callers';

// 1:1 extensions (`extend`): a record split across two tables read, edited and
// saved as one, in useChildRows and useEntityForm.

type Ops = {
  inserts?: Array<Record<string, unknown>>;
  updates?: Array<{ id: string; patch: Record<string, unknown> }>;
  deletes?: string[];
};

const { list, service } = vi.hoisted(() => ({
  list: { items: [] as Array<Record<string, unknown> & { id: string }> },
  service: {
    offers: [] as Array<Record<string, unknown> & { id: string }>,
    query: vi.fn(),
    // A server: every row written, inserts get server ids (`srv-1`, ...).
    bulk: vi.fn(async (_collection: string, ops: Ops, _schemas?: unknown, _options?: unknown) => ({
      insertedIds: (ops.inserts ?? []).map((_row, index) => `srv-${index + 1}`),
      updatedIds: (ops.updates ?? []).map((update) => update.id),
      deletedIds: ops.deletes ?? [],
      failed: [] as Array<{ op: string; id?: string; index?: number; error: string }>,
    })),
    invalidateCollection: vi.fn(async () => {}),
  },
}));

vi.mock('@donotdev/components', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@donotdev/components')>()),
  toast: vi.fn(),
}));
vi.mock('../../useCrudList', () => ({
  useCrudList: (_collection: string, options: { queryOptions?: unknown }) => {
    listOptions.push(options.queryOptions);
    return {
      items: list.items,
      data: { items: list.items },
      loading: false,
      error: null,
      refresh: async () => {},
    };
  },
}));
vi.mock('../../useCrud', () => ({
  EMPTY_OPTIMISTIC: {},
  getCrudServiceInstance: () => service,
}));

const listOptions: unknown[] = [];

const extend = {
  offer: { entity: offerEntity, field: 'productId' },
  secret: { entity: secretEntity, field: 'productId' },
};

const PRODUCTS = [
  { id: 'p1', name: 'Toner', status: 'available' },
  { id: 'p2', name: 'Cream', status: 'available' },
];

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client }, children);

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  list.items = PRODUCTS;
  listOptions.length = 0;
  service.offers = [{ id: 'o1', productId: 'p1', price: 10, status: 'available' }];
  service.query.mockReset();
  service.query.mockImplementation(async (_collection: string, options: { where: Array<{ value: string[] }> }) => ({
    items: service.offers.filter((offer) => options.where[0]!.value.includes(String(offer.productId))),
  }));
  service.bulk.mockClear();
  useFormStore.setState({ drafts: {}, forms: {}, openRecords: [], childEdits: {}, childWriters: {}, childDrafts: {} });
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  client.clear();
  localStorage.clear();
});

describe('useChildRows extend', () => {
  it('lists every record without a parent and merges extensions (one batched read)', async () => {
    const { result } = renderHook(() => useChildRows(productEntity, undefined, { caller: callerAs('admin'), extend }), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(listOptions[0]).toBeUndefined(); // no parent: no where
    expect(result.current.joined).toBe(false);
    expect(service.query).toHaveBeenCalledOnce();
    expect(service.query.mock.calls[0]![1]).toMatchObject({
      where: [{ field: 'productId', operator: 'in', value: ['p1', 'p2'] }],
    });
    expect(result.current.items[0]).toMatchObject({ offer: { id: 'o1', price: 10 }, 'offer.price': 10 });
    expect(result.current.items[1]).toMatchObject({ offer: null });
    // No read access to the secret extension: no fields, no read, no error.
    expect(result.current.extensionFields.map((field) => field.name)).toEqual(['offer.price']);
    expect(result.current.items[0]).not.toHaveProperty('secret');
    expect(result.current.error).toBeNull();
  });

  it('chunks the extension read where the adapter limits `in`', async () => {
    list.items = Array.from({ length: 35 }, (_, i) => ({ id: `p${i}`, name: `P${i}` }));
    const { result } = renderHook(() => useChildRows(productEntity, undefined, { caller: callerAs('admin'), extend }), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(service.query.mock.calls.map((call) => (call[1] as { where: Array<{ value: string[] }> }).where[0]!.value.length)).toEqual([30, 5]);
  });

  it('edits extension fields as key.field and writes update or insert on save', async () => {
    const { result } = renderHook(() => useChildRows(productEntity, undefined, { caller: callerAs('admin'), extend }), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.update('p1', { 'offer.price': 12 });
      result.current.update('p2', { 'offer.price': 4 });
    });
    expect(result.current.items[0]).toMatchObject({ offer: { price: 12 }, 'offer.price': 12 });
    expect(() => result.current.update('p1', { 'secret.cost': 1 })).toThrow(/not writable/);
    await act(async () => { await result.current.save(); });
    // No product field changed: only the extension's write.
    expect(service.bulk).toHaveBeenCalledOnce();
    expect(service.bulk.mock.calls[0]![0]).toBe('product_offers');
    expect(service.bulk.mock.calls[0]![1]).toEqual({
      updates: [{ id: 'o1', patch: { price: 12 } }],
      inserts: [expect.objectContaining({ productId: 'p2', price: 4 })],
    });
    expect(service.bulk.mock.calls[0]![1].inserts![0]).not.toHaveProperty('id');
    expect(result.current.hasEdits).toBe(false);
  });

  it('a refused extension keeps its edits and its cell is marked; the other rows are saved', async () => {
    service.bulk.mockImplementationOnce(async (_collection: string, ops: Ops) => ({
      insertedIds: (ops.inserts ?? []).map((_row, index) => `srv-${index + 1}`),
      updatedIds: [],
      deletedIds: [],
      failed: [{ op: 'update', id: 'o1', error: 'raw backend text' }],
    }));
    const { result } = renderHook(() => useChildRows(productEntity, undefined, { caller: callerAs('admin'), extend }), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    act(() => {
      result.current.update('p1', { 'offer.price': 12 });
      result.current.update('p2', { 'offer.price': 4 });
    });
    let outcome: unknown;
    await act(async () => { outcome = await result.current.save(); });
    expect(outcome).toEqual({ saved: 1, refused: 1, skipped: 0 });
    expect(result.current.edits.changes).toEqual({ p1: { 'offer.price': 12 } });
    expect(result.current.errors['p1']!['offer.price']).toContain('form.saveFailed');
    expect(JSON.stringify(result.current.errors)).not.toContain('raw backend text');
  });
});

describe('useEntityForm extend', () => {
  const mountForm = (record: { id: string; name: string } | null) =>
    renderHook(() => useEntityForm(productEntity, {
      formId: 'product',
      operation: record ? 'edit' : 'create',
      ...(record && { defaultValues: record }),
      caller: callerAs('admin'),
      successPath: null,
      extend,
    }), { wrapper });

  it('adds the extension fields, prefixed, with the stored values', async () => {
    const { result } = mountForm({ id: 'p1', name: 'Toner' });
    await waitFor(() => expect(result.current.getValues()).toMatchObject({ offer: { price: 10 } }));
    const names = result.current.fields.map((field) => field.name);
    expect(names).toContain('offer.price');
    expect(names).not.toContain('offer.productId');
    expect(names.some((name) => name.startsWith('secret.'))).toBe(false);
  });

  it('default writer: the record update, then the extension update', async () => {
    const { result } = mountForm({ id: 'p1', name: 'Toner' });
    await waitFor(() => expect(result.current.getValues()).toMatchObject({ offer: { price: 10 } }));
    act(() => { result.current.setValue('offer.price' as never, 15 as never); });
    await act(async () => { await result.current.handleSubmit()(); });
    expect(service.bulk.mock.calls.map(([collection]) => collection)).toEqual(['products', 'product_offers']);
    expect(service.bulk.mock.calls[0]![1]).toMatchObject({ updates: [{ id: 'p1', patch: { name: 'Toner' } }] });
    expect(service.bulk.mock.calls[1]![1]).toMatchObject({ updates: [{ id: 'o1', patch: { price: 15 } }] });
  });

  it('inserts a missing extension; on create linked to the id the server assigned', async () => {
    const edit = mountForm({ id: 'p2', name: 'Cream' });
    await waitFor(() => expect(edit.result.current.getValues()).toHaveProperty('offer'));
    act(() => { edit.result.current.setValue('offer.price' as never, 7 as never); });
    await act(async () => { await edit.result.current.handleSubmit()(); });
    expect(service.bulk.mock.calls[1]!.slice(0, 2)).toMatchObject(['product_offers', { inserts: [{ productId: 'p2', price: 7 }] }]);
    edit.unmount();
    service.bulk.mockClear();

    const create = mountForm(null);
    act(() => {
      create.result.current.setValue('name' as never, 'Serum' as never);
      create.result.current.setValue('offer.price' as never, 3 as never);
    });
    let written: unknown;
    await act(async () => { written = await create.result.current.handleSubmit()(); });
    expect(service.bulk.mock.calls[0]![0]).toBe('products');
    expect(service.bulk.mock.calls[0]![1].inserts![0]).not.toHaveProperty('id');
    expect(service.bulk.mock.calls[1]!.slice(0, 2)).toMatchObject(['product_offers', { inserts: [{ productId: 'srv-1', price: 3 }] }]);
    expect(service.bulk.mock.calls[1]![1].inserts![0]).not.toHaveProperty('id');
    expect(written).toEqual({ id: 'srv-1' });
  });

  it('validates extension fields with the record (a missing extension, inserted, against its create rules)', async () => {
    const { result } = mountForm({ id: 'p2', name: 'Cream' });
    await waitFor(() => expect(result.current.getValues()).toHaveProperty('offer'));
    const onValid = vi.fn();
    await act(async () => { await result.current.handleSubmit(onValid)(); });
    expect(onValid).not.toHaveBeenCalled();
    expect(result.current.formState.errors).toHaveProperty('offer.price');
  });

  it('app writer: writePending() writes the extension; an app writing it itself need not call it', async () => {
    const { result } = mountForm({ id: 'p1', name: 'Toner' });
    await waitFor(() => expect(result.current.getValues()).toMatchObject({ offer: { price: 10 } }));
    await act(async () => {
      await result.current.handleSubmit(async () => { await result.current.writePending(); })();
    });
    expect(service.bulk.mock.calls[0]!.slice(0, 2)).toMatchObject(['product_offers', { updates: [{ id: 'o1', patch: { price: 10 } }] }]);
    service.bulk.mockClear();
    await act(async () => { await result.current.handleSubmit(async () => {})(); });
    expect(service.bulk).not.toHaveBeenCalled();
  });
});

describe('create retried after a refused extension', () => {
  it('updates the record the first try wrote, never inserts it twice', async () => {
    const refusedOffer = async (_collection: string, ops: Ops) => ({
      insertedIds: [] as string[],
      updatedIds: [] as string[],
      deletedIds: [] as string[],
      failed: (ops.inserts ?? []).map((_row, index) => ({ op: 'insert', index, error: 'denied' })),
    });
    const { result } = renderHook(() => useEntityForm(productEntity, {
      formId: 'product',
      operation: 'create',
      caller: callerAs('admin'),
      successPath: null,
      extend,
    }), { wrapper });
    act(() => {
      result.current.setValue('name' as never, 'Serum' as never);
      result.current.setValue('offer.price' as never, 3 as never);
    });
    // First try: the product is written (srv-1), its offer refused.
    service.bulk
      .mockImplementationOnce(async (_collection: string, ops: Ops) => ({
        insertedIds: (ops.inserts ?? []).map(() => 'srv-1'),
        updatedIds: [],
        deletedIds: [],
        failed: [],
      }))
      .mockImplementationOnce(refusedOffer);
    await act(async () => {
      await expect(result.current.handleSubmit()()).rejects.toThrow();
    });
    service.bulk.mockClear();
    await act(async () => { await result.current.handleSubmit()(); });
    expect(service.bulk.mock.calls[0]!.slice(0, 2)).toMatchObject(['products', { updates: [{ id: 'srv-1' }] }]);
    expect(service.bulk.mock.calls[0]![1]).not.toHaveProperty('inserts');
    expect(service.bulk.mock.calls[1]!.slice(0, 2)).toMatchObject(['product_offers', { inserts: [{ productId: 'srv-1', price: 3 }] }]);
  });
});
