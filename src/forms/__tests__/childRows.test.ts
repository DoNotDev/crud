// packages/features/crud/src/forms/__tests__/childRows.test.ts

import { describe, expect, it } from 'vitest';

import {
  apartmentEntity,
  editableModesEntity,
  orderLineEntity as lineEntity,
  productCostEntity as secretEntity,
  productEntity,
  productOfferEntity as offerEntity,
  soldOrderLineEntity,
} from '@dndev/test-entities';

import {
  EMPTY_CHILD_EDITS,
  applyChildEdits,
  childEditsErrors,
  countChildEdits,
  parentCollectionOf,
  parseChildEdits,
  rebaseChildEdits,
  reconcileChildEdits,
  removeChildRows,
  setChildValues,
  schemasOf,
  settleChildEdits,
  writableFields,
  writeChildEdits,
} from '../childRows';
import type { ChildBulkWrite } from '../childRows';
import { extensionFields, resolveExtensions } from '../extend';
import { callerAs } from '../../__tests__/fixtures/callers';

const saved = [
  { id: 'l1', orderId: 'o1', productId: 'p1', quantity: 1 },
  { id: 'l2', orderId: 'o1', productId: 'p2', quantity: 2 },
];
const parent = { field: 'orderId', value: 'o1' };

type Call = Parameters<ChildBulkWrite>;
/** A server for writeChildEdits: records each call; inserts get `<collection>-srv-<n>`; `refuse` lists failures per collection. */
function server(refuse: Record<string, Array<{ op: 'insert' | 'update' | 'delete'; id?: string; index?: number; i18nKey?: string; reason?: string }>> = {}) {
  const calls: Call[] = [];
  const write: ChildBulkWrite = async (collection, ops, schemas) => {
    calls.push([collection, ops, schemas]);
    const failed = (refuse[collection] ?? []).map((failure) => ({ ...failure, error: 'raw backend text' }));
    const failedInserts = new Set(failed.filter((f) => f.op === 'insert').map((f) => f.index));
    const failedIds = new Set(failed.flatMap((f) => (f.id ? [f.id] : [])));
    return {
      insertedIds: (ops.inserts ?? []).flatMap((_row, index) =>
        failedInserts.has(index) ? [] : [`${collection}-srv-${index + 1}`]
      ),
      updatedIds: (ops.updates ?? []).map((u) => u.id).filter((id) => !failedIds.has(id)),
      deletedIds: (ops.deletes ?? []).filter((id) => !failedIds.has(id)),
      failed,
    };
  };
  return { calls, write };
}

