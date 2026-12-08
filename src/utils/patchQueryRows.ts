// packages/features/crud/src/utils/patchQueryRows.ts

/**
 * @fileoverview One cached query's rows after a write
 * @description Pure patch of one cached query of a collection (a list `{ items,
 * total, hasMore }` or a plain array of extension rows) for one written document,
 * placed by the query's own filter and sort (`queryMembership`). A page of a longer
 * result shows the row only when its place is among the loaded rows; its `total`
 * moves either way. Returns `REFETCH` when it cannot patch exactly (a filter it
 * cannot evaluate, an unknown key, a whole list whose sort it cannot compare). `updateListCaches` (CrudService.cache.ts) runs it on
 * every cached query of the written collection.
 *
 * @version 0.1.0
 * @since 0.3.12
 * @author AMBROISE PARK Consulting
 */

import type { QueryOptions, QueryOrderBy } from '@donotdev/core';

import { CRUD_OPERATION } from '../types';
import type { CrudOperation } from '../types';
import { matchesWhere, sortedIndex } from './queryMembership';

/** A cached row of a collection: a record with its id. */
export interface CachedRow {
  id: string;
  [key: string]: unknown;
}

/** A cached query's data: a list (`{ items, total, hasMore }`) or a plain array (extension rows). */
export type QueryRows =
  CachedRow[] | { items: CachedRow[]; total?: number; hasMore?: boolean };

/**
 * One cached entry of a collection as query rows, or null for anything else (a
 * document, no data).
 */
export function queryRowsOf(data: unknown): QueryRows | null {
  // why: the entries under ['crud', collection] are the CRUD cache's shapes; rows are
  // the collection's records (an id each)
  if (Array.isArray(data)) return data as CachedRow[];
  if (
    data != null &&
    typeof data === 'object' &&
    'items' in data &&
    Array.isArray(data.items)
  ) {
    return data as { items: CachedRow[] };
  }
  return null;
}

/** The rows of query data. */
export function rowsOf(data: QueryRows): CachedRow[] {
  return Array.isArray(data) ? data : data.items;
}

/** Whether a cached row is the document `id`. */
export function isRowOf(row: unknown, id: string): row is CachedRow {
  return row != null && typeof row === 'object' && 'id' in row && row.id === id;
}

/** A cached query's data after a write, or `REFETCH`: it cannot be patched exactly. */
export const REFETCH = Symbol('refetch');

/** Query data with `rows` as its rows and `total` moved by `delta` (lists only). */
function withRows(
  cached: QueryRows,
  rows: CachedRow[],
  delta: number
): QueryRows {
  if (Array.isArray(cached)) return rows;
  if (delta === 0) return { ...cached, items: rows };
  if (delta < 0) {
    return {
      ...cached,
      items: rows,
      ...(cached.total === undefined
        ? {}
        : { total: Math.max(0, cached.total - 1) }),
    };
  }
  return {
    ...cached,
    items: rows,
    total: (cached.total ?? cached.items.length) + 1,
  };
}

/**
 * Where a cached list sits in its whole result: rows before it (a cursor), rows
 * after it (`hasMore`, or full to its `limit`). Plain arrays (extension reads) are whole.
 */
interface PageBounds {
  /** Rows of the result come before the loaded ones (`startAfter`) */
  before: boolean;
  /** Rows of the result come after the loaded ones */
  after: boolean;
  /** The loaded rows fill the query's `limit`: a row placed in pushes the last one out */
  full: boolean;
}

function pageBounds(cached: QueryRows, options: QueryOptions): PageBounds {
  if (Array.isArray(cached))
    return { before: false, after: false, full: false };
  const full =
    options.limit !== undefined && cached.items.length >= options.limit;
  return {
    before: options.startAfter != null,
    after: full || cached.hasMore === true,
    full,
  };
}

/**
 * `rows` with `row` at its sort position (`orderBy`), or null when that position is
 * not within the loaded rows: before the first one with rows before them, after the
 * last one with rows after them, unknown (no `orderBy` on a page: the backend's
 * order; a value `sortedIndex` cannot compare). A page full to its `limit` keeps its
 * size (its last row goes out).
 */
function placeInPage(
  rows: CachedRow[],
  row: CachedRow,
  options: QueryOptions,
  bounds: PageBounds
): CachedRow[] | null {
  const orderBy = options.orderBy ?? [];
  const index =
    orderBy.length > 0
      ? sortedIndex(rows, row, orderBy)
      : bounds.after || bounds.before
        ? undefined
        : rows.length;
  if (index === undefined) return null;
  if (
    (index === 0 && bounds.before) ||
    (index === rows.length && bounds.after)
  ) {
    return null;
  }
  const placed = [...rows.slice(0, index), row, ...rows.slice(index)];
  return bounds.full ? placed.slice(0, rows.length) : placed;
}

