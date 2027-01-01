/**
 * @fileoverview CrudService write operations
 * @description set / update / delete / add. Each validates, then runs through
 * `runWrite`: overlay in the store → access check and rate limit → resilient adapter
 * call (writes to one document one after the other) → cache update → overlay confirmed,
 * or removed on failure. `updateRow` / `removeRow` / `createRow` are shared with the
 * optimistic variants (`CrudService.optimistic.ts`).
 *
 * @version 0.2.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type { CrudCreateInput, dndevSchema } from '@donotdev/core';
import { generateUUID, prepareUpdate } from '@donotdev/core';

import {
  checkUniquenessFromCache,
  findCachedRow,
  updateListCaches,
} from './CrudService.cache';
import {
  auditCrud,
  decryptPiiRow,
  encryptPiiRow,
  runSerializedMutation,
  withResilience,
} from './CrudService.internal';
import { prepareNewRow, runWrite } from './CrudService.write';
import {
  entitySchemasOf,
  storedRowsFor,
  writeSchemasOf,
  writtenOf,
} from './CrudService.writeRules';
import { CRUD_OPERATION } from './types';
import type { CrudServiceInternal, MutationOptions } from './types';

/** Marks the overlay of an optimistic variant, so the UI can show the write as pending. */
const PENDING_MARK = { _optimistic: true };

export async function setImpl<T>(
  self: CrudServiceInternal,
  collection: string,
  id: string,
  input: T,
  _schema: dndevSchema<T>,
  options?: MutationOptions
): Promise<Record<string, unknown>> {
  const { schema, data } = await prepareNewRow<T>(self, collection, input, 'set');
  const previous = findCachedRow<T>(self.getQueryClient(), collection, id);

  return runWrite(
    self,
    collection,
    {
      kind: 'update',
      verb: 'save',
      schema,
      tracked: true,
      apply: (store) => store.updateOptimistic(collection, id, data, previous),
      revert: (store) => store.rejectUpdate(collection, id),
      write: async (adapter) => {
        const payload = encryptPiiRow(self, schema, data) as T;
        const written = await runSerializedMutation(self, collection, id, () =>
          withResilience(() =>
            adapter.set<T>(collection, id, payload, schema, {
              readSchema: options?.readSchema,
            })
          )
        );
        const stored = decryptPiiRow(self, schema, written);
        updateListCaches(
          self,
          collection,
          id,
          { ...data, ...stored, id },
          CRUD_OPERATION.SET
        );
        self.store?.getState().confirmUpdate(collection, id);
        auditCrud(self, 'crud.update', collection, id);
        return stored;
      },
    },
    options
  );
}

/**
 * Update one row (behind `update` and `updateOptimistic`).
 *
 * @param optimistic - Mark the overlay as pending and leave the collection's
 *   `loading` / `error` state alone
 * @returns `stored`: the values the backend returned; `merged`: the row as cached before
 *   the write, with the patch and the stored values over it
 */
export async function updateRow<T>(
  self: CrudServiceInternal,
  collection: string,
  id: string,
  patch: Partial<T>,
  options: MutationOptions | undefined,
  optimistic: boolean
): Promise<{ stored: Record<string, unknown>; merged: Record<string, unknown> }> {
  const values = patch as Record<string, unknown>;
  const storedRows = await storedRowsFor(
    self,
    collection,
    [{ id, patch: values }],
    entitySchemasOf(collection).get
  );
  const storedRow = storedRows.get(id);
  const schemas = await writeSchemasOf(self, collection, {
    op: 'update',
    values,
    stored: storedRow,
  });
  const prepared = prepareUpdate(schemas, { id, patch: values, stored: storedRow });
  const schema = schemas[prepared.schemaKey];
  const data = writtenOf(
    prepared,
    collection,
    optimistic ? 'updateOptimistic' : 'update'
  );
  const previous = findCachedRow<Record<string, unknown>>(
    self.getQueryClient(),
    collection,
    id
  );
  const merged = previous ? { ...previous, ...data } : { ...data, id };

  return runWrite(
    self,
    collection,
    {
      kind: 'update',
      verb: 'update',
      schema,
      tracked: !optimistic,
      apply: (store) =>
        store.updateOptimistic(
          collection,
          id,
          optimistic ? { ...merged, ...PENDING_MARK } : merged,
          previous
        ),
      revert: (store) => {
        store.rejectUpdate(collection, id);
        if (!previous) void self.invalidateCollection(collection);
      },
      write: async (adapter) => {
        const payload = encryptPiiRow(self, schema, data) as Partial<T>;
        const written = await runSerializedMutation(self, collection, id, () =>
          withResilience(() =>
            adapter.update<T>(collection, id, payload, {
              readSchema: options?.readSchema,
              stored: storedRow ?? previous,
            })
          )
        );
        const stored = decryptPiiRow(self, schema, written);
        updateListCaches(
          self,
          collection,
          id,
          { ...data, ...stored },
          CRUD_OPERATION.UPDATE
        );
        self.store?.getState().confirmUpdate(collection, id);
        auditCrud(self, 'crud.update', collection, id);
        return { stored, merged: { ...merged, ...stored } };
      },
    },
    options
  );
}