describe('child rows edits', () => {
  it('applies changes, added and removed rows', () => {
    const edits = {
      changes: { l1: { quantity: 5 } },
      added: [{ id: 'n1', orderId: 'o1', productId: 'p3', quantity: 3 }],
      removed: ['l2'],
    };
    const { base, items } = applyChildEdits(saved, edits);
    expect(base.map((row) => row.id)).toEqual(['l1', 'n1']);
    expect(items[0]).toMatchObject({ id: 'l1', quantity: 5 });
    expect(base[0]).toMatchObject({ quantity: 1 });
    expect(countChildEdits(edits)).toBe(3);
  });

  it('drops a value set back to the saved one', () => {
    const edited = setChildValues(EMPTY_CHILD_EDITS, saved[0]!, { quantity: 4 });
    expect(edited.changes).toEqual({ l1: { quantity: 4 } });
    expect(setChildValues(edited, saved[0]!, { quantity: 1 }).changes).toEqual({});
  });

  it('removes added rows and marks saved ones', () => {
    const edits = {
      changes: { n1: { quantity: 2 }, l1: { quantity: 9 } },
      added: [{ id: 'n1', orderId: 'o1' }],
      removed: [],
    };
    expect(removeChildRows(edits, ['n1', 'l1'])).toEqual({ changes: {}, added: [], removed: ['l1'] });
  });

  it('settles edits against the saved rows (written rows leave, unknown rows drop)', () => {
    const edits = {
      changes: { l1: { quantity: 1 }, l2: { quantity: 7 }, gone: { quantity: 1 }, n1: { quantity: 4 } },
      added: [{ id: 'n1', orderId: 'o1', productId: 'p3', quantity: 3 }, { id: 'n2', orderId: 'o1' }],
      removed: ['l9'],
    };
    const now = [...saved, { id: 'n1', orderId: 'o1', productId: 'p3', quantity: 3 }];
    expect(reconcileChildEdits(edits, now)).toEqual({
      changes: { l2: { quantity: 7 }, n1: { quantity: 4 } },
      added: [{ id: 'n2', orderId: 'o1' }],
      removed: [],
    });
    const settled = { changes: { l2: { quantity: 7 } }, added: [], removed: [] };
    expect(reconcileChildEdits(settled, saved)).toBe(settled);
  });

  it('keeps only edits made while a write was in flight', () => {
    const submitted = { changes: { l1: { quantity: 5 } }, added: [{ id: 'n1', orderId: 'o1' }], removed: ['l2'] };
    expect(rebaseChildEdits(submitted, submitted)).toBe(EMPTY_CHILD_EDITS);
    const later = { changes: { l1: { quantity: 6 }, n1: { quantity: 2 } }, added: [{ id: 'n1', orderId: 'o1' }], removed: ['l2'] };
    expect(rebaseChildEdits(later, submitted)).toEqual({
      changes: { l1: { quantity: 6 }, n1: { quantity: 2 } },
      added: [],
      removed: [],
    });
  });
});

describe('child rows from a draft (untrusted)', () => {
  it('keeps writable, well-typed values and forces the parent', () => {
    const edits = parseChildEdits({ entity: lineEntity, parent }, {
      changes: { l1: { quantity: 3, note: 'x', id: 'hack', unknown: 1 }, l2: { quantity: 'many' } },
      added: [{ id: 'n1', orderId: 'other', productId: 'p3', quantity: 2, note: 'y' }],
      removed: ['l2', 'n1'],
    }, callerAs('admin'));
    expect(edits).toEqual({
      changes: { l1: { quantity: 3 } },
      added: [{ id: 'n1', orderId: 'o1', productId: 'p3', quantity: 2 }],
      removed: ['l2'],
    });
  });

  it('rejects a foreign shape and ids that are not record ids', () => {
    expect(() => parseChildEdits({ entity: lineEntity, parent }, { rows: [] }, callerAs('admin'))).toThrow();
    expect(() => parseChildEdits({ entity: lineEntity, parent }, { changes: {}, added: [], removed: ['a b'] }, callerAs('admin'))).toThrow();
  });

  it('drops what the viewer may not do (entity access)', () => {
    expect(parseChildEdits({ entity: lineEntity, parent }, {
      changes: { l1: { quantity: 3 } },
      added: [{ id: 'n1', productId: 'p3', quantity: 2 }],
      removed: ['l2'],
    }, callerAs('user'))).toBe(EMPTY_CHILD_EDITS);
  });
});

