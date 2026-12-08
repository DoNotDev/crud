// packages/features/crud/src/CrudService.cache.ts

/**
 * @fileoverview CrudService cache helpers
 * @description TanStack Query cache read/update helpers used by mutation,
 * query, subscription and optimistic impl files.
 *
 * Cache keys:
 * - `['crud', collection, 'get', id]`            single document
 * - `['crud', collection, 'query', JSON(opts)]`  list + listCard (shared, full visible rows)
 * - `['crud', collection, 'extend', field, where, ids]`  1:1 extension rows (plain array)
 *
 * Prefix `['crud', collection]` fans out across all of them. A write patches its row
 * into each by the query's own filter and sort (`updateListCaches`), no refetch.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type {
  dndevSchema,
  QueryClient,
  QueryOptions,
  QueryWhereClause,
} from '@donotdev/core';
import { handleError } from '@donotdev/core';

import { CRUD_OPERATION } from './types';
import type { CrudOperation, CrudServiceInternal } from './types';
import {
  isRowOf,
  patchQueryRows,
  queryRowsOf,
  REFETCH,
  rowsOf,
} from './utils/patchQueryRows';

/**
 * Cache key of one list query, shared by list and listCard: both read the full
 * visible record (`schemas.get`), and `listFields` / `listCardFields` only choose
 * what each view displays. One network read serves both views and the doc cache.
 */
export function listQueryKey(
  collection: string,
  options: QueryOptions
): readonly ['crud', string, 'query', string] {
  return ['crud', collection, 'query', JSON.stringify(options)];
}

/**
 * Cache key of one report read (`useReport`, `getReportQueryOptions`):
 * `['report', view, <the schema's field names, sorted, joined by ','>, JSON(queryOptions)]`.
 * The columns read are part of the key: two reports of the same view and filters with
 * different schemas are separate entries. Field names, never the schema object's
 * identity (a schema rebuilt per render keeps its key). `['report', view]` is a prefix
 * of every key of the view (invalidation by view).
 *
 * @param view - View name
 * @param queryOptions - Where/orderBy/limit/startAfter
 * @param schema - Read schema of the view's rows: an object schema (`v.object`)
 * @returns The report's query key
 * @throws {Error} The schema is not an object schema (no field names: no columns to read).
 *
 * @version 0.1.0
 * @since 0.3.12
 */
export function reportQueryKey(
  view: string,
  queryOptions: QueryOptions,
  schema: dndevSchema<unknown>
): readonly ['report', string, string, string] {
  if (!('entries' in schema) || typeof schema.entries !== 'object' || schema.entries === null) {
    throw new Error(`[dndev] Report "${view}": its schema is not an object schema (v.object).`);
  }
  const fields = Object.keys(schema.entries).sort().join(',');
  return ['report', view, fields, JSON.stringify(queryOptions)];
}

/**
 * Cache key of the 1:1 extension rows of a set of records (`useExtensionRows`):
 * the rows of `collection` whose `field` is one of `ids` and that hold `where`.
 * The key carries the whole filter, so a write can place a row in it
 * ({@link extensionWhere}).
 *
 * @param collection - The extension's collection
 * @param field - Its reference field pointing at the extended record
 * @param where - The extension row's own values among several (`extend.where`)
 * @param ids - Ids of the extended records, deduplicated and sorted
 */
export function extensionQueryKey(
  collection: string,
  field: string,
  where: Readonly<Record<string, string | number | boolean>>,
  ids: readonly string[]
): readonly [
  'crud',
  string,
  'extend',
  string,
  Readonly<Record<string, string | number | boolean>>,
  readonly string[],
] {
  return ['crud', collection, 'extend', field, where, ids];
}

/**
 * Where clauses of an extension read: `field in ids`, then one equality per
 * `where` entry. The read (`useExtensionRows`, per chunk of ids) and the cache
 * placement of a written row (`updateListCaches`) both build it here.
 */
export function extensionWhere(
  field: string,
  where: object,
  ids: readonly unknown[]
): QueryWhereClause[] {
  return [
    { field, operator: 'in', value: ids },
    ...Object.entries(where).map(([name, value]) => ({
      field: name,
      operator: '==' as const,
      value,
    })),
  ];
}

/**
 * The query options a cached query of a collection was read with, from its key:
 * list queries (`listQueryKey`) and extension reads (`extensionQueryKey`).
 *
 * @returns The options, or null for any other key (unknown filter)
 */
