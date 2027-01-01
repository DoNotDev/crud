/**
 * @fileoverview Local state of one `bulk()`: optimistic apply, confirm, revert
 * @description The CrudStore overlay and TanStack caches of one bulk call, split
 * from `CrudService.bulk.ts` (500-LOC cap) like `CrudService.bulkReconciliation.ts`.
 * `bulkImpl` keeps the orchestration (rules, rate limit, adapter call, audit,
 * toast, refetch); this module owns what the call shows locally:
 * - `apply`: the optimistic overlay (inserts under temporary ids, merged updates,
 *   deletes) and the document caches of known rows.
 * - `confirm`: the acknowledged rows patched into every cached query
 *   (`updateListCaches`) before their overlay is removed; refused rows reverted.
 * - `settleInterrupted`: a confirmation interrupted by a throwing cache or store
 *   callback, settled entry by entry from the acknowledged outcome.
 * - `revert`: every optimistic op undone (unknown outcome).
 *
 * @version 0.1.0
 * @since 0.3.12
 * @author AMBROISE PARK Consulting
 */

import type { BulkResult, CrudCreateInput, dndevSchema } from '@donotdev/core';
import { generateUUID } from '@donotdev/core';

import {
  findCachedRow,
  updateGetCache,
  updateListCaches,
} from './CrudService.cache';
import { decryptPiiRow } from './CrudService.internal';
import { CRUD_OPERATION } from './types';
import type { CrudServiceInternal } from './types';

/**
 * Tracks every optimistic op that was applied so the rows the adapter did not
 * write can be reverted, and the written rows patched into the caches once
 * confirmed (`written`: the update's written fields, PII in clear). Reverse order
 * on revert (deletes → updates → inserts) mirrors the single-row rollback flows in `*Impl`.
 */
interface BulkCacheLog<T extends Record<string, unknown>> {
  inserts: Array<{ tempId: string; data: T }>;
  updates: Array<{ id: string; prev: T | null; merged: T; written: Record<string, unknown> }>;
  deletes: Array<{ id: string; prev: T | null }>;
}

/**
 * What one bulk writes, in clear, as `bulkImpl` prepared it.
 *
 * @version 0.1.0
 * @since 0.3.12
 */
export interface BulkCacheInput<T extends Record<string, unknown>> {
  /** The caller's insert rows (`ops.inserts`): the overlay of each insert. */
  inserts: readonly CrudCreateInput<T>[];
  /** The caller's updates (`ops.updates`): the merged overlay of each id. */
  updates: ReadonlyArray<{ id: string; patch: Partial<T> }>;
  /** The caller's deletes (`ops.deletes`). */
  deletes: readonly string[];
  /** Cached rows of the updated/deleted ids before the bulk ({@link snapshotPreviousData}). */
  previous: Map<string, T | null>;
  /** Each insert's written row (the rules' `written`, PII in clear). */
  writtenInserts: readonly Record<string, unknown>[];
  /** Each update's written fields (PII in clear). */
  writtenUpdates: readonly Record<string, unknown>[];
  /** Each insert's write schema (its PII fields), by index. */
  insertSchemas: readonly dndevSchema<unknown>[];
  /** Each update's write schema (its PII fields), by index. */
  updateSchemas: readonly dndevSchema<unknown>[];
}

/**
 * Local state of one bulk, from {@link createBulkCache}.
 *
 * @version 0.1.0
 * @since 0.3.12
 */
export interface BulkCache {
  /** Applies the optimistic overlay and the document caches of known rows. */
  apply(): void;
  /**
   * Confirms the acknowledged rows: each is patched into every cached query, then
   * its overlay removed. Reverts the rows `result.failed` reports.
   */
  confirm(result: BulkResult): void;
  /**
   * Settles every entry `confirm` did not reach (a cache or store callback threw)
   * from the acknowledged outcome, and re-applies the final document caches. The
   * queries may be partly patched: the caller refetches.
   */
  settleInterrupted(result: BulkResult): void;
  /** Undoes every optimistic op (unknown outcome), deletes → updates → inserts. */
  revert(): void;
}