describe('child rows validation and writes', () => {
  const stored = new Map(saved.map((row) => [row.id, { ...row, status: 'available' }]));

  it('checks the resulting row (stored + edits) against the schema of its status', () => {
    const errors = childEditsErrors({ entity: lineEntity, savedRows: stored }, {
      changes: { l1: { quantity: 'many' }, l2: { quantity: null } },
      added: [{ id: 'n1', orderId: 'o1', quantity: 2, status: 'available' }],
      removed: [],
    }, callerAs('admin'));
    expect(errors).toEqual({
      n1: { productId: 'required' },
      l1: { quantity: 'invalid' },
      // available row: a required field cleared is flagged
      l2: { quantity: 'required' },
    });
    expect(childEditsErrors({ entity: lineEntity, savedRows: stored }, { changes: { l1: { quantity: 4 } }, added: [], removed: [] }, callerAs('admin'))).toEqual({});
  });

  it('an edit keeping the status is an update: only the changed fields are checked', () => {
    // Legacy row with a required field missing: editing another field does not flag it
    const legacy = new Map([['l1', { id: 'l1', orderId: 'o1', productId: null, quantity: 1, status: 'available' }]]);
    expect(childEditsErrors({ entity: lineEntity, savedRows: legacy }, {
      changes: { l1: { quantity: 3 } },
      added: [],
      removed: [],
    }, callerAs('admin'))).toEqual({});
    expect(childEditsErrors({ entity: lineEntity, savedRows: legacy }, {
      changes: { l1: { quantity: null } },
      added: [],
      removed: [],
    }, callerAs('admin'))).toEqual({ l1: { quantity: 'required' } });
  });

  it('a draft row is checked leniently (draft schema)', () => {
    const drafts = new Map([['l1', { ...saved[0]!, status: 'draft' }]]);
    expect(childEditsErrors({ entity: lineEntity, savedRows: drafts }, {
      changes: { l1: { quantity: null, productId: null } },
      added: [{ id: 'n1', orderId: 'o1', status: 'draft' }],
      removed: [],
    }, callerAs('admin'))).toEqual({});
  });

  it('an edit that publishes is checked with the full schema', () => {
    const drafts = new Map([['l1', { id: 'l1', orderId: 'o1', productId: null, quantity: 1, status: 'draft' }]]);
    expect(childEditsErrors({ entity: lineEntity, savedRows: drafts }, {
      changes: { l1: { status: 'available' } },
      added: [],
      removed: [],
    }, callerAs('admin'))).toEqual({ l1: { productId: 'required' } });
  });

  // Regression: a soft delete of a draft (→ deleted) checked the merged draft row
  // against the update schema, while the server checks only the sent fields
  // (entersVisibleStatus: deleted is hidden like draft).
  it('a soft delete of a draft is relaxed like the server: only the changed fields', () => {
    const drafts = new Map([['l1', { id: 'l1', orderId: 'o1', productId: null, quantity: null, status: 'draft' }]]);
    expect(childEditsErrors({ entity: lineEntity, savedRows: drafts }, {
      changes: { l1: { status: 'deleted' } },
      added: [],
      removed: [],
    }, callerAs('admin'))).toEqual({});
  });

  // CRUD rules 2 and 5: only leaving a status that may hold an incomplete row (draft,
  // deleted: STATUS_MATRIX holdIncomplete) checks the whole record; available → sold is
  // an update of what changes, so the legacy empty productId is not checked.
  it('an edit from one visible status to another checks only what changes', () => {
    const legacy = new Map([['l1', { id: 'l1', orderId: 'o1', productId: null, quantity: 1, status: 'available' }]]);
    const sold = soldOrderLineEntity;
    expect(childEditsErrors({ entity: sold, savedRows: legacy }, {
      changes: { l1: { status: 'sold' } },
      added: [],
      removed: [],
    }, callerAs('admin'))).toEqual({});
    expect(childEditsErrors({ entity: sold, savedRows: legacy }, {
      changes: { l1: { status: 'deleted' } },
      added: [],
      removed: [],
    }, callerAs('admin'))).toEqual({});
  });

  it('writes the rows with one bulk: inserts without id (server ids), removed rows not updated', async () => {
    const { calls, write } = server();
    const result = await writeChildEdits({ entity: lineEntity, parent }, {
      changes: { l1: { quantity: 4 }, n1: { quantity: 9 }, l2: { quantity: 1 } },
      added: [{ id: 'n1', productId: 'p3', quantity: 2 }],
      removed: ['l2'],
    }, callerAs('admin'), write);
    expect(calls).toHaveLength(1);
    const [collection, ops, schemas] = calls[0]!;
    expect(collection).toBe('order_lines');
    expect(ops).toEqual({
      inserts: [expect.objectContaining({ productId: 'p3', quantity: 9, orderId: 'o1' })],
      updates: [{ id: 'l1', patch: { quantity: 4 } }],
      deletes: ['l2'],
    });
    expect(ops.inserts![0]).not.toHaveProperty('id');
    expect(schemas).toBe(schemasOf(lineEntity));
    expect(result.insertedIds).toEqual({ n1: 'order_lines-srv-1' });
    expect(result.refused).toEqual({});
  });

  it('reports the app rule code of a refused row (never its raw text)', async () => {
    const { write } = server({ order_lines: [{ op: 'update', id: 'l1', reason: 'publish_blocked' }] });
    const edits = { changes: { l1: { quantity: 4 } }, added: [], removed: [] };
    const result = await writeChildEdits({ entity: lineEntity, parent }, edits, callerAs('admin'), write);
    expect(result.refused['l1']).toEqual({ quantity: { reason: 'publish_blocked' } });
    expect(JSON.stringify(result.refused)).not.toContain('raw backend text');
  });

  it('saves as much as it can: refused rows stay, their sent cells reported (i18n key, never raw text)', async () => {
    const { write } = server({ order_lines: [{ op: 'update', id: 'l1', i18nKey: 'crud:checks.min' }, { op: 'insert', index: 0 }] });
    const edits = {
      changes: { l1: { quantity: 4 }, l2: { quantity: 5 } },
      added: [{ id: 'n1', orderId: 'o1', productId: 'p3', quantity: 2 }],
      removed: [],
    };
    const result = await writeChildEdits({ entity: lineEntity, parent }, edits, callerAs('admin'), write);
    expect(result.refused['l1']).toEqual({ quantity: { i18nKey: 'crud:checks.min' } });
    expect(Object.keys(result.refused['n1']!)).toEqual(expect.arrayContaining(['productId', 'quantity']));
    expect(JSON.stringify(result)).not.toContain('raw backend text');
    expect(result.written).toEqual({ changes: { l2: { quantity: 5 } }, added: [], removed: [] });
    expect(settleChildEdits(edits, result)).toEqual({
      changes: { l1: { quantity: 4 } },
      added: [{ id: 'n1', orderId: 'o1', productId: 'p3', quantity: 2 }],
      removed: [],
    });
  });
});