/** Whether two rows have the same values for every orderBy field. */
function sameSortValues(
  a: Readonly<Record<string, unknown>>,
  b: Readonly<Record<string, unknown>>,
  orderBy: readonly QueryOrderBy[]
): boolean {
  return orderBy.every(
    ({ field }) => JSON.stringify(a[field]) === JSON.stringify(b[field])
  );
}

/**
 * One cached query's data after a write of the document `id`, or `REFETCH` (rules:
 * `updateListCaches` in CrudService.cache.ts).
 *
 * @param cached - The query's data
 * @param id - The written document's id
 * @param data - The whole row (ADD, SET), the patch (UPDATE), null (DELETE)
 * @param operation - The write
 * @param options - The options the query was read with (from its key), null when unknown
 * @param known - The whole row after the write when known (held by a cache, or a
 *   SET / ADD), else undefined
 * @param previous - The cached row before the write (UPDATE / SET / DELETE), else null
 */
export function patchQueryRows(
  cached: QueryRows,
  id: string,
  data: Record<string, unknown> | null,
  operation: CrudOperation,
  options: QueryOptions | null,
  known: CachedRow | undefined,
  previous: Record<string, unknown> | null
): QueryRows | typeof REFETCH {
  const rows = rowsOf(cached);
  const held = rows.find((row) => isRowOf(row, id));
  const at = held ? rows.indexOf(held) : -1;
  const without = (): CachedRow[] => rows.filter((_, index) => index !== at);
  const bounds = options
    ? pageBounds(cached, options)
    : { before: false, after: false, full: false };
  const paged = bounds.before || bounds.after;
  // The row was in this query's result (on another page when not held).
  const wasMember =
    previous !== null &&
    options !== null &&
    matchesWhere(previous, options.where) === true;

  if (operation === CRUD_OPERATION.DELETE) {
    if (held) return withRows(cached, without(), -1);
    return paged && wasMember ? withRows(cached, rows, -1) : cached;
  }
  if (!data) return cached;
  const row: CachedRow | undefined = held
    ? operation === CRUD_OPERATION.UPDATE
      ? { ...held, ...data, id }
      : { ...data, id }
    : known;

  if (!row) {
    // A patch of a row no cache knows: it is not here. It joins this query only if
    // it changed a filtered field to a value that may now match.
    if (!options) return REFETCH;
    const touched = (options.where ?? []).filter(({ field }) => field in data);
    if (touched.length === 0) return cached;
    return matchesWhere(data, touched) === false ? cached : REFETCH;
  }

  const member = options
    ? matchesWhere(row, options.where)
    : held
      ? true
      : undefined;
  if (member === undefined) return REFETCH;
  if (!member) {
    if (held) return withRows(cached, without(), -1);
    // It left the result from another page: one row fewer.
    return paged && wasMember ? withRows(cached, rows, -1) : cached;
  }
  const orderBy = options?.orderBy ?? [];
  if (held) {
    if (!options || sameSortValues(held, row, orderBy)) {
      return withRows(
        cached,
        rows.map((item, index) => (index === at ? row : item)),
        0
      );
    }
    // Its sort values changed: it moves, out of the page when its place is not on it.
    const rest = without();
    if (!paged) {
      const index = sortedIndex(rest, row, orderBy);
      if (index === undefined) return REFETCH;
      return withRows(
        cached,
        [...rest.slice(0, index), row, ...rest.slice(index)],
        0
      );
    }
    return withRows(
      cached,
      placeInPage(rest, row, options, { ...bounds, full: false }) ?? rest,
      0
    );
  }
  if (!options) return REFETCH;
  if (paged) {
    // It joins the result (+1) unless it was in it already, on another page; it shows
    // here only when its place is among the loaded rows. Never a refetch.
    if (
      wasMember &&
      previous !== null &&
      sameSortValues(previous, row, orderBy)
    ) {
      return cached;
    }
    const placed = placeInPage(rows, row, options, bounds);
    const delta = wasMember ? 0 : 1;
    if (!placed && delta === 0) return cached;
    return withRows(cached, placed ?? rows, delta);
  }
  const index =
    orderBy.length === 0 ? rows.length : sortedIndex(rows, row, orderBy);
  if (index === undefined) return REFETCH;
  return withRows(
    cached,
    [...rows.slice(0, index), row, ...rows.slice(index)],
    1
  );
}
