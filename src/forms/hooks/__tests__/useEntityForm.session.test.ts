// packages/features/crud/src/forms/hooks/__tests__/useEntityForm.session.test.ts

/**
 * @fileoverview Characterization of the form session through the hook's public API
 * @description Behaviours not locked elsewhere: resetForm, the submit lock and its
 * status flags, cancel, the blob URL gate, the open record's submitting flag, a reload
 * of the same record, late page-state slots, the autosave gate while loading, the
 * draft's base row across restore, merge and record switch, a success after the page
 * left. Real React Hook Form and FormStore.
 *
 * @version 0.1.0
 * @since 0.3.12
 * @author AMBROISE PARK Consulting
 */

import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useFormStore } from '../../../stores';
import { useController } from 'react-hook-form';
import { useEntityForm } from '../useEntityForm';
import { draftAcknowledgementEntity as entity } from '@dndev/test-entities';
import { callerAs } from '../../../__tests__/fixtures/callers';

vi.mock('@donotdev/components', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@donotdev/components')>()),
  toast: vi.fn(),
}));

const formId = 'session';
const draftKeyOf = (id: string) => `draftacknowledgement-form-draft-${formId}-${id}`;
type Row = { id: string; title: string; note: string; updatedAt?: string };
const stored: Row = { id: 'record-1', title: 'Stored title', note: 'Stored note' };

function mount(initial: { row?: Row; loading?: boolean } = {}) {
  return renderHook(
    ({ row = stored, loading = false }: { row?: Row; loading?: boolean }) =>
      useEntityForm(entity, { caller: callerAs('user'), operation: 'edit', formId, defaultValues: row, loading }),
    { initialProps: initial }
  );
}
function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const draftOf = (id = 'record-1') => useFormStore.getState().loadDraft(draftKeyOf(id));
const status = () => useFormStore.getState().getStatus(formId);
const openRecord = () =>
  useFormStore.getState().openRecords.find((form) => form.collection === entity.collection);

beforeEach(() => {
  useFormStore.setState({ drafts: {}, forms: {} });
  localStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  useFormStore.setState({ drafts: {}, forms: {} });
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useEntityForm reset', () => {
  it('resetForm clears the draft, the edits and the page-state slots; later edits autosave again', async () => {
    vi.useFakeTimers();
    const { result } = mount();
    const { formKey } = result.current.draftState;
    const picked = () => useFormStore.getState().editor(formKey).pageState.picked;
    act(() => { useFormStore.getState().registerSlot(formKey, 'picked', { initial: () => [], parse: (value) => value }); });
    act(() => useFormStore.getState().setPageState(formKey, 'picked', ['x']));
    expect(picked()).toEqual({ value: ['x'] });
    act(() => result.current.setValue('title', 'Mine', { shouldDirty: true }));
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(draftOf()?.data).toMatchObject({ title: 'Mine' });

    act(() => result.current.resetForm());
    expect(draftOf()).toBeNull();
    expect(result.current.getValues('title')).toBe('Stored title');
    expect(result.current.isDirty).toBe(false);
    expect(picked()).toBeUndefined();

    act(() => result.current.setValue('note', 'Later', { shouldDirty: true }));
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(draftOf()?.data).toMatchObject({ note: 'Later' });
  });
});

describe('useEntityForm isDirty', () => {
  it('a displayed key the record does not hold is no edit: typed back or reset, nothing is unsaved', async () => {
    const { result } = renderHook(() => {
      const form = useEntityForm(entity, { caller: callerAs('user'), operation: 'edit', formId, defaultValues: stored });
      // A control on a nested key without a stored value (a translation), as a page renders it.
      useController({ name: 'titleI18n.en' as 'title', control: form.control });
      const title = useController({ name: 'title', control: form.control });
      return { form, title };
    });
    expect(result.current.form.isDirty).toBe(false);
    await act(async () => { result.current.title.field.onChange('Mine'); });
    expect(result.current.form.isDirty).toBe(true);
    await act(async () => { result.current.title.field.onChange('Stored title'); });
    expect(result.current.form.isDirty).toBe(false);
    await act(async () => { result.current.title.field.onChange('Mine'); });
    act(() => result.current.form.resetForm());
    await act(async () => { result.current.title.field.onChange('Stored title'); });
    expect(result.current.form.isDirty).toBe(false);
  });
});