describe('child rows with a 1:1 extension', () => {
  const extensions = resolveExtensions(
    productEntity,
    { offer: { entity: offerEntity, field: 'productId' }, secret: { entity: secretEntity, field: 'productId' } },
    callerAs('admin')
  );
  const context = { entity: productEntity, extensions, extensionIds: { p1: { offer: 'o1' } } };

  it('resolves extensions for the viewer and rejects bad specs', () => {
    expect(extensions.map((ext) => [ext.key, ext.readable])).toEqual([['offer', true], ['secret', false]]);
    expect(() => resolveExtensions(productEntity, { name: { entity: offerEntity, field: 'productId' } }, callerAs('admin'))).toThrow(/must not/);
    expect(() => resolveExtensions(productEntity, { offer: { entity: offerEntity, field: 'price' } }, callerAs('admin'))).toThrow(/not a reference/);
    expect(() => resolveExtensions(productEntity, { offer: { entity: offerEntity, field: 'productId', required: true } }, callerAs('admin'))).toThrow(/"required" is for the AI entity verbs/);
  });

  it('writes the rows, then each extension linked to the rows\' server ids', async () => {
    const { calls, write } = server();
    await writeChildEdits(context, {
      changes: { p1: { 'offer.price': 12, name: 'Renamed' }, p2: { 'offer.price': 8 } },
      added: [{ id: 'n1', name: 'New', 'offer.price': 5 }],
      removed: [],
    }, callerAs('admin'), write);
    expect(calls.map(([collection]) => collection)).toEqual(['products', 'product_offers']);
    expect(calls[0]![1]).toMatchObject({
      inserts: [{ name: 'New' }],
      updates: [{ id: 'p1', patch: { name: 'Renamed' } }],
    });
    expect(calls[0]![1].inserts![0]).not.toHaveProperty('id');
    expect(calls[0]![1].inserts![0]).not.toHaveProperty('offer.price');
    expect(calls[1]![1]).toMatchObject({
      updates: [{ id: 'o1', patch: { price: 12 } }],
      inserts: [
        { productId: 'products-srv-1', price: 5 },
        { productId: 'p2', price: 8 },
      ],
    });
    expect(calls[1]![1].inserts!.every((row) => !('id' in row))).toBe(true);
    await expect(writeChildEdits(context, { changes: { p1: { 'nope.x': 1 } }, added: [], removed: [] }, callerAs('admin'), write)).rejects.toThrow(/no extension/);
  });

  it('extend.where: one row among several, checked, inserted with its values, never a field', async () => {
    const defaultOffer = {
      ...offerEntity,
      fields: { ...offerEntity.fields, isDefault: { name: 'isDefault', label: 'isDefault', type: 'switch', visibility: 'admin' } },
    } as typeof offerEntity;
    const [offer] = resolveExtensions(productEntity, { offer: { entity: defaultOffer, field: 'productId', where: { isDefault: true } } }, callerAs('admin'));
    expect(offer!.where).toEqual({ isDefault: true });
    expect(extensionFields(offer!, callerAs('admin'), 'create').map((field) => field.name)).not.toContain('offer.isDefault');
    expect(() => resolveExtensions(productEntity, { offer: { entity: defaultOffer, field: 'productId', where: { nope: true } } }, callerAs('admin'))).toThrow(/where/);
    expect(() => resolveExtensions(productEntity, { offer: { entity: defaultOffer, field: 'productId', where: { productId: 'p1' } } }, callerAs('admin'))).toThrow(/where/);
    const { calls, write } = server();
    await writeChildEdits({ entity: productEntity, extensions: [offer!], extensionIds: {} }, {
      changes: { p2: { 'offer.price': 8 } }, added: [], removed: [],
    }, callerAs('admin'), write);
    expect(calls.find(([collection]) => collection === 'product_offers')![1]).toMatchObject({ inserts: [{ productId: 'p2', price: 8, isDefault: true }] });
  });

  it('a new row written whose extension was refused becomes a saved row with the extension still pending', async () => {
    const { write } = server({ product_offers: [{ op: 'insert', index: 0 }] });
    const edits = { changes: {}, added: [{ id: 'n1', name: 'New', 'offer.price': 5 }], removed: [] };
    const result = await writeChildEdits(context, edits, callerAs('admin'), write);
    expect(result.insertedIds).toEqual({ n1: 'products-srv-1' });
    expect(result.refused).toEqual({ 'products-srv-1': { 'offer.price': {} } });
    expect(settleChildEdits(edits, result)).toEqual({
      changes: { 'products-srv-1': { 'offer.price': 5 } },
      added: [],
      removed: [],
    });
  });

  it('a refused row is not followed by its extension insert', async () => {
    const { calls, write } = server({ products: [{ op: 'insert', index: 0 }] });
    const result = await writeChildEdits(context, {
      changes: {},
      added: [{ id: 'n1', name: 'New', 'offer.price': 5 }],
      removed: [],
    }, callerAs('admin'), write);
    expect(calls.map(([collection]) => collection)).toEqual(['products']);
    expect(result.insertedIds).toEqual({});
    expect(result.refused['n1']).toBeDefined();
  });

  it('validates extensions merged with their stored row (a missing one: inserted, full create schema)', () => {
    const storedProducts = new Map<string, Record<string, unknown> & { id: string }>([
      ['p1', { id: 'p1', name: 'Toner', status: 'available', offer: { id: 'o1', productId: 'p1', price: 10, status: 'available' } }],
      ['p2', { id: 'p2', name: 'Cream', status: 'available', offer: null }],
    ]);
    const merged = { ...context, savedRows: storedProducts };
    expect(childEditsErrors(merged, {
      changes: { p1: { 'offer.price': null }, p2: { name: 'Renamed' } },
      added: [{ id: 'n1', name: 'New', status: 'available' }],
      removed: [],
    }, callerAs('admin'))).toEqual({
      n1: { 'offer.price': 'required' },
      p1: { 'offer.price': 'required' },
    });
    // The stored extension supplies the untouched required values.
    expect(childEditsErrors(merged, { changes: { p1: { name: 'Renamed' } }, added: [], removed: [] }, callerAs('admin'))).toEqual({});
  });

  // REGRESSION (shopkb 2026-12-07): an extension mirroring its link field (offer.productStatus
  // mirrors productId) threw on the first edit: the link field is dropped for validation, and the
  // mirror then named a field the entity no longer had.
  it('validates an extension whose mirror reads its link field', () => {
    const mirrored = {
      ...offerEntity,
      fields: { ...offerEntity.fields, productStatus: { name: 'productStatus', label: 'productStatus', type: 'text', visibility: 'user', mirror: { of: 'productId', field: 'status' } } },
    } as typeof offerEntity;
    const [offer] = resolveExtensions(productEntity, { offer: { entity: mirrored, field: 'productId' } }, callerAs('admin'));
    const storedProducts = new Map<string, Record<string, unknown> & { id: string }>([
      ['p1', { id: 'p1', name: 'Toner', status: 'available', offer: { id: 'o1', productId: 'p1', price: 10, status: 'available', productStatus: 'available' } }],
    ]);
    const mirroredContext = { ...context, extensions: [offer!], savedRows: storedProducts };
    expect(childEditsErrors(mirroredContext, { changes: { p1: { 'offer.price': 11.5 } }, added: [], removed: [] }, callerAs('admin'))).toEqual({});
    expect(childEditsErrors(mirroredContext, { changes: { p1: { 'offer.price': null } }, added: [], removed: [] }, callerAs('admin'))).toEqual({ p1: { 'offer.price': 'required' } });
  });

  it('keeps extension fields of drafts only where the viewer may write them', () => {
    expect(parseChildEdits(context, {
      changes: { p1: { 'offer.price': 3, 'offer.productId': 'x', 'secret.cost': 1, 'offer.price2': 1 } },
      added: [],
      removed: [],
    }, callerAs('admin')).changes).toEqual({ p1: { 'offer.price': 3 } });
  });
});

