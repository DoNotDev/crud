/**
 * @fileoverview CrudService bulk orchestration
 * @description Service-layer implementation of `bulk()` — many rows of
 * add/update/delete in as few adapter round-trips as possible, with partial
 * success (rows that are written stay written; failures are reported per row
 * in `BulkResult.failed`). Mirrors the sequencing of
 * {@link addImpl} / {@link updateImpl} / {@link deleteImpl} but folds all three
 * buckets into one adapter call, one audit entry, one rate-limit check, and
 * one toast. See `BULK_CRUD_TODO.md` §1-§10 for the binding contract.
 *
 * Extracted into its own file to keep `CrudService.mutations.ts` below the
 * 500-LOC cap and to make the bulk control flow inspectable in isolation. The
 * local state of a call (optimistic apply, confirm, revert) lives in
 * `CrudService.bulkCache.ts`, the refetch queue in `CrudService.bulkReconciliation.ts`.
 *
 * @version 0.2.0
 * @since 0.2.0
 * @author AMBROISE PARK Consulting
 */

import { toast } from '@donotdev/components';
import type {
  BulkOperations,
  BulkResult,
  CrudCreateInput,
  dndevSchema,
} from '@donotdev/core';
import {
  BulkCollisionError,
  detectBulkCollisions,
  DEFAULT_CRUD_TIMEOUT,
  getI18nInstance,
  handleError,
  prepareCreate,
  prepareUpdate,
  validateBulkOutcome,
  withTimeout,
} from '@donotdev/core';

import { createBulkCache, snapshotPreviousData } from './CrudService.bulkCache';
import { createBulkReconciliation } from './CrudService.bulkReconciliation';
import { refetchRows } from './CrudService.cache';
import {
  assertCanAccess,
  ensureAdapter,
  encryptPiiRow,
  rateLimitKey,
  shouldShowSuccessToast,
} from './CrudService.internal';
import { toastWrite } from './CrudService.write';
import { callerSchemasOf, entitySchemasOf, storedRowsFor, writeCallerOf, writtenOf } from './CrudService.writeRules';
import type { CrudServiceInternal, MutationOptions } from './types';

/**
 * Schemas a caller may pass with a bulk (0.2 API). The CRUD rules run on the entity's
 * own schemas (`callerSchemasOf(collection, …)`, rule 9 for the write's caller), whatever is passed
 * here.
 *
 * @version 0.4.0
 * @since 0.2.0
 */
export interface BulkSchemas<T extends Record<string, unknown>> {
  create?: dndevSchema<T>;
  draft?: dndevSchema<T>;
  update?: dndevSchema<T>;
}

/**
 * Bulk CRUD: inserts + updates + deletes in one adapter call, partial success.
 *
 * Applies optimistic state (CrudStore overlay + document caches), calls the adapter
 * once under timeout (no replay) with the entity's read schema, then confirms the rows
 * the adapter wrote: each is patched into every cached query of the collection
 * (`updateListCaches`: placed by the query's filter and sort, temporary id → server
 * id, `total` ±1) before its overlay is removed, so nothing flashes and nothing is
 * refetched. The cached row is the stored row when the backend returns it
 * (`insertedRows` / `updatedRows`, PII decrypted), else the values written. The rows
 * it reports in `failed` are reverted (written rows are never undone; refused rows
 * were never patched in, so no refetch). A thrown, timed-out or malformed
 * acknowledgement, or a failure while confirming, leaves the outcome unknown: remove
 * optimistic state and refetch; late raw settlement triggers another authoritative
 * refetch. Emits a single audit entry, a single
 * rate-limit check, and one toast (error when some rows failed).
 *
 * **Concurrency contract.** `bulk()` does not acquire the per-(collection,id)
 * locks used by single-row mutations (`runSerializedMutation`). A concurrent
 * single-row mutation on an id that also appears in this bulk runs in parallel
 * with the bulk and the last-write-wins at the adapter layer. Callers that
 * need strict ordering must coordinate at a higher level or route everything
 * through `bulk()`.
 *
 * @param self - CrudService instance (DI).
 * @param collection - Target collection.
 * @param ops - Bulk operations. Empty payload short-circuits with no side effects.
 * @param schemas - Write schemas: insert and update-patch validation + PII resolution.
 * @param options - Optional mutation options (toast suppression).
 * @returns Written ids per bucket (input order) and the rows that failed.
 * @throws {BulkCollisionError} Same id in two mutually-exclusive buckets.
 *   Surfaced **before** any side effect (no rate-limit, no optimistic, no adapter call).
 * @throws {DoNotDevError} `validation-failed`: an insert or update patch fails the CRUD rules
 *   schema, or a draft published misses a required field — before any optimistic state or write.
 * @throws {Error} Adapter/acknowledgement errors — surfaced after local cleanup and refetch.
 *
 * @example
 * ```typescript
 * await bulkImpl(service, 'events', {
 *   inserts: [{ title: 'A' }, { title: 'B' }],
 *   updates: [{ id: 'e1', patch: { title: 'renamed' } }],
 *   deletes: ['e2', 'e3'],
 * }, { create: createSchema, update: updateSchema });
 * // → one audit entry, one toast, one adapter round-trip
 * ```
 *
 * @version 0.4.0
 * @since 0.2.0
 */