describe('useEntityForm submit flags', () => {
  it('blocks a second submit while one is in flight; status submitting, then success', async () => {
    const { result } = mount();
    const request = deferred();
    const seen: string[] = [];
    const submit = vi.fn(() => { seen.push(status()); return request.promise; });
    let first!: Promise<unknown>;
    await act(async () => { first = result.current.handleSubmit(submit)(); });
    await act(async () => { await result.current.handleSubmit(submit)(); });
    expect(submit).toHaveBeenCalledOnce();
    expect(seen).toEqual(['submitting']);
    await act(async () => { request.resolve(); await first; });
    expect(status()).toBe('success');
  });

  it('a rejected write: status error with its message, the lock released', async () => {
    const { result } = mount();
    await act(async () => {
      await expect(result.current.handleSubmit(async () => { throw new Error('Refused'); })()).rejects.toThrow('Refused');
    });
    expect(status()).toBe('error');
    expect(useFormStore.getState().getError(formId)).toBe('Refused');
    const submit = vi.fn();
    await act(async () => { await result.current.handleSubmit(submit)(); });
    expect(submit).toHaveBeenCalledOnce();
  });

  it('cancel releases the lock and resets the status', async () => {
    const { result } = mount();
    const request = deferred();
    const submit = vi.fn().mockReturnValueOnce(request.promise).mockResolvedValue(undefined);
    let first!: Promise<unknown>;
    await act(async () => { first = result.current.handleSubmit(submit)(); });
    act(() => result.current.cancel());
    expect(status()).toBe('idle');
    await act(async () => { await result.current.handleSubmit(submit)(); });
    expect(submit).toHaveBeenCalledTimes(2);
    await act(async () => { request.resolve(); await first; });
  });

  it('refuses a value still holding a blob URL: error status, onValid not called', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { result } = mount();
    act(() => result.current.setValue('image', { fullUrl: 'blob:local', thumbUrl: 'blob:local' } as never, { shouldDirty: true }));
    const submit = vi.fn();
    await act(async () => { await result.current.handleSubmit(submit)(); });
    expect(submit).not.toHaveBeenCalled();
    expect(status()).toBe('error');
  });

  it('marks the open record submitting while onValid runs', async () => {
    const { result } = mount();
    expect(openRecord()).toMatchObject({ recordId: 'record-1', submitting: false });
    let during: boolean | undefined;
    await act(async () => {
      await result.current.handleSubmit(() => { during = openRecord()?.submitting; })();
    });
    expect(during).toBe(true);
    expect(openRecord()?.submitting).toBe(false);
  });

  it('a success after the page left clears the draft', async () => {
    const { result, unmount } = mount();
    act(() => result.current.setValue('title', 'Mine', { shouldDirty: true }));
    const request = deferred();
    let pending!: Promise<unknown>;
    await act(async () => { pending = result.current.handleSubmit(() => request.promise)(); });
    expect(draftOf()?.data).toMatchObject({ title: 'Mine' });
    unmount();
    await act(async () => { request.resolve(); await pending; });
    expect(draftOf()).toBeNull();
  });
});

describe('useEntityForm draft session', () => {
  it('writes no draft for edits made before the initial values are ready', async () => {
    vi.useFakeTimers();
    const { result } = mount({ loading: true });
    act(() => result.current.setValue('title', 'Too early', { shouldDirty: true }));
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(draftOf()).toBeNull();
  });

  it('a reload of the same record (loading, then loaded) keeps the edits as dirty values', () => {
    const { result, rerender } = mount();
    act(() => result.current.setValue('title', 'Mine', { shouldDirty: true }));
    rerender({ loading: true });
    rerender({ loading: false });
    expect(result.current.getValues('title')).toBe('Mine');
    expect(result.current.getFieldState('title').isDirty).toBe(true);
  });

  it('a page-state slot registering after the draft restored gets its value', async () => {
    useFormStore.getState().saveDraft(draftKeyOf('record-1'), { title: 'Edited' }, entity.name, 'record-1', { picked: ['x'] });
    const { result } = mount();
    await waitFor(() => expect(result.current.getValues('title')).toBe('Edited'));
    const { formKey } = result.current.draftState;
    act(() => { useFormStore.getState().registerSlot(formKey, 'picked', { initial: () => [], parse: (value) => value }); });
    expect(useFormStore.getState().editor(formKey).pageState.picked).toEqual({ value: ['x'] });
  });

  it('the autosave keeps a restored draft\'s base row; a merge or another record moves it to the current row', async () => {
    const older = { ...stored, updatedAt: '2026-01-01T00:00:00.000Z' };
    const current = { ...stored, updatedAt: '2026-02-01T00:00:00.000Z' };
    useFormStore.getState().saveDraft(draftKeyOf('record-1'), { title: 'Edited' }, entity.name, 'record-1', { '@record': older });
    const { result, rerender } = mount({ row: current });
    await waitFor(() => expect(result.current.getValues('title')).toBe('Edited'));
    vi.useFakeTimers();
    act(() => result.current.setValue('note', 'Mine', { shouldDirty: true }));
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(draftOf()?.extras?.['@record']).toEqual(older);

    const second: Row = { id: 'record-2', title: 'Second', note: 'Second note', updatedAt: '2026-03-01T00:00:00.000Z' };
    rerender({ row: second });
    act(() => result.current.setValue('note', 'Mine too', { shouldDirty: true }));
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(draftOf('record-2')?.extras?.['@record']).toEqual(second);
  });

  it('without a restored draft, the base row is the stored row the form reflects (after a merge)', async () => {
    vi.useFakeTimers();
    const first = { ...stored, updatedAt: '2026-01-01T00:00:00.000Z' };
    const { result, rerender } = mount({ row: first });
    act(() => result.current.setValue('title', 'Mine', { shouldDirty: true }));
    const merged = { ...stored, note: 'Server note', updatedAt: '2026-02-01T00:00:00.000Z' };
    rerender({ row: merged });
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(draftOf()?.extras?.['@record']).toEqual(merged);
  });
});