/**
 * Cached row of an acknowledged insert: the written create payload (PII in clear)
 * plus its real id. TypeScript cannot prove `Record<string, unknown> & { id: string }`
 * is a generic `T`, hence the one conversion. Used when the backend returns ids only:
 * server-side defaults are absent until the row is next read.
 */
function insertedRow<T extends Record<string, unknown>>(
  inserts: readonly Record<string, unknown>[],
  index: number,
  id: string
): T {
  const data = inserts[index];
  if (data === undefined) throw new Error('Bulk insert payload missing');
  return { ...data, id } as unknown as T;
}

/**
 * Previous data of every updated/deleted id, from the caches (`findCachedRow`:
 * the document cache, else a cached list or extension read holding the row).
 *
 * @param self - CrudService instance (DI).
 * @param collection - Target collection.
 * @param ids - Updated and deleted ids.
 * @returns Each id's cached row, `null` when no cache holds it.
 *
 * @version 0.1.0
 * @since 0.3.12
 */
export function snapshotPreviousData<T extends Record<string, unknown>>(
  self: CrudServiceInternal,
  collection: string,
  ids: string[]
): Map<string, T | null> {
  const queryClient = self.getQueryClient();
  return new Map(ids.map((id) => [id, findCachedRow<T>(queryClient, collection, id)]));
}

/**
 * Local state of one bulk call on `collection`: the overlay and caches it applies,
 * confirms or reverts. A confirmed row is cached as the stored row when the backend
 * returns it (`insertedRows` / `updatedRows`, PII decrypted as a read), else as the
 * values written (plus the server id for an insert). Refused rows were never patched
 * into the queries: reverting them needs no refetch.
 *
 * @param self - CrudService instance (DI).
 * @param collection - Target collection.
 * @param input - What the bulk writes ({@link BulkCacheInput}).
 * @returns The bulk's {@link BulkCache}.
 *
 * @example
 * ```typescript
 * const local = createBulkCache(self, collection, input);
 * local.apply();
 * try { local.confirm(validateBulkOutcome(payload, await write)); }
 * catch { local.revert(); }
 * ```
 *
 * @version 0.1.0
 * @since 0.3.12
 */
