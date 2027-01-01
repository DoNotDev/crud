/**
 * @fileoverview CrudService real-time subscriptions
 * @description subscribe / subscribeToCollection impl functions. Syncs adapter
 * real-time events to the same TanStack Query cache keys used by get/query, so
 * mutations and subscriptions share one source of truth.
 *
 * Extracted from CrudService.ts to keep each file under the 500-LOC cap.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type {
  dndevSchema,
  ICrudAdapter,
  QueryOptions,
  PaginatedQueryResult,
} from '@donotdev/core';
import { handleError } from '@donotdev/core';

import { listQueryKey } from './CrudService.cache';
import {
  assertCanAccess,
  decryptPiiRow,
  ensureAdapter,
} from './CrudService.internal';
import type { CrudServiceInternal } from './types';

/**
 * Subscribe with the service's adapter: at once when it is attached, else as soon as it
 * is. The returned function ends the subscription, or cancels it before it started.
 */
function whenAttached(
  self: CrudServiceInternal,
  subscribe: (adapter: ICrudAdapter) => () => void,
  onError: (error: Error) => void
): () => void {
  if (self.adapter) return subscribe(self.adapter);

  let cancelled = false;
  let unsubscribe: (() => void) | undefined;
  ensureAdapter(self)
    .then((adapter) => {
      if (!cancelled) unsubscribe = subscribe(adapter);
    })
    .catch((error) => {
      if (!cancelled) onError(handleError(error));
    });
  return () => {
    cancelled = true;
    unsubscribe?.();
  };
}

export function subscribeImpl<T>(
  self: CrudServiceInternal,
  collection: string,
  id: string,
  callback: (data: T | null, error?: Error) => void,
  schema: dndevSchema<T>
): () => void {
  return whenAttached(
    self,
    (adapter) => subscribeDoc(self, adapter, collection, id, callback, schema),
    (error) => callback(null, error)
  );
}

/** Subscribe to one document with the attached adapter. */
function subscribeDoc<T>(
  self: CrudServiceInternal,
  adapter: ICrudAdapter,
  collection: string,
  id: string,
  callback: (data: T | null, error?: Error) => void,
  schema: dndevSchema<T>
): () => void {
  try {
    if (!adapter.subscribe) {
      return () => {};
    }
    assertCanAccess(adapter, collection, schema);
    return adapter.subscribe<T>(
      collection,
      id,
      (raw, error) => {
        const data = raw ? decryptPiiRow(self, schema, raw) : raw;
        if (data) {
          self
            .getQueryClient()
            .setQueryData(['crud', collection, 'get', id], data);
        }
        callback(data, error);
      },
      schema
    );
  } catch (error) {
    callback(null, handleError(error));
    return () => {};
  }
}

export function subscribeToCollectionImpl<T>(
  self: CrudServiceInternal,
  collection: string,
  options: QueryOptions,
  callback: (data: T[], error?: Error) => void,
  schema: dndevSchema<T>
): () => void {
  return whenAttached(
    self,
    (adapter) =>
      subscribeList(self, adapter, collection, options, callback, schema),
    (error) => callback([], error)
  );
}

/** Subscribe to a query with the attached adapter. */
function subscribeList<T>(
  self: CrudServiceInternal,
  adapter: ICrudAdapter,
  collection: string,
  options: QueryOptions,
  callback: (data: T[], error?: Error) => void,
  schema: dndevSchema<T>
): () => void {
  try {
    if (!adapter.subscribeToCollection) {
      return () => {};
    }
    assertCanAccess(adapter, collection, schema);
    return adapter.subscribeToCollection<T>(
      collection,
      options,
      (raw, error) => {
        const data = raw?.map((item) => decryptPiiRow(self, schema, item));
        if (data) {
          self
            .getQueryClient()
            .setQueryData(
              listQueryKey(collection, options),
              (old: PaginatedQueryResult<T> | undefined) =>
                old ? { ...old, items: data } : { items: data }
            );
        }
        callback(data, error);
      },
      schema
    );
  } catch (error) {
    callback([], handleError(error));
    return () => {};
  }
}