// Regression (design 3.4 / B10): write eligibility and the reference predicate come
// from the entity descriptor.
describe('child rows from the entity descriptor', () => {
  it('writes computed fields and i18n companions, never editable: false or generated ones', () => {
    const fields = writableFields(editableModesEntity, callerAs('admin'), 'edit');
    expect(fields.has('total')).toBe(true);
    expect(fields.has('titleI18n')).toBe(true);
    expect(fields.has('code')).toBe(false);
    expect(fields.has('revision')).toBe(false);
    expect(fields.has('createdAt')).toBe(false);
  });

  it('takes a custom-type field with validation.reference as the parent reference', () => {
    expect(parentCollectionOf(apartmentEntity, 'owner_ref')).toBe('owners');
    expect(() => parentCollectionOf(editableModesEntity, 'title')).toThrow(/not a reference field/);
  });

  // One status rule: an edit of a stored draft without a status change is a draft write.
  it('checks an edit of a stored draft with the draft schema (merged row)', () => {
    const drafts = new Map([['l1', { id: 'l1', orderId: 'o1', productId: null, quantity: 1, status: 'draft' }]]);
    expect(childEditsErrors({ entity: lineEntity, savedRows: drafts }, {
      changes: { l1: { quantity: 'many' } },
      added: [],
      removed: [],
    }, callerAs('admin'))).toEqual({ l1: { quantity: 'invalid' } });
  });
});