function queryOptionsOfKey(queryKey: readonly unknown[]): QueryOptions | null {
  const [, , kind, ...rest] = queryKey;
  if (kind === 'query' && typeof rest[0] === 'string') {
    return JSON.parse(rest[0]);
  }
  if (kind === 'extend') {
    const [field, where, ids] = rest;
    if (
      typeof field === 'string' &&
      where !== null &&
      typeof where === 'object' &&
      Array.isArray(ids)
    ) {
      return { where: extensionWhere(field, where, ids) };
    }
  }
  return null;
}

/**
 * The cached row of one document: its document cache (non-null), else the first
 * cached list or extension read holding it.
 *
 * @returns The row, or null when no cache of the collection knows the id
 */
export function findCachedRow<T>(
  queryClient: QueryClient,
  collection: string,
  id: string
): T | null {
  const doc = queryClient.getQueryData<T>(['crud', collection, 'get', id]);
  if (doc != null) return doc;
  for (const [, data] of queryClient.getQueriesData({
    queryKey: ['crud', collection],
  })) {
    const rows = queryRowsOf(data);
    const row = rows
      ? rowsOf(rows).find((item) => isRowOf(item, id))
      : undefined;
    // why: a cached row of the collection is a T (the caller's row type)
    if (row) return row as T;
  }
  return null;
}

/**
 * Refetch the stored rows `ids` of `collection` wherever they are cached: their document
 * cache and each list or extension read holding one of them, each refetched alone (an
 * inactive one is marked stale). Used after a version conflict (`code: 'conflict'`): the
 * row changed since it was read, nothing was written, and the screens (an edit form
 * merging its stored row) must show the current values. Never the whole collection.
 *
 * @param self - CrudService instance (DI).
 * @param collection - The rows' collection.
 * @param ids - The rows to read again.
 * @returns When every refetch has settled.
 *
 * @version 0.1.0
 * @since 0.3.12
 */
export async function refetchRows(
  self: CrudServiceInternal,
  collection: string,
  ids: readonly string[]
): Promise<void> {
  const queryClient = self.getQueryClient();
  const wanted = new Set(ids);
  const refetches: Promise<void>[] = [];
  for (const [queryKey, data] of queryClient.getQueriesData({ queryKey: ['crud', collection] })) {
    const rows = queryKey[2] === 'get' ? null : queryRowsOf(data);
    const holds =
      queryKey[2] === 'get'
        ? wanted.has(String(queryKey[3]))
        : rows !== null && rowsOf(rows).some((row) => wanted.has(row.id));
    if (holds) refetches.push(queryClient.invalidateQueries({ queryKey, exact: true }));
  }
  await Promise.all(refetches);
}

/**
 * The freshest cached list row of one document. List reads hold the full visible
 * record (same read as `get`), so a document already listed opens without a request:
 * the doc query starts from this row (`initialData`) and refetches only once the
 * list entry it came from is stale.
 *
 * @param queryClient - The client that renders (request-scoped on the server)
 * @returns The row and its list entry's `dataUpdatedAt`, or undefined when not listed
 */
export function cachedListRow<T>(
  queryClient: QueryClient,
  collection: string,
  id: string
): { data: T; updatedAt: number } | undefined {
  let found: { data: T; updatedAt: number } | undefined;
  for (const query of queryClient
    .getQueryCache()
    .findAll({ queryKey: ['crud', collection, 'query'] })) {
    const items = (query.state.data as { items?: unknown[] } | undefined)
      ?.items;
    const row = items?.find(
      (item) =>
        item != null &&
        typeof item === 'object' &&
        (item as { id?: unknown }).id === id
    );
    if (row && (!found || query.state.dataUpdatedAt > found.updatedAt)) {
      found = { data: row as T, updatedAt: query.state.dataUpdatedAt };
    }
  }
  return found;
}

/**
 * Whether a document is in a cache of its collection: its document cache holds it
 * (non-null; `null` means "does not exist"), or a cached list holds its row
 * (`{ items }` or plain-array shape, every `['crud', collection, …]` key).
 *
 * @returns false when no cache of the collection knows the id
 */
export function isCachedRow(
  queryClient: QueryClient,
  collection: string,
  id: string
): boolean {
  return findCachedRow(queryClient, collection, id) !== null;
}

/** Document with required id field for cache operations */
interface DocumentWithId {
  id: string;
  [key: string]: unknown;
}

