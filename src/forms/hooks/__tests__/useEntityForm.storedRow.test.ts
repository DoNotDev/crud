// packages/features/crud/src/forms/hooks/__tests__/useEntityForm.storedRow.test.ts

/**
 * @fileoverview The edit form follows the stored row
 * @description Owner decision F3b (`docs/decisions/2026-12-04-crud-cache-ssot.html`):
 * a new stored row of the same record (refetch, patched cache, optimistic overlay
 * applied or rolled back) is merged with React Hook Form's `keepDirtyValues`:
 * untouched fields take it, the user's edits (a restored draft included) stay.
 * Another record: full reset, then its own draft. Real React Hook Form.
 *
 * @version 0.1.0
 * @since 0.3.12
 * @author AMBROISE PARK Consulting
 */

import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { useController } from 'react-hook-form';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useFormStore } from '../../../stores';
import { useEntityForm } from '../useEntityForm';
import { draftAcknowledgementEntity as entity } from '@dndev/test-entities';
import { callerAs } from '../../../__tests__/fixtures/callers';

vi.mock('@donotdev/components', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@donotdev/components')>()),
  toast: vi.fn(),
}));

const formId = 'stored-row';
const draftKeyOf = (id: string) =>
  `draftacknowledgement-form-draft-${formId}-${id}`;

type Stored = {
  id: string;
  title: string;
  note: string;
  address: { street: string; city: string };
};
const stored: Stored = {
  id: 'record-1',
  title: 'Stored title',
  note: 'Stored note',
  address: { street: 'Stored street', city: 'Stored city' },
};

/** An edit page: the form on the stored row, title and note mounted as controls. */
function mount(initial: Stored = stored) {
  return renderHook(
    ({ row }: { row: Stored }) => {
      const form = useEntityForm(entity, {
        caller: callerAs('user'),
        operation: 'edit',
        formId,
        defaultValues: row,
      });
      useController({ control: form.control, name: 'title' });
      useController({ control: form.control, name: 'note' });
      return form;
    },
    { initialProps: { row: initial } }
  );
}

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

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
});