export function createBulkCache<T extends Record<string, unknown>>(
  self: CrudServiceInternal,
  collection: string,
  input: BulkCacheInput<T>
): BulkCache {
  const { inserts, updates, deletes, previous, writtenInserts, writtenUpdates } = input;
  const cacheLog: BulkCacheLog<T> = { inserts: [], updates: [], deletes: [] };
  const insertTempIds = inserts.map(() => `temp_${generateUUID()}`);
  const settledInserts = new Set<string>();
  const settledUpdates = new Set<string>();
  const settledDeletes = new Set<string>();
  const updateSchemaOf = new Map(
    input.updateSchemas.map((schema, index) => [updates[index]!.id, schema])
  );

  const insertCacheRow = (acknowledged: BulkResult, index: number, success: number, id: string): T => {
    const stored = acknowledged.insertedRows?.[success];
    return stored
      ? decryptPiiRow(self, input.insertSchemas[index], stored as T)
      : insertedRow<T>(writtenInserts, index, id);
  };

  const revertInsert = (tempId: string) => {
    try { updateGetCache(self, collection, tempId, null, CRUD_OPERATION.DELETE); } catch {  }
    try { self.store?.getState().rejectOptimistic(collection, tempId); } catch {  }
  };
  const revertUpdate = (id: string, prev: T | null) => {
    try { if (prev) updateGetCache(self, collection, id, prev, CRUD_OPERATION.SET); } catch {  }
    try { self.store?.getState().rejectUpdate(collection, id); } catch {  }
  };
  const revertDelete = (id: string, prev: T | null) => {
    try { if (prev) updateGetCache(self, collection, id, prev, CRUD_OPERATION.SET); } catch {  }
    try { self.store?.getState().rejectDelete(collection, id); } catch {  }
  };

  return {
    apply() {
      inserts.forEach((row, i) => {
        const tempId = insertTempIds[i]!;
        const tempItem = { ...(row as object), id: tempId } as unknown as T;
        cacheLog.inserts.push({ tempId, data: tempItem });
        if (self.store) self.store.getState().addOptimistic(collection, tempId, tempItem);
      });

      const stagedUpdates = new Map<string, T>();
      updates.forEach(({ id, patch }, index) => {
        const prev = previous.get(id) ?? null;
        const base = stagedUpdates.get(id) ?? prev;
        const merged = (base ? { ...base, ...patch } : { ...patch, id }) as T;
        stagedUpdates.set(id, merged);
        const written = writtenUpdates[index]!;
        const existingLog = cacheLog.updates.find((entry) => entry.id === id);
        if (existingLog) {
          existingLog.merged = merged;
          existingLog.written = { ...existingLog.written, ...written };
        } else cacheLog.updates.push({ id, prev, merged, written });
        if (self.store) self.store.getState().updateOptimistic(collection, id, merged, prev ?? null);
        if (prev) updateGetCache(self, collection, id, merged, CRUD_OPERATION.UPDATE);
      });

      [...new Set(deletes)].forEach((id) => {
        const prev = previous.get(id) ?? null;
        cacheLog.deletes.push({ id, prev });
        if (self.store && prev) self.store.getState().deleteOptimistic(collection, id, prev);
        if (prev) updateGetCache(self, collection, id, null, CRUD_OPERATION.DELETE);
      });
    },

    confirm(result) {
      const failedInserts = new Set(
        result.failed
          .filter((f) => f.op === 'insert' && f.index !== undefined)
          .map((f) => f.index!)
      );
      const failedUpdates = new Set(
        result.failed.filter((f) => f.op === 'update').map((f) => f.id)
      );
      const failedDeletes = new Set(
        result.failed.filter((f) => f.op === 'delete').map((f) => f.id)
      );

      const successfulInsertRows = new Map<string, T>();
      let nextInserted = 0;
      insertTempIds.forEach((tempId, i) => {
        if (failedInserts.has(i)) {
          revertInsert(tempId);
          settledInserts.add(tempId);
          return;
        }
        const success = nextInserted++;
        const realId = result.insertedIds[success];
        if (realId === undefined) throw new Error('Validated bulk insert ID missing');
        const row = insertCacheRow(result, i, success, realId);
        successfulInsertRows.set(realId, row);
        updateListCaches(self, collection, tempId, null, CRUD_OPERATION.DELETE);
        updateListCaches(self, collection, realId, row, CRUD_OPERATION.ADD);
        if (self.store) {
          self.store
            .getState()
            .confirmOptimistic(collection, tempId, realId, row);
        }
        settledInserts.add(tempId);
      });

      const storedUpdates = new Map(
        result.updatedIds.map((id, index) => [id, result.updatedRows?.[index]])
      );
      for (const { id, prev, written } of cacheLog.updates) {
        if (failedUpdates.has(id)) revertUpdate(id, prev);
        else {
          const stored = storedUpdates.get(id);
          if (stored) {
            const row = decryptPiiRow(self, updateSchemaOf.get(id), stored);
            updateListCaches(self, collection, id, row, CRUD_OPERATION.SET);
          } else {
            updateListCaches(self, collection, id, written, CRUD_OPERATION.UPDATE);
          }
          if (self.store) self.store.getState().confirmUpdate(collection, id);
        }
        settledUpdates.add(id);
      }

      for (const { id, prev } of cacheLog.deletes) {
        if (failedDeletes.has(id)) {
          const insertedRow = successfulInsertRows.get(id);
          if (insertedRow) {
            try { updateGetCache(self, collection, id, insertedRow, CRUD_OPERATION.SET); } catch {  }
            try { self.store?.getState().rejectDelete(collection, id); } catch {  }
          } else revertDelete(id, prev);
        }
        else {
          updateListCaches(self, collection, id, null, CRUD_OPERATION.DELETE);
          if (self.store) self.store.getState().confirmDelete(collection, id);
        }
        settledDeletes.add(id);
      }
    },

    settleInterrupted(result) {
      const failedInsertIndexes = new Set(result.failed.filter((f) => f.op === 'insert').map((f) => f.index));
      const failedUpdateIds = new Set(result.failed.filter((f) => f.op === 'update').map((f) => f.id));
      const failedDeleteIds = new Set(result.failed.filter((f) => f.op === 'delete').map((f) => f.id));
      let successIndex = 0;
      cacheLog.inserts.forEach(({ tempId }, index) => {
        const failed = failedInsertIndexes.has(index);
        const realId = failed ? undefined : result.insertedIds[successIndex++];
        if (settledInserts.has(tempId)) return;
        try {
          if (failed) self.store?.getState().rejectOptimistic(collection, tempId);
          else self.store?.getState().confirmOptimistic(collection, tempId, realId!, inserts[index]);
        } catch {  }
      });
      for (const { id } of cacheLog.updates) {
        if (settledUpdates.has(id)) continue;
        try { if (failedUpdateIds.has(id)) self.store?.getState().rejectUpdate(collection, id); else self.store?.getState().confirmUpdate(collection, id); } catch {  }
      }
      for (const { id } of cacheLog.deletes) {
        if (settledDeletes.has(id)) continue;
        try { if (failedDeleteIds.has(id)) self.store?.getState().rejectDelete(collection, id); else self.store?.getState().confirmDelete(collection, id); } catch {  }
      }
      const successfulInsertRows = new Map<string, T>();
      let insertSuccess = 0;
      cacheLog.inserts.forEach(({ tempId }, index) => {
        if (failedInsertIndexes.has(index)) return;
        const success = insertSuccess++;
        const id = result.insertedIds[success];
        if (id !== undefined) successfulInsertRows.set(id, insertCacheRow(result, index, success, id));
        try { updateGetCache(self, collection, tempId, null, CRUD_OPERATION.DELETE); } catch {  }
      });
      for (const { id, prev } of cacheLog.updates) {
        if (failedUpdateIds.has(id)) try { if (prev) updateGetCache(self, collection, id, prev, CRUD_OPERATION.SET); } catch {  }
      }
      for (const { id, prev } of cacheLog.deletes) {
        try {
          if (!failedDeleteIds.has(id)) updateGetCache(self, collection, id, null, CRUD_OPERATION.DELETE);
          else if (successfulInsertRows.has(id)) updateGetCache(self, collection, id, successfulInsertRows.get(id)!, CRUD_OPERATION.SET);
          else if (prev) updateGetCache(self, collection, id, prev, CRUD_OPERATION.SET);
        } catch {  }
      }
      for (const [id, row] of successfulInsertRows) {
        if (!cacheLog.deletes.some((entry) => entry.id === id && !failedDeleteIds.has(id))) {
          try { updateGetCache(self, collection, id, row, CRUD_OPERATION.SET); } catch {  }
        }
      }
    },

    revert() {
      for (const { id, prev } of [...cacheLog.deletes].reverse()) {
        try { revertDelete(id, prev); } catch {  }
      }
      for (const { id, prev } of [...cacheLog.updates].reverse()) {
        try { revertUpdate(id, prev); } catch {  }
      }
      for (const { tempId } of [...cacheLog.inserts].reverse()) {
        try { revertInsert(tempId); } catch {  }
      }
    },
  };
}
