// packages/features/crud/src/hooks/__tests__/useChildRows.test.tsx

import { act, cleanup, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppConfigContext, getI18nInstance } from '@donotdev/core';

import { orderEntity, orderLineEntity as lineEntity, orderLineNoteEntity as noteEntity } from '@dndev/test-entities';

import { FormNavigationProvider, type FormNavigation } from '../../forms/FormNavigation';
import { useEntityForm } from '../../forms/hooks/useEntityForm';
import { useFormStore } from '../../stores';
import { useChildRows, useJoinedForm } from '../useChildRows';
import { callerAs } from '../../__tests__/fixtures/callers';

// Child rows of a record: joined to the edit form open on it, saved by its Save.

type Ops = {
  inserts?: Array<Record<string, unknown>>;
  updates?: Array<{ id: string; patch: Record<string, unknown> }>;
  deletes?: string[];
};
type Result = {
  insertedIds: string[];
  updatedIds: string[];
  deletedIds: string[];
  failed: Array<{ op: string; id?: string; index?: number; error: string; i18nKey?: string; reason?: string }>;
};

const { list, service, bulkSpy } = vi.hoisted(() => {
  // A server: every row written, inserts get server ids (`srv-1`, ...).
  const bulkSpy = vi.fn(async (_collection: string, ops: Ops, _schemas?: unknown, _options?: unknown): Promise<Result> => ({
    insertedIds: (ops.inserts ?? []).map((_row, index) => `srv-${index + 1}`),
    updatedIds: (ops.updates ?? []).map((update) => update.id),
    deletedIds: ops.deletes ?? [],
    failed: [],
  }));
  return {
    list: {
      items: [] as Array<Record<string, unknown> & { id: string }>,
      refresh: async () => {},
    },
    service: {
      bulk: bulkSpy,
      invalidateCollection: vi.fn(async () => {}),
    },
    bulkSpy,
  };
});

vi.mock('@donotdev/components', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@donotdev/components')>()),
  toast: vi.fn(),
}));
vi.mock('../../useCrudList', () => ({
  // The order's lines; the lines' notes have none stored.
  useCrudList: (collection: string) => ({
    items: collection === 'order_line_notes' ? [] : list.items,
    data: { items: collection === 'order_line_notes' ? [] : list.items },
    loading: false,
    error: null,
    refresh: list.refresh,
  }),
}));
vi.mock('../../useCrud', () => ({
  getCrudServiceInstance: () => service,
}));

const SAVED = [
  { id: 'l1', orderId: 'o1', productId: 'p1', quantity: 1, status: 'available' },
  { id: 'l2', orderId: 'o1', productId: 'p2', quantity: 2, status: 'available' },
];
const parent = { field: 'orderId', value: 'o1' };

function router(path = '/orders/o1') {
  let current = path;
  const navigate = vi.fn((to: string) => { current = to; });
  const value: FormNavigation = { navigate, currentPath: () => current, parentPath: () => '/orders' };
  return { value, navigate };
}

function usePage(formId = 'order') {
  const form = useEntityForm(orderEntity, {
    formId,
    operation: 'edit',
    defaultValues: { id: 'o1', title: 'Order' },
    caller: callerAs('admin'),
    successPath: null,
  });
  const rows = useChildRows(lineEntity, parent);
  const button = useChildRows(lineEntity, parent);
  return { form, rows, button };
}

function mountPage(navigation?: FormNavigation) {
  const wrapper = ({ children }: { children: ReactNode }) =>
    navigation ? createElement(FormNavigationProvider, { value: navigation }, children) : children;
  return renderHook(() => usePage(), { wrapper });
}

const resetStore = () =>
  useFormStore.setState({ drafts: {}, forms: {}, openRecords: [], childEdits: {} });