describe('useEntityForm follows the stored row while not edited', () => {
  it('a refetched stored row updates untouched fields and keeps edited ones', () => {
    const { result, rerender } = mount();
    act(() => result.current.setValue('title', 'Mine', { shouldDirty: true }));

    rerender({
      row: { ...stored, title: 'Server title', note: 'Server note' },
    });

    expect(result.current.getValues('title')).toBe('Mine');
    expect(result.current.getValues('note')).toBe('Server note');
    expect(result.current.getFieldState('title').isDirty).toBe(true);
    expect(result.current.getFieldState('note').isDirty).toBe(false);
    expect(result.current.isDirty).toBe(true);
    expect(result.current.record).toMatchObject({ note: 'Server note' });
  });

  it('the same stored values as a new object change nothing', () => {
    const { result, rerender } = mount();
    act(() => result.current.setValue('note', 'Mine', { shouldDirty: true }));
    rerender({ row: { ...stored, address: { ...stored.address } } });
    expect(result.current.getValues('note')).toBe('Mine');
    expect(result.current.isDirty).toBe(true);
  });

  it('a restored draft survives a merge; the autosave keeps it', async () => {
    useFormStore
      .getState()
      .saveDraft(
        draftKeyOf('record-1'),
        { title: 'Draft title' },
        entity.name,
        'record-1'
      );
    const { result, rerender } = mount();
    await waitFor(() =>
      expect(result.current.getValues('title')).toBe('Draft title')
    );

    vi.useFakeTimers();
    rerender({ row: { ...stored, note: 'Server note' } });
    expect(result.current.getValues('title')).toBe('Draft title');
    expect(result.current.getValues('note')).toBe('Server note');
    act(() =>
      result.current.setValue('address.city', 'My city', { shouldDirty: true })
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000);
    });
    expect(
      useFormStore.getState().loadDraft(draftKeyOf('record-1'))?.data
    ).toMatchObject({
      title: 'Draft title',
      note: 'Server note',
      address: { city: 'My city' },
    });
  });

  it('a failed save: the stored row rolls back, untouched fields follow, edits stay', async () => {
    const { result, rerender } = mount();
    act(() => result.current.setValue('title', 'Mine', { shouldDirty: true }));
    const request = deferred();
    let pending!: Promise<unknown>;
    await act(async () => {
      pending = result.current
        .handleSubmit(() => request.promise)()
        .then(
          () => undefined,
          (error: unknown) => error
        );
    });
    // The optimistic overlay shows the save (and a field written meanwhile).
    rerender({ row: { ...stored, title: 'Mine', note: 'Overlay note' } });
    expect(result.current.getValues('note')).toBe('Overlay note');
    // The save fails: the overlay goes, the stored row is back.
    await act(async () => {
      request.reject(new Error('refused'));
      await pending;
    });
    rerender({ row: stored });

    expect(result.current.getValues('note')).toBe('Stored note');
    expect(result.current.getValues('title')).toBe('Mine');
    expect(result.current.getFieldState('title').isDirty).toBe(true);
  });

  it('a merge during the submit keeps unacknowledged edits; the saved row then moves nothing', async () => {
    const { result, rerender } = mount();
    act(() =>
      result.current.setValue('title', 'Submitted', { shouldDirty: true })
    );
    const request = deferred();
    let pending!: Promise<void>;
    await act(async () => {
      pending = result.current.handleSubmit(() => request.promise)();
    });
    act(() =>
      result.current.setValue('note', 'Typed during save', {
        shouldDirty: true,
      })
    );
    // Overlay of the save in flight.
    rerender({ row: { ...stored, title: 'Submitted' } });
    expect(result.current.getValues()).toMatchObject({
      title: 'Submitted',
      note: 'Typed during save',
    });
    await act(async () => {
      request.resolve();
      await pending;
    });
    // The patched cache row (the saved values) arrives.
    rerender({ row: { ...stored, title: 'Submitted' } });
    expect(result.current.getValues()).toMatchObject({
      title: 'Submitted',
      note: 'Typed during save',
    });
    expect(result.current.getFieldState('title').isDirty).toBe(false);
    expect(result.current.getFieldState('note').isDirty).toBe(true);
  });

  it('another record: full reset and its own draft, no edit carried over', async () => {
    const second: Stored = {
      id: 'record-2',
      title: 'Second title',
      note: 'Second note',
      address: { street: 'Second street', city: 'Second city' },
    };
    useFormStore
      .getState()
      .saveDraft(
        draftKeyOf('record-2'),
        { note: 'Draft of record 2' },
        entity.name,
        'record-2'
      );
    const { result, rerender } = mount();
    act(() =>
      result.current.setValue('title', 'Edit of record 1', {
        shouldDirty: true,
      })
    );

    rerender({ row: second });

    await waitFor(() =>
      expect(result.current.getValues('note')).toBe('Draft of record 2')
    );
    expect(result.current.getValues('title')).toBe('Second title');
    expect(result.current.getFieldState('title').isDirty).toBe(false);
    expect(result.current.getFieldState('note').isDirty).toBe(true);
    expect(result.current.record).toMatchObject({ id: 'record-2' });
    // The first record's pending edit went to its own draft.
    expect(
      useFormStore.getState().loadDraft(draftKeyOf('record-1'))?.data
    ).toMatchObject({
      title: 'Edit of record 1',
    });
  });

  it('form.record is the current stored row with a restored draft', async () => {
    const older = {
      ...stored,
      note: 'Older note',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    useFormStore
      .getState()
      .saveDraft(
        draftKeyOf('record-1'),
        { title: 'Draft title' },
        entity.name,
        'record-1',
        {
          '@record': older,
        }
      );
    const { result } = mount({
      ...stored,
      updatedAt: '2026-02-01T00:00:00.000Z',
    } as Stored);
    await waitFor(() =>
      expect(result.current.getValues('title')).toBe('Draft title')
    );
    expect(result.current.record).toMatchObject({
      note: 'Stored note',
      updatedAt: '2026-02-01T00:00:00.000Z',
    });
  });
});

describe('useEntityForm merge loop guard', () => {
  /**
   * An edit page whose caller computes `note` during render while `changing()` holds:
   * each render hands a new stored row (`new Date()` in defaultValues).
   */
  function mountComputed(changing: () => boolean) {
    let renders = 0;
    return renderHook(
      ({ phase }: { phase: string }) => {
        renders += 1;
        return useEntityForm(entity, {
          caller: callerAs('user'),
          operation: 'edit',
          formId,
          defaultValues: {
            ...stored,
            note: changing() ? `${phase} render ${renders}` : `${phase} settled`,
          },
        });
      },
      { initialProps: { phase: 'first' } }
    );
  }

  it('a value computed at every render throws, naming the collection, record and field', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => mountComputed(() => true)).toThrow(
      /draft_acknowledgements.*record-1.*fields: note\b.*compute it once \(useState\) or keep it out of defaultValues/
    );
    quiet.mockRestore();
  });

  it('a merge followed by a quiet re-render resets the count', () => {
    // Two chains of 30 merges caused by re-renders, a quiet render between them.
    let budget = 30;
    const { result, rerender } = mountComputed(() => budget-- > 0);
    expect(result.current.getValues('note')).toBe('first settled');
    budget = 30;
    rerender({ phase: 'second' });
    expect(result.current.getValues('note')).toBe('second settled');
  });

  it('60 merges from separate updates (refetches, live updates) never throw', () => {
    const { result, rerender } = mount();
    for (let i = 0; i < 60; i += 1) {
      rerender({ row: { ...stored, note: `Server note ${i}` } });
    }
    expect(result.current.getValues('note')).toBe('Server note 59');
  });
});