/**
 * Update single document GET cache after mutation.
 * Key format: ['crud', collection, 'get', id]
 * - DELETE: dropped (nobody shows it) or set to null ("does not exist", marked stale)
 * - SET: replaced by `data`
 * - ADD: `data` merged over the cached document, or cached as it is
 * - UPDATE: the patch merged over the cached document; never cached on its own (a
 *   patch is not a document: a later read would show only its fields)
 */
export function updateGetCache<T>(
  self: CrudServiceInternal,
  collection: string,
  id: string,
  data: T | null,
  operation: CrudOperation
): void {
  const queryClient = self.getQueryClient();
  const queryKey = ['crud', collection, 'get', id];

  if (operation === CRUD_OPERATION.DELETE) {
    const query = queryClient.getQueryCache().find({ queryKey, exact: true });
    if (!query) return;
    // Nobody shows it (temp-id cleanup, closed detail page): drop the entry, so the
    // next read asks the backend and a recreated id is not negative-cached.
    if (query.getObserversCount() === 0) {
      queryClient.removeQueries({ queryKey, exact: true });
      return;
    }
    // Displayed: null = "does not exist" (what a read returns). removeQueries would
    // not notify the mounted observers, so the document would stay on screen.
    // Marked stale, not refetched: the next read asks the backend again.
    queryClient.setQueryData(queryKey, null);
    void queryClient.invalidateQueries({
      queryKey,
      exact: true,
      refetchType: 'none',
    });
  } else if (operation === CRUD_OPERATION.SET && data) {
    // Full replacement — do not merge with stale old data
    queryClient.setQueryData(queryKey, data);
  } else if (
    (operation === CRUD_OPERATION.UPDATE || operation === CRUD_OPERATION.ADD) &&
    data
  ) {
    // Partial update — merge new fields onto existing cache entry
    queryClient.setQueryData(queryKey, (old: T | null | undefined) => {
      if (!old) return operation === CRUD_OPERATION.ADD ? data : old;
      return { ...old, ...data };
    });
  }
}

/**
 * Patch one written document into every cache of its collection, without a refetch:
 * its document cache ({@link updateGetCache}) and each cached query
 * (`['crud', collection, …]`: lists `{ items, total }`, extension reads as plain arrays).
 *
 * Each query is patched by its own filter and sort, read from its key (list and
 * extension keys carry their options):
 * - DELETE: removed where held, `total` −1.
 * - ADD / SET (whole row) and UPDATE (patch merged over the cached row): replaced where
 *   held (moved when its sort values changed); dropped from a query whose filter it no
 *   longer matches (`total` −1); added to one it now matches (`total` +1), at its sort
 *   position (`orderBy`), else appended. A row no cache knows (UPDATE of a cold row)
 *   joins no query: one whose filtered field it changed is refetched.
 * - A page of a longer result (a cursor before it, `hasMore`, or full to its `limit`)
 *   is never refetched: a row joining or moving shows on it only when its sort position
 *   is among the loaded rows (a full page drops its last row to keep its size); a row
 *   joining or leaving from another page only moves `total` (+1 / −1).
 * - Any other query it cannot patch exactly is refetched alone (`invalidateQueries`,
 *   that key only: an inactive one is marked stale): a filter `matchesWhere` cannot
 *   evaluate, an unknown key, a whole list whose sort `sortedIndex` cannot compare.
 *
 * @param collection - The written document's collection
 * @param id - Its id
 * @param data - The whole row (ADD, SET), the patch (UPDATE), null (DELETE)
 * @param operation - The write
 *
 * @example
 * ```ts
 * updateListCaches(self, 'offers', realId, row, CRUD_OPERATION.ADD);
 * // → in every cached query whose where it matches; not in `where productId == B`
 * ```
 */