export async function updateImpl<T>(
  self: CrudServiceInternal,
  collection: string,
  id: string,
  patch: Partial<T>,
  _schema?: dndevSchema<T>,
  options?: MutationOptions
): Promise<Record<string, unknown>> {
  const { stored } = await updateRow(self, collection, id, patch, options, false);
  return stored;
}

/**
 * Delete one row (behind `delete` and `deleteOptimistic`).
 *
 * @param optimistic - Leave the collection's `loading` / `error` state alone
 */
export async function removeRow(
  self: CrudServiceInternal,
  collection: string,
  id: string,
  options: MutationOptions | undefined,
  optimistic: boolean
): Promise<void> {
  const previous = findCachedRow(self.getQueryClient(), collection, id);

  return runWrite(
    self,
    collection,
    {
      kind: 'delete',
      verb: 'delete',
      tracked: !optimistic,
      apply: (store) => {
        if (previous) store.deleteOptimistic(collection, id, previous);
      },
      revert: (store) => store.rejectDelete(collection, id),
      write: async (adapter) => {
        await runSerializedMutation(self, collection, id, () =>
          withResilience(() => adapter.delete(collection, id))
        );
        updateListCaches(self, collection, id, null, CRUD_OPERATION.DELETE);
        self.store?.getState().confirmDelete(collection, id);
        auditCrud(self, 'crud.delete', collection, id);
        self.security?.recordAnomaly?.(
          'bulk.deletes',
          self.currentUserId ?? undefined
        );
      },
    },
    options
  );
}

export async function deleteImpl(
  self: CrudServiceInternal,
  collection: string,
  id: string,
  options?: MutationOptions
): Promise<void> {
  return removeRow(self, collection, id, options, false);
}

/**
 * Create one row (behind `add` and `addOptimistic`).
 *
 * @param optimistic - Mark the overlay as pending and leave the collection's
 *   `loading` / `error` state alone
 * @returns The row's id and values; an existing row's id with the values given when a
 *   `findOrCreate` unique key matches a cached row (nothing written)
 */
export async function createRow<T>(
  self: CrudServiceInternal,
  collection: string,
  input: unknown,
  options: MutationOptions | undefined,
  optimistic: boolean
): Promise<{ id: string; row: Record<string, unknown> }> {
  const { schema, data, isDraft } = await prepareNewRow<T>(
    self,
    collection,
    input,
    optimistic ? 'addOptimistic' : 'add'
  );
  const cachedId = checkUniquenessFromCache(self, collection, data, schema, isDraft);
  if (cachedId) return { id: cachedId, row: { ...data, id: cachedId } };

  const tempId = `temp_${generateUUID()}`;

  return runWrite(
    self,
    collection,
    {
      kind: 'create',
      verb: 'create',
      schema,
      tracked: !optimistic,
      silent: options?.showErrorToast === false,
      apply: (store) =>
        store.addOptimistic(collection, tempId, {
          ...data,
          id: tempId,
          ...(optimistic && PENDING_MARK),
        }),
      revert: (store) => store.rejectOptimistic(collection, tempId),
      write: async (adapter) => {
        const payload = encryptPiiRow(self, schema, data) as T;
        const added = await withResilience(() =>
          adapter.add<T>(collection, payload, schema, {
            readSchema: options?.readSchema,
          })
        );
        const row = decryptPiiRow(self, schema, added.data);
        updateListCaches(self, collection, added.id, row, CRUD_OPERATION.ADD);
        self.store
          ?.getState()
          .confirmOptimistic(collection, tempId, added.id, row);
        auditCrud(self, 'crud.create', collection, added.id);
        return { id: added.id, row };
      },
    },
    options
  );
}

export async function addImpl<T extends Record<string, unknown>>(
  self: CrudServiceInternal,
  collection: string,
  input: CrudCreateInput<T>,
  _schema: dndevSchema<T>,
  options?: MutationOptions
): Promise<string> {
  const { id } = await createRow<T>(self, collection, input, options, false);
  return id;
}
