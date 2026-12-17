// packages/features/crud/src/__tests__/CrudService.add.test.ts

/**
 * @fileoverview add() default status
 * @description
 * - No status given: the framework default (`DEFAULT_STATUS_VALUE`), as forms and
 *   bulk inserts. Regression: add() hardcoded `'draft'`, so records created from
 *   code were drafts, hidden from non-admins.
 * - A status given by the caller (e.g. `'draft'`) is kept.
 * - CRUD rule 9 without a form: the service validates for the signed-in caller the adapter's
 *   session gives (`ICrudAdapter.caller`, the direct Firestore adapter): an admin omitting an
 *   admin-only required field is refused in the browser, a user is not. An adapter without
 *   `caller` (writes through a server) gets the guest rule: only the required fields every
 *   caller may write; the server and the database decide the rest.
 *
 * @version 0.1.0
 * @since 0.2.3
 * @author AMBROISE PARK Consulting
 */

import { QueryClient } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@donotdev/components', () => ({ toast: vi.fn() }));

vi.mock('@donotdev/core', async () => ({
  // The CRUD rules run for real (core/schemas crud/).
  ...(await vi.importActual<Record<string, unknown>>('@donotdev/core')),
  DEFAULT_STATUS_VALUE: 'available',
  generateUUID: () => 'uuid',
  getI18nInstance: () => ({ t: (key: string) => key }),
  handleError: (error: unknown) =>
    error instanceof Error ? error : new Error(String(error)),
  hasProvider: () => true,
  getProvider: vi.fn(),
  hasRestrictedVisibility: () => false,
  withTimeout: <T>(p: Promise<T>) => p,
  DEFAULT_CRUD_TIMEOUT: 30_000,
}));

import { createSchemas, defineEntity } from '@donotdev/core';

import { addImpl } from '../CrudService.mutations';
import { writeCallerOf } from '../CrudService.writeRules';
import type { CrudServiceInternal } from '../types';
import { carEntity } from '@dndev/test-entities';

type Car = { name: string; status?: string };

const SCHEMAS = createSchemas(carEntity);

let queryClient: QueryClient;

function makeService(adapter: unknown): CrudServiceInternal {
  const storeState = {
    hideSuccessToasts: true,
    addOptimistic: vi.fn(),
    confirmOptimistic: vi.fn(),
    rejectOptimistic: vi.fn(),
    setLoading: vi.fn(),
    setError: vi.fn(),
  };
  return {
    adapter,
    security: null,
    store: { getState: () => storeState },
    currentUserId: null,
    _inflightMutations: new Map(),
    initialize: vi.fn(async () => {}),
    getQueryClient: () => queryClient,
  } as unknown as CrudServiceInternal;
}

function makeAdapter() {
  return {
    serverSideOnly: true,
    add: vi.fn(async (_collection: string, data: Record<string, unknown>) => ({
      id: 'c1',
      data: { ...data, id: 'c1' },
    })),
  };
}

beforeEach(() => {
  queryClient = new QueryClient();
});

describe('addImpl — status', () => {
  it('uses DEFAULT_STATUS_VALUE when the caller gives no status', async () => {
    const adapter = makeAdapter();

    await addImpl<Car>(makeService(adapter), 'cars', { name: 'Tesla' }, SCHEMAS);

    expect(adapter.add.mock.calls[0]?.[1]).toMatchObject({ status: 'available' });
  });

  it('keeps the status the caller gives', async () => {
    const adapter = makeAdapter();

    await addImpl<Car>(makeService(adapter), 'cars', { name: 'Tesla', status: 'draft' }, SCHEMAS);

    expect(adapter.add.mock.calls[0]?.[1]).toMatchObject({ status: 'draft' });
  });
});

/** Guests create; `priority` is required and only an admin writes it. */
const ruleNineEntity = defineEntity({
  name: 'RuleNineTicket',
  collection: 'rule_nine_tickets',
  access: { create: 'guest', read: 'user', update: 'admin', delete: 'admin' },
  fields: {
    subject: { name: 'subject', label: 'subject', type: 'text', visibility: 'user', validation: { required: true } },
    priority: { name: 'priority', label: 'priority', type: 'text', visibility: 'user', validation: { required: true }, editable: 'admin' },
  },
});

describe('addImpl — CRUD rule 9, adapter without caller() (guest rule)', () => {
  type Ticket = { subject?: string; priority?: string };
  const schemas = createSchemas(ruleNineEntity);

  it('does not demand a required field only an admin may write', async () => {
    const adapter = makeAdapter();

    await addImpl<Ticket>(makeService(adapter), 'rule_nine_tickets', { subject: 'Broken' }, schemas);

    expect(adapter.add).toHaveBeenCalledTimes(1);
    const written = adapter.add.mock.calls[0]?.[1];
    expect(written).toMatchObject({ subject: 'Broken' });
    expect(written).not.toHaveProperty('priority');
  });

  it('still demands a required field every caller may write', async () => {
    const adapter = makeAdapter();

    await expect(
      addImpl<Ticket>(makeService(adapter), 'rule_nine_tickets', { priority: 'high' }, schemas)
    ).rejects.toMatchObject({ code: 'validation-failed' });
    expect(adapter.add).not.toHaveBeenCalled();
  });
});

describe('addImpl — CRUD rule 9, adapter with caller() (the session\'s signed-in caller)', () => {
  type Ticket = { subject?: string; priority?: string };
  const schemas = createSchemas(ruleNineEntity);
  const signedIn = (role: 'user' | 'admin') => {
    const adapter = {
      ...makeAdapter(),
      caller: vi.fn(async () => ({ uid: `${role}-1`, role, tier: 'free', memberships: [] })),
    };
    return adapter;
  };

  it('an admin omitting the admin-only required field is refused in the browser, nothing sent', async () => {
    const adapter = signedIn('admin');

    await expect(
      addImpl<Ticket>(makeService(adapter), 'rule_nine_tickets', { subject: 'Broken' }, schemas)
    ).rejects.toMatchObject({ code: 'validation-failed' });
    expect(adapter.add).not.toHaveBeenCalled();
  });

  it('a user omitting it passes the pre-check', async () => {
    const adapter = signedIn('user');

    await addImpl<Ticket>(makeService(adapter), 'rule_nine_tickets', { subject: 'Broken' }, schemas);

    expect(adapter.add).toHaveBeenCalledTimes(1);
    expect(adapter.add.mock.calls[0]?.[1]).not.toHaveProperty('priority');
  });

  it('an admin sending it is sent', async () => {
    const adapter = signedIn('admin');

    await addImpl<Ticket>(makeService(adapter), 'rule_nine_tickets', { subject: 'Broken', priority: 'high' }, schemas);

    expect(adapter.add.mock.calls[0]?.[1]).toMatchObject({ priority: 'high' });
  });
});

describe('writeCallerOf', () => {
  it("is the adapter's caller() when it has one, read once per call", async () => {
    const caller = { uid: 'a1', role: 'admin', tier: 'free', memberships: [] };
    const adapter = { ...makeAdapter(), caller: vi.fn(async () => caller) };

    await expect(writeCallerOf(makeService(adapter))).resolves.toBe(caller);
    expect(adapter.caller).toHaveBeenCalledTimes(1);
  });

  it('is the guest without caller() (an adapter writing through a server)', async () => {
    await expect(writeCallerOf(makeService(makeAdapter()))).resolves.toMatchObject({ uid: null, role: 'guest' });
  });
});