export function updateListCaches<T>(
  self: CrudServiceInternal,
  collection: string,
  id: string,
  data: T | null,
  operation: CrudOperation
): void {
  const queryClient = self.getQueryClient();
  // why: rows are records; T is the caller's row type
  const fields = data as Record<string, unknown> | null;
  // The cached row before the write (read before the document cache below takes it),
  // and the whole row after it: SET / ADD carry it, an UPDATE patch goes over it.
  const previous =
    operation === CRUD_OPERATION.ADD
      ? null
      : findCachedRow<Record<string, unknown>>(queryClient, collection, id);
  let known: DocumentWithId | undefined;
  if (fields && operation !== CRUD_OPERATION.DELETE) {
    if (operation !== CRUD_OPERATION.UPDATE) known = { ...fields, id };
    else if (previous) known = { ...previous, ...fields, id };
  }

  updateGetCache(self, collection, id, data, operation);

  for (const [queryKey, cached] of queryClient.getQueriesData({
    queryKey: ['crud', collection],
  })) {
    if (queryKey[2] === 'get') continue;
    const rows = queryRowsOf(cached);
    if (!rows) continue;
    const next = patchQueryRows(
      rows,
      id,
      fields,
      operation,
      queryOptionsOfKey(queryKey),
      known,
      previous
    );
    if (next === REFETCH) {
      void queryClient.invalidateQueries({ queryKey, exact: true });
    } else if (next !== rows) {
      queryClient.setQueryData(queryKey, next);
    }
  }
}

/**
 * Check uniqueness constraints against cached data (list/listCard queries).
 * For findOrCreate: returns existing item's ID without server call.
 * For strict uniqueness: throws error to block the operation.
 * Returns null if no match found or no cache available.
 */
export function checkUniquenessFromCache<T>(
  self: CrudServiceInternal,
  collection: string,
  data: Record<string, unknown>,
  schema: dndevSchema<T>
): string | null {
  const schemaWithMeta = schema as {
    metadata?: {
      uniqueKeys?: Array<{
        fields: string[];
        findOrCreate?: boolean;
        errorMessage?: string;
      }>;
    };
  };
  const uniqueKeys = schemaWithMeta.metadata?.uniqueKeys;
  if (!uniqueKeys || uniqueKeys.length === 0) return null;

  const queryClient = self.getQueryClient();
  const queries = queryClient.getQueriesData<{ items: DocumentWithId[] }>({
    queryKey: ['crud', collection],
  });

  // Collect all cached items from list/listCard queries
  const allItems: DocumentWithId[] = [];
  for (const [, queryData] of queries) {
    if (queryData && typeof queryData === 'object' && 'items' in queryData) {
      allItems.push(...queryData.items);
    } else if (Array.isArray(queryData)) {
      allItems.push(...(queryData as DocumentWithId[]));
    }
  }

  if (allItems.length === 0) return null;

  const payload = data;

  for (const uniqueKey of uniqueKeys) {
    // Skip if payload doesn't have all uniqueKey fields
    const allFieldsHaveValues = uniqueKey.fields.every(
      (field) => payload[field] != null && payload[field] !== ''
    );
    if (!allFieldsHaveValues) continue;

    // Find matching item (case-insensitive for strings)
    const match = allItems.find((item) =>
      uniqueKey.fields.every((field) => {
        const payloadVal =
          typeof payload[field] === 'string'
            ? payload[field].toLowerCase()
            : payload[field];
        const itemVal =
          typeof item[field] === 'string'
            ? item[field].toLowerCase()
            : item[field];
        return payloadVal === itemVal;
      })
    );

    if (match) {
      if (uniqueKey.findOrCreate) {
        // Return existing ID silently — caller skips server call
        return match.id;
      }
      // Strict uniqueness violation
      const fieldNames = uniqueKey.fields.join(' + ');
      throw handleError(
        new Error(uniqueKey.errorMessage || `Duplicate ${fieldNames}`),
        {
          userMessage:
            uniqueKey.errorMessage ||
            `A record with this ${fieldNames} already exists`,
          showNotification: true,
        }
      );
    }
  }

  return null;
}

/**
 * Get an item from any list cache for this collection.
 * Used to get previous data for optimistic operations when individual GET cache is empty.
 */
export function getItemFromListCache<T>(
  self: Pick<CrudServiceInternal, 'getQueryClient'>,
  collection: string,
  id: string
): T | null {
  const queryClient = self.getQueryClient();
  const queries = queryClient.getQueriesData<{ items: DocumentWithId[] }>({
    queryKey: ['crud', collection],
  });

  for (const [, data] of queries) {
    if (data?.items) {
      const item = data.items.find((i) => i.id === id);
      if (item) return item as T;
    }
  }

  return null;
}

/**
 * Invalidate all cached queries for a collection
 */
export async function invalidateCollectionImpl(
  self: CrudServiceInternal,
  collection: string
): Promise<void> {
  const queryClient = self.getQueryClient();
  await queryClient.invalidateQueries({
    queryKey: ['crud', collection],
  });
}