export async function bulkImpl<T extends Record<string, unknown>>(
  self: CrudServiceInternal,
  collection: string,
  ops: BulkOperations<T>,
  _schemas: BulkSchemas<T>,
  options?: MutationOptions
): Promise<BulkResult> {
  const collision = detectBulkCollisions({
    inserts: ops.inserts as Array<{ id?: string; [k: string]: unknown }>,
    updates: ops.updates,
    deletes: ops.deletes,
  });
  if (collision.where !== null) {
    throw new BulkCollisionError(collision.collisions, collision.where);
  }

  const inserts = ops.inserts ?? [];
  const updates = ops.updates ?? [];
  const deletes = ops.deletes ?? [];

  if (inserts.length === 0 && updates.length === 0 && deletes.length === 0) {
    return { insertedIds: [], updatedIds: [], deletedIds: [], failed: [] };
  }

  const adapter = await ensureAdapter(self);

  const schemas = entitySchemasOf(collection);
  const touchedIds = [...updates.map((u) => u.id), ...deletes];
  const previousSnapshot = snapshotPreviousData<T>(
    self,
    collection,
    touchedIds
  );
  const updateRows = updates.map(({ id, patch }) => ({
    id,
    patch: patch as Record<string, unknown>,
  }));
  const storedRows = await storedRowsFor(self, collection, updateRows, schemas.get);
  const caller = await writeCallerOf(self);
  const insertSchemas = inserts.map((row) =>
    callerSchemasOf(collection, { op: 'create', values: row as Record<string, unknown>, caller })
  );
  const updateSchemas = updateRows.map(({ id, patch }) =>
    callerSchemasOf(collection, { op: 'update', values: patch, stored: storedRows.get(id), caller })
  );
  const preparedInserts = inserts.map((row, index) =>
    prepareCreate(insertSchemas[index]!, row as Record<string, unknown>)
  );
  const preparedUpdates = updateRows.map(({ id, patch }, index) =>
    prepareUpdate(updateSchemas[index]!, { id, patch, stored: storedRows.get(id) })
  );
  const insertSchemaOf = preparedInserts.map((prepared, index) => insertSchemas[index]![prepared.schemaKey]);
  const updateSchemaOf = preparedUpdates.map((prepared, index) => updateSchemas[index]![prepared.schemaKey]);
  const accessSchemas = new Set<dndevSchema<unknown>>([...insertSchemaOf, ...updateSchemaOf]);
  if (accessSchemas.size === 0) accessSchemas.add(schemas.update);
  for (const schema of accessSchemas) assertCanAccess(adapter, collection, schema);

  if (self.security) {
    await self.security.checkRateLimit(rateLimitKey(self, collection), 'write');
  }

  const writtenInserts = preparedInserts.map((prepared, index) => {
    const written = writtenOf(prepared, collection, 'bulk.insert');
    const clientId = (inserts[index] as Record<string, unknown>).id;
    return typeof clientId === 'string' ? { ...written, id: clientId } : written;
  });
  const encryptedInserts = writtenInserts.map(
    (row, index) => encryptPiiRow(self, insertSchemaOf[index], row) as CrudCreateInput<T>
  );

  const writtenUpdates = preparedUpdates.map((prepared) =>
    writtenOf(prepared, collection, 'bulk.update')
  );
  const encryptedUpdates = writtenUpdates.map((patchRecord, index) => {
    const patch = encryptPiiRow(self, updateSchemaOf[index], patchRecord) as Partial<T>;
    const { id, expectedUpdatedAt } = updates[index]!;
    return { id, patch, ...(expectedUpdatedAt !== undefined && { expectedUpdatedAt }) };
  });

  const local = createBulkCache<T>(self, collection, {
    inserts,
    updates,
    deletes,
    previous: previousSnapshot,
    writtenInserts,
    writtenUpdates,
    insertSchemas: insertSchemaOf,
    updateSchemas: updateSchemaOf,
  });
  let startedWrite: Promise<BulkResult> | undefined;
  let committedResult: BulkResult | undefined;
  const attempt = { settled: false, late: false };
  const reconcile = createBulkReconciliation(self, 'bulk.lateReconciliation');
  const onLateSettlement = () => { void reconcile(collection); };

  try {
    if (self.store) {
      self.store.getState().setLoading(collection, true);
      self.store.getState().setError(collection, null);
    }
    local.apply();

    const payload: BulkOperations<T> = {
      inserts: encryptedInserts,
      updates: encryptedUpdates,
      deletes,
    };
    startedWrite = Promise.resolve().then(() =>
      adapter.bulk<T>(collection, payload, undefined, { readSchema: schemas.get })
    );
    const settled = () => {
      attempt.settled = true;
      if (attempt.late) onLateSettlement();
    };
    void startedWrite.then(settled, settled);
    let acknowledgement: BulkResult;
    try {
      acknowledgement = await withTimeout(startedWrite, DEFAULT_CRUD_TIMEOUT);
    } finally {
      if (!attempt.settled) attempt.late = true;
    }
    const result = validateBulkOutcome(payload, acknowledgement);
    committedResult = result;

    local.confirm(result);
    const conflicted = result.failed.flatMap((failure) =>
      failure.op === 'update' && failure.code === 'conflict' ? [failure.id] : []
    );
    if (conflicted.length > 0) await refetchRows(self, collection, conflicted);
    const realInsertedIds = result.insertedIds;

    if (self.security) {
      self.security.audit({
        type: 'crud.bulk',
        collection,
        userId: self.currentUserId ?? undefined,
        metadata: {
          inserts: inserts.length,
          updates: updates.length,
          deletes: deletes.length,
        },
      });
      if (deletes.length > 0) {
        self.security.recordAnomaly?.(
          'bulk.deletes',
          self.currentUserId ?? undefined
        );
      }
    }

    const anySucceeded =
      realInsertedIds.length +
        result.updatedIds.length +
        result.deletedIds.length >
      0;
    if (result.failed.length > 0) {
      if (options?.showErrorToast !== false) {
        toast(
          'error',
          getI18nInstance().t('messages.bulkPartialError', {
            ns: 'crud',
            count: result.failed.length,
          })
        );
      }
    } else if (anySucceeded && shouldShowSuccessToast(self, options)) {
      toastWrite('success', 'update', collection);
    }

    return {
      insertedIds: realInsertedIds,
      updatedIds: result.updatedIds,
      deletedIds: result.deletedIds,
      failed: result.failed,
    };
  } catch (error) {
    if (committedResult) {
      local.settleInterrupted(committedResult);
      try { handleError(new Error('Bulk post-commit side effect failed'), { context: { operation: 'bulk.postCommit' }, showNotification: false }); } catch {  }
      await reconcile(collection);
      return committedResult;
    }
    local.revert();

    if (startedWrite) {
      await reconcile(collection);
    }

    if (error instanceof BulkCollisionError) {
      try { self.store?.getState().setError(collection, error); } catch {  }
      throw error;
    }

    let wrappedError: unknown = error;
    try {
      wrappedError = handleError(error, {
        userMessage: `Failed to bulk-write ${collection}`,
      });
    } catch {  }

    try {
      toastWrite('error', 'update', collection);
    } catch {  }

    try { self.store?.getState().setError(collection, wrappedError as Error); } catch {  }

    throw wrappedError;
  } finally {
    if (self.store) {
      try { self.store.getState().setLoading(collection, false); } catch {
        try { handleError(new Error('Bulk loading cleanup failed'), { context: { operation: 'bulk.cleanup' }, showNotification: false }); } catch {  }
      }
    }
  }
}
