/**
 * @fileoverview The form demands what its caller must send (CRUD rule 9)
 * @description A form validates with `writeSchemasFor` and its signed-in caller, as the
 * server does with the verified caller: a required field only an admin may write is
 * demanded from an admin, never from a user (even when the user's form holds it).
 */

import { describe, expect, it } from 'vitest';

import { conditionalAddressEntity } from '@dndev/test-entities';
import { defineEntity } from '@donotdev/core';
import type { Caller } from '@donotdev/core';

import { createConditionAwareResolver } from '../conditionAwareResolver';
import { writableFields } from '../writableFields';

/** Users create; `priority` is required and only an admin writes it. */
const ticketEntity = defineEntity({
  name: 'FormTicket',
  collection: 'form_tickets',
  access: { create: 'user', read: 'user', update: 'admin', delete: 'admin' },
  fields: {
    subject: { name: 'subject', label: 'subject', type: 'text', visibility: 'user', validation: { required: true } },
    priority: { name: 'priority', label: 'priority', type: 'text', visibility: 'user', validation: { required: true }, editable: 'admin' },
  },
});

const caller = (role: 'user' | 'admin'): Caller => ({ uid: `${role}-1`, role, tier: 'free', memberships: [] });
const t = (key: string) => key;

/** Field names with an error when `caller` submits `values` on a create form writing `written`. */
async function errorsOf(who: Caller, values: Record<string, unknown>, written: ReadonlySet<string>) {
  const resolve = createConditionAwareResolver(ticketEntity, 'create', written, { caller: who, rules: ticketEntity }, t);
  const result = await resolve({ status: 'available', ...values }, undefined, { fields: {}, shouldUseNativeValidation: false });
  return Object.keys(result.errors).sort();
}

describe('entity form create — CRUD rule 9', () => {
  it('demands the admin-only required field from an admin', async () => {
    const admin = caller('admin');
    expect(await errorsOf(admin, { subject: 'Broken' }, writableFields(ticketEntity, admin, 'create'))).toEqual(['priority']);
  });

  it('does not demand it from a user', async () => {
    const user = caller('user');
    expect(await errorsOf(user, { subject: 'Broken' }, writableFields(ticketEntity, user, 'create'))).toEqual([]);
  });

  it('does not demand it from a user whose form holds the field', async () => {
    expect(await errorsOf(caller('user'), { subject: 'Broken' }, new Set(['subject', 'priority']))).toEqual([]);
  });

  it('still demands the required fields the user may write', async () => {
    const user = caller('user');
    expect(await errorsOf(user, {}, writableFields(ticketEntity, user, 'create'))).toEqual(['subject']);
  });
});

describe('entity form edit — a field the edit makes required', () => {
  const who = caller('user');
  const errorsOfEdit = async (base: Record<string, unknown>, edit: Record<string, unknown>) => {
    const stored = { id: 'a1', status: 'available', createdById: who.uid, city: null, note: null, ...base };
    const resolve = createConditionAwareResolver(
      conditionalAddressEntity, 'edit', writableFields(conditionalAddressEntity, who, 'edit', stored), { caller: who, rules: conditionalAddressEntity }, t, stored
    );
    const result = await resolve({ ...stored, ...edit }, undefined, { fields: {}, shouldUseNativeValidation: false });
    return Object.entries(result.errors).map(([name, error]) => [name, error?.message]);
  };

  it('demands it although its own value did not change', async () => {
    expect(await errorsOfEdit({ sameAddress: true }, { sameAddress: false })).toEqual([['city', 'crud:text.required']]);
  });

  it('a row stored without it takes another change', async () => {
    expect(await errorsOfEdit({ sameAddress: false }, { note: 'n' })).toEqual([]);
  });
});