beforeEach(() => {
  list.items = SAVED;
  resetStore();
  localStorage.clear();
  service.invalidateCollection.mockClear();
  bulkSpy.mockClear();
});
afterEach(() => {
  cleanup();
  resetStore();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('useChildRows join', () => {
  it('stays standalone without a form open on the parent: edits in memory only', () => {
    const { result } = renderHook(() => useChildRows(lineEntity, parent, { caller: callerAs('admin') }));
    expect(result.current.joined).toBe(false);
    act(() => { result.current.update('l1', { quantity: 5 }); });
    expect(result.current.items[0]).toMatchObject({ quantity: 5 });
    expect(useFormStore.getState().childEdits).toEqual({});
    expect(useFormStore.getState().drafts).toEqual({});
  });

  it('joins only a form on the parent record; the latest opened wins', () => {
    const joined = renderHook(() => useJoinedForm(lineEntity, parent));
    expect(joined.result.current).toBeNull();
    const first = renderHook(() => usePage('first'));
    const firstKey = joined.result.current?.formKey;
    expect(firstKey).toBeDefined();
    const second = renderHook(() => usePage('second'));
    expect(joined.result.current?.formKey).not.toBe(firstKey);
    second.unmount();
    expect(joined.result.current?.formKey).toBe(firstKey);
    first.unmount();
    expect(joined.result.current).toBeNull();
    // Another record's form is not a target.
    expect(renderHook(() => useJoinedForm(lineEntity, { field: 'orderId', value: 'o2' })).result.current).toBeNull();
  });

  it('shares the rows between instances and follows the form viewer rules', async () => {
    const { result } = mountPage();
    expect(result.current.rows.joined).toBe(true);
    expect(result.current.rows.access).toEqual({ create: true, update: true, delete: true });
    act(() => { result.current.button.add([{ productId: 'p3', quantity: 3 }]); });
    expect(result.current.rows.items).toHaveLength(3);
    expect(result.current.rows.edits.added[0]).toMatchObject({ orderId: 'o1', productId: 'p3', status: 'available' });
    // Hard delete (`delete`; `remove` is the logical delete, CRUD rule 3): the row leaves every instance.
    act(() => { result.current.rows.delete(['l2']); });
    expect(result.current.button.items.map((row) => row.id)).not.toContain('l2');
    expect(() => result.current.rows.update('l1', { id: 'x' })).toThrow(/not writable/);
    await expect(result.current.rows.save()).rejects.toThrow(/joined/);
  });
});

describe('useChildRows in the form draft', () => {
  it('keeps joined edits in the draft: restored on return, cleared by Discard', () => {
    const first = mountPage();
    act(() => { first.result.current.rows.update('l1', { quantity: 5 }); });
    first.unmount(); // leaving flushes the pending autosave
    expect(useFormStore.getState().childEdits).toEqual({});

    const { result } = mountPage();
    expect(result.current.rows.items[0]).toMatchObject({ id: 'l1', quantity: 5 });
    act(() => { result.current.form.resetForm(); });
    expect(result.current.rows.hasEdits).toBe(false);
  });

  it('drops restored edits of rows that no longer exist', () => {
    const first = mountPage();
    act(() => { first.result.current.rows.update('l2', { quantity: 9 }); });
    first.unmount();
    list.items = [SAVED[0]!];
    const { result } = mountPage();
    expect(result.current.rows.hasEdits).toBe(false);
  });
});

describe('useEntityForm save with joined rows', () => {
  it('blocks the Save on an invalid row before leaving', async () => {
    const { value, navigate } = router();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(FormNavigationProvider, { value }, children);
    const { result } = renderHook(() => {
      const form = useEntityForm(orderEntity, {
        formId: 'order', operation: 'edit', defaultValues: { id: 'o1', title: 'Order' }, caller: callerAs('admin'),
      });
      return { form, rows: useChildRows(lineEntity, parent) };
    }, { wrapper });
    act(() => { result.current.rows.add([{ quantity: 2 }]); });
    const onValid = vi.fn();
    await act(async () => { await result.current.form.handleSubmit(onValid)(); });
    expect(onValid).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(useFormStore.getState().forms['order']?.error).toBeTruthy();
    expect(result.current.rows.hasEdits).toBe(true);
  });

  it('default writer: the record, then its rows (inserts without id), then clears, no refetch', async () => {
    const { result } = mountPage();
    act(() => {
      result.current.rows.update('l1', { quantity: 5 });
      result.current.rows.delete(['l2']);
    });
    act(() => { result.current.rows.add([{ productId: 'p3', quantity: 3 }]); });
    await act(async () => { await result.current.form.handleSubmit()(); });
    expect(bulkSpy.mock.calls.map(([collection]) => collection)).toEqual(['orders', 'order_lines']);
    expect(bulkSpy.mock.calls[0]![1]).toEqual({
      updates: [{ id: 'o1', patch: expect.not.objectContaining({ id: expect.anything() }) }],
    });
    expect(bulkSpy.mock.calls[0]![1].updates![0]!.patch).toMatchObject({ title: 'Order' });
    expect(bulkSpy.mock.calls[1]![1]).toMatchObject({
      inserts: [{ orderId: 'o1', productId: 'p3', quantity: 3 }],
      updates: [{ id: 'l1', patch: { quantity: 5 } }],
      deletes: ['l2'],
    });
    expect(bulkSpy.mock.calls[1]![1].inserts![0]).not.toHaveProperty('id');
    // Stay-on-page success: edits cleared, draft cleared. The rows are patched into
    // the caches by bulk(): no refetch.
    expect(result.current.rows.hasEdits).toBe(false);
    expect(service.invalidateCollection).not.toHaveBeenCalled();
    expect(useFormStore.getState().drafts).toEqual({});
  });

  it('fails explicitly when onValid does not call writePending(); edits stay', async () => {
    const { result } = mountPage();
    act(() => { result.current.rows.update('l1', { quantity: 5 }); });
    await act(async () => {
      await expect(result.current.form.handleSubmit(async () => {})()).rejects.toThrow();
    });
    expect(result.current.rows.items[0]).toMatchObject({ quantity: 5 });
    expect(useFormStore.getState().forms['order']?.status).toBe('error');
  });

  it('app writer: writePending() writes the joined rows after the record', async () => {
    const { result } = mountPage();
    act(() => { result.current.rows.update('l1', { quantity: 5 }); });
    await act(async () => {
      await result.current.form.handleSubmit(async () => { await result.current.form.writePending(); })();
    });
    expect(bulkSpy).toHaveBeenCalledWith(
      'order_lines',
      expect.objectContaining({ updates: [{ id: 'l1', patch: { quantity: 5 } }] }),
      expect.anything(),
      { showSuccessToast: false, showErrorToast: false }
    );
    expect(result.current.rows.hasEdits).toBe(false);
  });

  it('a refused row keeps its edits and its cells are marked; the Save fails with the count', async () => {
    bulkSpy.mockImplementationOnce(async (_collection: string, ops: Ops) => ({
      insertedIds: [],
      updatedIds: (ops.updates ?? []).filter((update) => update.id !== 'l1').map((update) => update.id),
      deletedIds: [],
      failed: [{ op: 'update', id: 'l1', error: 'raw backend text' }],
    }));
    const { result } = mountPage();
    act(() => {
      result.current.rows.update('l1', { quantity: 5 });
      result.current.rows.update('l2', { quantity: 7 });
    });
    await act(async () => {
      await expect(
        result.current.form.handleSubmit(async () => { await result.current.form.writePending(); })()
      ).rejects.toThrow(/bulkPartialError/);
    });
    expect(result.current.rows.edits.changes).toEqual({ l1: { quantity: 5 } });
    expect(result.current.rows.errors['l1']!['quantity']).toContain('form.saveFailed');
    expect(JSON.stringify(result.current.rows.errors)).not.toContain('raw backend text');
  });

  it('returns with the edits after an optimistic leave whose write fails', async () => {
    const { value, navigate } = router();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(FormNavigationProvider, { value }, children);
    const useLeavingPage = () => {
      const form = useEntityForm(orderEntity, {
        formId: 'order', operation: 'edit', defaultValues: { id: 'o1', title: 'Order' }, caller: callerAs('admin'),
      });
      return { form, rows: useChildRows(lineEntity, parent) };
    };
    const first = renderHook(useLeavingPage, { wrapper });
    act(() => { first.result.current.rows.update('l1', { quantity: 5 }); });
    await act(async () => {
      await expect(first.result.current.form.handleSubmit(async () => {
        first.unmount(); // the page left before the server answered
        throw new Error('rejected');
      })()).rejects.toThrow('rejected');
    });
    expect(navigate.mock.calls).toEqual([['/orders'], ['/orders/o1']]);
    const back = renderHook(useLeavingPage, { wrapper });
    expect(back.result.current.rows.items[0]).toMatchObject({ id: 'l1', quantity: 5 });
  });

  it('keeps the edits when the write fails', async () => {
    bulkSpy.mockRejectedValueOnce(new Error('denied'));
    const { result } = mountPage();
    act(() => { result.current.rows.update('l1', { quantity: 5 }); });
    await act(async () => {
      await expect(result.current.form.handleSubmit()()).rejects.toThrow('denied');
    });
    expect(result.current.rows.items[0]).toMatchObject({ quantity: 5 });
  });

  it('leaves the form untouched when no rows joined (handleSubmit(onValid) unchanged)', async () => {
    const { result } = mountPage();
    const onValid = vi.fn(async () => 'done');
    let returned: unknown;
    await act(async () => { returned = await result.current.form.handleSubmit(onValid)(); });
    expect(returned).toBe('done');
    await act(async () => { await result.current.form.writePending(); });
    expect(bulkSpy).not.toHaveBeenCalled();
  });
});

describe('child rows on a create form', () => {
  const newParent = { field: 'orderId', value: null };
  function useCreatePage() {
    const form = useEntityForm(orderEntity, { formId: 'order-new', operation: 'create', caller: callerAs('admin'), successPath: null });
    const rows = useChildRows(lineEntity, newParent);
    return { form, rows };
  }

  it('join the create form; its Save writes the record, then the rows linked to the server id', async () => {
    const { result } = renderHook(() => useCreatePage());
    expect(result.current.rows.joined).toBe(true);
    expect(result.current.rows.items).toEqual([]);
    act(() => { result.current.form.setValue('title' as never, 'New order' as never); });
    act(() => { result.current.rows.add([{ productId: 'p3', quantity: 3 }]); });
    expect(result.current.rows.items).toHaveLength(1);
    await act(async () => { await result.current.form.handleSubmit()(); });
    expect(bulkSpy.mock.calls.map(([collection]) => collection)).toEqual(['orders', 'order_lines']);
    expect(bulkSpy.mock.calls[0]![1]).toMatchObject({ inserts: [{ title: 'New order' }] });
    expect(bulkSpy.mock.calls[1]![1]).toEqual({
      inserts: [expect.objectContaining({ orderId: 'srv-1', productId: 'p3', quantity: 3 })],
      updates: [],
      deletes: [],
    });
    expect(bulkSpy.mock.calls[1]![1].inserts![0]).not.toHaveProperty('id');
    expect(result.current.rows.hasEdits).toBe(false);
  });

  it('an app writer must pass the record id it created', async () => {
    const { result } = renderHook(() => useCreatePage());
    act(() => { result.current.rows.add([{ productId: 'p3', quantity: 3 }]); });
    await act(async () => {
      await expect(result.current.form.handleSubmit(async () => { await result.current.form.writePending(); })()).rejects.toThrow(/recordId/);
    });
    expect(result.current.rows.hasEdits).toBe(true);
  });

  it('without a create form open: nothing can be added', () => {
    const { result } = renderHook(() => useChildRows(lineEntity, newParent, { caller: callerAs('admin') }));
    expect(result.current.joined).toBe(false);
    expect(() => result.current.add([{ productId: 'p3', quantity: 3 }])).toThrow(/not created yet/);
  });
});

describe('child rows of joined rows (a grandchild list)', () => {
  it('join the same form; written after their parent rows, linked to the server ids', async () => {
    const { result, rerender } = renderHook(
      ({ lineId }: { lineId: string }) => ({ ...usePage(), notes: useChildRows(noteEntity, { field: 'lineId', value: lineId }) }),
      { initialProps: { lineId: 'l1' } }
    );
    // A saved line's notes.
    expect(result.current.notes.joined).toBe(true);
    act(() => { result.current.notes.add([{ text: 'Fragile' }]); });
    // An added line's notes (its local id), then its own note.
    let added = '';
    act(() => { added = result.current.rows.add([{ productId: 'p3', quantity: 3 }])[0]!; });
    rerender({ lineId: added });
    expect(result.current.notes.joined).toBe(true);
    act(() => { result.current.notes.add([{ text: 'Gift wrap' }]); });
    await act(async () => { await result.current.form.handleSubmit()(); });
    const calls = bulkSpy.mock.calls.map(([collection, ops]) => [collection, ops]);
    expect(calls.map(([collection]) => collection)).toEqual(['orders', 'order_lines', 'order_line_notes', 'order_line_notes']);
    const notes = calls.slice(2).map(([, ops]) => (ops as Ops).inserts![0]);
    expect(notes).toEqual(expect.arrayContaining([
      expect.objectContaining({ lineId: 'l1', text: 'Fragile' }),
      // The added line was inserted as srv-1: its note is linked to it, never to the local id.
      expect.objectContaining({ lineId: 'srv-1', text: 'Gift wrap' }),
    ]));
    expect(useFormStore.getState().childEdits).toEqual({});
  });

  it('a refused parent row keeps its rows\' rows unwritten; the Save fails', async () => {
    const { result, rerender } = renderHook(
      ({ lineId }: { lineId: string }) => ({ ...usePage(), notes: useChildRows(noteEntity, { field: 'lineId', value: lineId }) }),
      { initialProps: { lineId: 'l1' } }
    );
    let added = '';
    act(() => { added = result.current.rows.add([{ productId: 'p3', quantity: 3 }])[0]!; });
    rerender({ lineId: added });
    act(() => { result.current.notes.add([{ text: 'Gift wrap' }]); });
    bulkSpy
      .mockImplementationOnce(async (_collection: string, ops: Ops) => ({ insertedIds: [], updatedIds: (ops.updates ?? []).map((u) => u.id), deletedIds: [], failed: [] }))
      .mockImplementationOnce(async (_collection: string, ops: Ops) => ({
        insertedIds: [], updatedIds: [], deletedIds: [],
        failed: (ops.inserts ?? []).map((_row, index) => ({ op: 'insert', index, error: 'denied' })),
      }));
    await act(async () => { await expect(result.current.form.handleSubmit()()).rejects.toThrow(); });
    expect(bulkSpy.mock.calls.map(([collection]) => collection)).toEqual(['orders', 'order_lines']);
    expect(result.current.notes.items).toHaveLength(1);
  });
});

describe('useChildRows standalone save', () => {
  it('writes its own edits in one bulk, saving as much as it can; refused rows stay, cells marked', async () => {
    bulkSpy.mockResolvedValueOnce({
      insertedIds: [],
      updatedIds: ['l1'],
      deletedIds: [],
      failed: [{ op: 'insert', index: 0, error: 'denied', i18nKey: 'crud:childRows.invalidValue' }],
    });
    const { result } = renderHook(() => useChildRows(lineEntity, parent, { caller: callerAs('admin') }));
    act(() => { result.current.update('l1', { quantity: 5 }); });
    let id = '';
    act(() => { [id] = result.current.add([{ productId: 'p3', quantity: 3 }]); });
    let outcome: unknown;
    await act(async () => { outcome = await result.current.save(); });
    expect(bulkSpy).toHaveBeenCalledWith(
      'order_lines',
      {
        inserts: [expect.objectContaining({ orderId: 'o1', productId: 'p3', quantity: 3 })],
        updates: [{ id: 'l1', patch: { quantity: 5 } }],
        deletes: [],
      },
      expect.anything(),
      { showSuccessToast: false, showErrorToast: false }
    );
    expect(bulkSpy.mock.calls[0]![1].inserts![0]).not.toHaveProperty('id');
    expect(outcome).toEqual({ saved: 1, refused: 1, skipped: 0 });
    expect(result.current.edits.added).toHaveLength(1);
    expect(result.current.edits.changes['l1']).toBeUndefined();
    expect(result.current.errors[id]!['productId']).toContain('childRows.invalidValue');
    // Edited again: the refused cell leaves the errors.
    act(() => { result.current.update(id, { productId: 'p4' }); });
    expect(result.current.errors[id]?.['productId']).toBeUndefined();
  });
});

describe('useChildRows app rule refusals', () => {
  it('marks the refused cells with the app errors namespace message (AppConfig.crud.errorsNamespace)', async () => {
    const i18n = getI18nInstance();
    i18n.addResourceBundle(i18n.language || 'en', 'shopErrors', { publish_blocked: 'Cannot publish' }, true, true);
    bulkSpy.mockResolvedValueOnce({
      insertedIds: [],
      updatedIds: [],
      deletedIds: [],
      failed: [{ op: 'update', id: 'l1', error: 'publish_blocked:image', reason: 'publish_blocked' }],
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(AppConfigContext.Provider, { value: { crud: { errorsNamespace: 'shopErrors' } } }, children);
    const { result } = renderHook(() => useChildRows(lineEntity, parent, { caller: callerAs('admin') }), { wrapper });
    act(() => { result.current.update('l1', { quantity: 5 }); });
    await act(async () => { await result.current.save(); });
    expect(result.current.errors['l1']!['quantity']).toBe('Cannot publish');
    expect(JSON.stringify(result.current.errors)).not.toContain('publish_blocked:image');
  });
});

describe('useChildRows reactive validation', () => {
  it('marks invalid fields on every change and clears them once fixed', () => {
    const { result } = renderHook(() => useChildRows(lineEntity, parent, { caller: callerAs('admin') }));
    let id = '';
    act(() => { [id] = result.current.add([{ quantity: 2 }]); });
    expect(Object.keys(result.current.errors[id] ?? {})).toEqual(['productId']);
    expect(result.current.errors[id]!['productId']).toContain('childRows.required');
    act(() => { result.current.update('l1', { quantity: 'many' }); });
    expect(Object.keys(result.current.errors['l1'] ?? {})).toEqual(['quantity']);
    act(() => {
      result.current.update(id, { productId: 'p3' });
      result.current.update('l1', { quantity: 3 });
    });
    expect(result.current.errors).toEqual({});
  });

  it('blocks the form Save with one message (row count), no toast', async () => {
    const { toast } = await import('@donotdev/components');
    vi.mocked(toast).mockClear();
    const { result } = mountPage();
    act(() => { result.current.rows.add([{ quantity: 2 }]); });
    const onValid = vi.fn();
    await act(async () => { await result.current.form.handleSubmit(onValid)(); });
    expect(onValid).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
    expect(useFormStore.getState().forms['order']?.error).toContain('childRows.invalidRows');
  });

  it('standalone save() skips invalid rows and saves the others, one message', async () => {
    const { toast } = await import('@donotdev/components');
    vi.mocked(toast).mockClear();
    const { result } = renderHook(() => useChildRows(lineEntity, parent, { caller: callerAs('admin') }));
    act(() => { result.current.add([{ quantity: 2 }]); });
    act(() => { result.current.update('l1', { quantity: 5 }); });
    let outcome: unknown;
    await act(async () => { outcome = await result.current.save(); });
    expect(outcome).toEqual({ saved: 1, refused: 0, skipped: 1 });
    expect(bulkSpy).toHaveBeenCalledOnce();
    expect(bulkSpy.mock.calls[0]![1].inserts).toEqual([]);
    expect(result.current.edits.added).toHaveLength(1);
    expect(toast).toHaveBeenCalledOnce();
    expect(vi.mocked(toast).mock.calls[0]![0]).toBe('warning');
  });
});

describe('useChildRows standalone save reconciliation', () => {
  it('clears exactly what it sent at once; edits made during the save stay pending', async () => {
    let resolve!: (value: Result) => void;
    bulkSpy.mockImplementationOnce(() => new Promise((yes) => { resolve = yes; }));
    const { result } = renderHook(() => useChildRows(lineEntity, parent, { caller: callerAs('admin') }));
    act(() => { result.current.update('l1', { quantity: 5 }); });
    let saving!: Promise<unknown>;
    act(() => { saving = result.current.save(); });
    act(() => { result.current.update('l2', { quantity: 7 }); });
    await act(async () => {
      resolve({ insertedIds: [], updatedIds: ['l1'], deletedIds: [], failed: [] });
      await saving;
    });
    // No refetch happened (the list is unchanged): l1 left anyway, l2 stays.
    expect(result.current.edits.changes).toEqual({ l2: { quantity: 7 } });
  });

  it('keeps everything when the write fails', async () => {
    bulkSpy.mockRejectedValueOnce(new Error('offline'));
    const { result } = renderHook(() => useChildRows(lineEntity, parent, { caller: callerAs('admin') }));
    act(() => { result.current.update('l1', { quantity: 5 }); });
    await act(async () => { await expect(result.current.save()).rejects.toThrow('offline'); });
    expect(result.current.edits.changes).toEqual({ l1: { quantity: 5 } });
  });
});
