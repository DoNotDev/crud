// packages/features/crud/src/forms/hooks/__tests__/useEntityForm.conflict.test.tsx

/**
 * @fileoverview Optimistic locking: a stale save is refused, never written
 * @description Owner decision K5 (`docs/decisions/2026-12-04-crud-known-risks.html`).
 * Two tabs have record-1 open. Tab A saves a new title; tab B, whose cache still holds
 * the old row, saves a note edit with its whole form. Tab B's update carries the version
 * of the stored row it reflects (`expectedUpdatedAt`): the backend refuses it
 * (`conflict`), nothing is written, the record is read again, the form merges the
 * current title into its untouched field and keeps the note edit; the second save
 * succeeds. Real CrudService, real QueryClient, real React Hook Form; the backend is an
 * in-memory versioned store with microsecond versions (as PostgREST returns them).
 *
 * @version 0.1.0
 * @since 0.3.12
 * @author AMBROISE PARK Consulting
 */

import { draftAcknowledgementEntity as entity } from '@dndev/test-entities';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { createElement } from 'react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getQueryClient } from '@donotdev/core';
import type { QueryClient } from '@donotdev/core';

import { useFormStore } from '../../../stores';
import { useCrudDoc } from '../../../useCrudDoc';
import { useEntityForm } from '../useEntityForm';
import { callerAs } from '../../../__tests__/fixtures/callers';

type Row = Record<string, unknown> & { id: string; updatedAt: string };
type Ops = {
  updates?: Array<{ id: string; patch: Record<string, unknown>; expectedUpdatedAt?: string }>;
};

const { backend, adapter } = vi.hoisted(() => {
  const backend = {
    rows: new Map<string, Row>(),
    version: 0,
    /** Next version: microseconds, as PostgREST returns a timestamptz. */
    nextVersion: () => `2026-12-04T10:00:00.${String(++backend.version).padStart(6, '0')}+00:00`,
    writes: [] as Array<{ id: string; patch: Record<string, unknown> }>,
  };
  const adapter = {
    dbLevelSecurity: true,
    get: vi.fn(async (_collection: string, id: string) => {
      const row = backend.rows.get(id);
      return row ? { ...row } : null;
    }),
    query: vi.fn(async () => ({ items: [...backend.rows.values()].map((row) => ({ ...row })) })),
    // A version-checking backend: a stale expected version refuses the row.
    bulk: vi.fn(async (_collection: string, ops: Ops) => {
      const updatedIds: string[] = [];
      const updatedRows: Row[] = [];
      const failed: Array<Record<string, unknown>> = [];
      for (const { id, patch, expectedUpdatedAt } of ops.updates ?? []) {
        const stored = backend.rows.get(id)!;
        if (expectedUpdatedAt !== undefined && expectedUpdatedAt !== stored.updatedAt) {
          failed.push({
            op: 'update',
            id,
            error: 'changed since read',
            code: 'conflict',
            i18nKey: 'crud:form.conflict',
          });
          continue;
        }
        const next = { ...stored, ...patch, updatedAt: backend.nextVersion() };
        backend.rows.set(id, next);
        backend.writes.push({ id, patch });
        updatedIds.push(id);
        updatedRows.push({ ...next });
      }
      return { insertedIds: [], updatedIds, deletedIds: [], failed, updatedRows };
    }),
  };
  return { backend, adapter };
});

vi.mock('@donotdev/components', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@donotdev/components')>()),
  toast: vi.fn(),
}));
vi.mock('@donotdev/core', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useFeatureConsent: () => true,
  hasProvider: (name: string) => name === 'crud',
  getProvider: () => adapter,
}));

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client }, children);

/** Tab B: the record read through useCrudDoc, edited in useEntityForm (the app's edit page). */
function mountTab() {
  return renderHook(
    () => {
      const doc = useCrudDoc(entity, 'record-1');
      const form = useEntityForm(entity, {
        caller: callerAs('user'),
        operation: 'edit',
        formId: 'conflict',
        defaultValues: doc.data ?? undefined,
        loading: doc.loading,
      });
      return { doc, form };
    },
    { wrapper }
  );
}

beforeEach(() => {
  // The app's client: the one the CRUD service patches and refetches.
  client = getQueryClient();
  backend.version = 0;
  backend.writes = [];
  backend.rows = new Map([
    [
      'record-1',
      {
        id: 'record-1',
        title: 'Price 10',
        note: 'Old note',
        address: { street: 'Street', city: 'City' },
        status: 'available',
        updatedAt: backend.nextVersion(),
      },
    ],
  ]);
  adapter.get.mockClear();
  adapter.bulk.mockClear();
  useFormStore.setState({ drafts: {}, forms: {} });
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  client.clear();
  localStorage.clear();
});

describe('useEntityForm optimistic locking (two tabs)', () => {
  it('a stale save is refused, nothing written, the record refetched, the edit kept; the next save succeeds', async () => {
    const { result } = mountTab();
    await waitFor(() => expect(result.current.form.getValues('title')).toBe('Price 10'));
    const openedVersion = backend.rows.get('record-1')!.updatedAt;

    // Tab A saves a new title meanwhile: the stored row moves on.
    backend.rows.set('record-1', {
      ...backend.rows.get('record-1')!,
      title: 'Price 23',
      updatedAt: backend.nextVersion(),
    });

    // Tab B edits the note and saves its whole form (title still "Price 10").
    act(() => result.current.form.setValue('note', 'My note', { shouldDirty: true }));
    let error: unknown;
    await act(async () => {
      await result.current.form.handleSubmit()().catch((caught: unknown) => {
        error = caught;
      });
    });

    // Refused with the version it was opened from, exactly (microseconds), never written.
    expect(adapter.bulk.mock.calls[0]![1]).toMatchObject({
      updates: [{ id: 'record-1', expectedUpdatedAt: openedVersion }],
    });
    expect(backend.writes).toEqual([]);
    expect(backend.rows.get('record-1')).toMatchObject({ title: 'Price 23', note: 'Old note' });
    // The form's message for a conflict (t('crud:form.conflict')).
    expect(String(error)).toMatch(/form\.conflict/);

    // The record was read again: the untouched title shows the current value, the note edit stays.
    await waitFor(() => expect(result.current.form.getValues('title')).toBe('Price 23'));
    expect(result.current.form.getValues('note')).toBe('My note');
    expect(result.current.form.getFieldState('note').isDirty).toBe(true);

    // Saved again: the current version, the current title, the note.
    await act(async () => {
      await result.current.form.handleSubmit()();
    });
    expect(adapter.bulk.mock.calls[1]![1]).toMatchObject({
      updates: [
        {
          id: 'record-1',
          patch: { title: 'Price 23', note: 'My note' },
          expectedUpdatedAt: '2026-12-04T10:00:00.000002+00:00',
        },
      ],
    });
    expect(backend.rows.get('record-1')).toMatchObject({ title: 'Price 23', note: 'My note' });
    expect(backend.writes).toHaveLength(1);
  });
});
