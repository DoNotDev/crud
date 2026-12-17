'use client';
// packages/features/crud/src/hooks/useReport.ts

/**
 * @fileoverview useReport Hook
 * @description Reads a database view (a read-only report) through the configured CRUD
 * adapter. Tables are records: edited, cached, patched in place after saves. A view is
 * a report: it loads each time it is shown, reloads after a confirmed save made while
 * it is shown, is never kept across visits and is never written. It is paged as the CRUD
 * lists are (`pagination`, `page`, `pageSize`: `useCrudList`'s modes, `utils/cursorPages`).
 *
 * @version 0.3.0
 * @since 0.3.12
 * @author AMBROISE PARK Consulting
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import { DEFAULT_TABLE_PAGE_SIZE } from '@donotdev/components';

import { useQuery } from '@donotdev/core';
import type { dndevSchema, QueryOptions } from '@donotdev/core';

import { reportQueryKey } from '../CrudService.cache';
import { useCrudStore } from '../CrudStore';
import { getCrudServiceInstance, useCrud } from '../useCrud';
import {
  effectivePageMode,
  listRead,
  newCursorCache,
  outgrowsClientRead,
  pageOf,
} from '../utils/cursorPages';
import type { CursorCache, EffectivePageMode, PaginationConfig } from '../utils/cursorPages';

/** Options of {@link useReport}. */
export interface UseReportOptions {
  /** Read schema of the view's rows. */
  schema: dndevSchema<unknown>;
  /** Where/orderBy/limit passed to the query (same shape as the list hooks). */
  queryOptions?: QueryOptions;
  /** Load the report (default: true). */
  enabled?: boolean;
  /**
   * Pagination mode, `useCrudList`'s (`PaginationConfig`):
   * - `'auto'` (default) — one read of up to `AUTO_CLIENT_LIMIT` rows (counted), paged in the
   *   browser; server pages once the count shows more.
   * - `'client'` — the whole view (no row cap, no count), paged in the browser.
   * - `'server'` — one page at a time by cursor (counted).
   * Server pages need `queryOptions.orderBy` (the cursor is its first field: a view has no key);
   * under `AUTO_CLIENT_LIMIT` rows `'auto'` needs none.
   * @since 0.5.0
   */
  pagination?: PaginationConfig['mode'];
  /** Page number for server-side pagination (1-indexed, default: 1). @since 0.5.0 */
  page?: number;
  /** Page size for server-side pagination (default: the DataTable's, `DEFAULT_TABLE_PAGE_SIZE`). @since 0.5.0 */
  pageSize?: number;
}

/** Return type of {@link useReport}. */
export interface UseReportReturn<T> {
  /** The view's rows (in server mode: the page's; empty until its load ends). */
  rows: T[];
  /** The rows matching the query: the read's count, else the rows read (DataTable `total` in server mode). */
  total: number | undefined;
  /** Effective pagination mode after auto-detection ('client' or 'server'). */
  effectiveMode: EffectivePageMode;
  /** True while the rows shown load: the first load, another page, other query options (show skeletons). */
  loading: boolean;
  /** True during any read, a reload included (show a subtle indicator). */
  fetching: boolean;
  error: Error | null;
  /** Reload the report now. */
  refresh: () => Promise<void>;
}

/** The cursors of the server pages read, for one set of query options. */
interface Paging {
  query: string;
  cursors: CursorCache;
}

/**
 * Read a database view as a report.
 *
 * Loads on every mount (nothing is reused from a previous visit) and reloads after
 * every confirmed CRUD write (create, update, delete, bulk) made while mounted. Its
 * query key is `reportQueryKey` (`['report', view, <schema field names>, JSON(queryOptions)]`:
 * the same view read with other columns is another entry), never `['crud', ...]`: CRUD cache patching and
 * invalidation never touch a report, and a report is never written. Reads happen in
 * the browser (no server render).
 *
 * The read is a report read (`CrudService.getReportQueryOptions`: `report: true` passed
 * to `adapter.query`, `QueryOperationOptions`): the columns are the schema's fields
 * visible to the viewer's role, nothing added (a view has no `id` / `status`); rows
 * come in the database's order unless `queryOptions.orderBy` is given; rows carry no
 * `id` of their own (key list items by a field of the view); a cursor (`startAfter`)
 * needs an `orderBy`. Without `queryOptions.limit` there is no row cap: Supabase reads the
 * whole view in pages of 1000 rows; with a `limit`, the rows are cut as asked (and
 * counted). Supabase reads the view; adapters without views read the collection as an
 * ordinary query.
 *
 * Pages: `useCrudList`'s modes and code (`utils/cursorPages`). `'auto'` (default) reads up
 * to `AUTO_CLIENT_LIMIT` rows, `'client'` the whole view, both paged by the DataTable; past
 * that count `'auto'` switches to server pages, as `'server'` reads them:
 * page N after the cursor ending page N - 1 (the first `orderBy` field's value of its last
 * row), counted (`total`); other query options start again from page 1. While a page
 * loads, `loading` is true and `rows` empty (skeleton rows, as the lists). Pass the
 * DataTable `currentPage` / `total` / `onPageChange` only when `effectiveMode` is `'server'`.
 *
 * @template T - Row type of the view
 * @param view - View name (the collection the adapter reads)
 * @param options - Read schema, query options, enabled flag, pagination mode, page, page size
 * @returns `{ rows, total, effectiveMode, loading, fetching, error, refresh }`
 * @throws Error on server pages without `queryOptions.orderBy` (a view has no key to page on)
 *
 * @example
 * ```tsx
 * const { rows, loading, refresh } = useReport<SalesRow>('sales_by_month', {
 *   schema: salesByMonthSchema,
 *   queryOptions: { orderBy: [{ field: 'month', direction: 'desc' }], limit: 12 },
 * });
 *
 * // A DataTable paged as EntityList's
 * const report = useReport<SalesRow>('sales_by_day', {
 *   schema: salesByDaySchema,
 *   queryOptions: { orderBy: [{ field: 'day', direction: 'desc' }] },
 *   page,
 *   pageSize,
 * });
 * <DataTable data={report.rows} loading={report.loading} pageSize={pageSize}
 *   onPageSizeChange={setPageSize}
 *   {...(report.effectiveMode === 'server' && { currentPage: page, total: report.total, onPageChange: setPage })}
 *   ... />
 * ```
 */
export function useReport<T extends Record<string, unknown> = Record<string, unknown>>(
  view: string,
  options: UseReportOptions
): UseReportReturn<T> {
  const { schema, queryOptions = {}, enabled = true } = options;
  const pagination: PaginationConfig = {
    mode: options.pagination ?? 'auto',
    page: options.page ?? 1,
    pageSize: options.pageSize ?? DEFAULT_TABLE_PAGE_SIZE,
  };
  const { page, pageSize } = pagination;
  const isAvailable = useCrud('status') === 'ready';

  // Auto mode: in the browser until the read stops short of the matching rows (`hasMore`)
  const [autoSwitchedToServer, setAutoSwitchedToServer] = useState(false);
  const effectiveMode = effectivePageMode(pagination.mode, autoSwitchedToServer);
  const orderField = queryOptions.orderBy?.[0]?.field;
  if (effectiveMode === 'server' && orderField === undefined) {
    throw new Error(`useReport("${view}"): server pages need queryOptions.orderBy (a view has no key to page on).`);
  }

  // Other query options start again from page 1's cursor.
  const queryJson = JSON.stringify(queryOptions);
  const paging = useRef<Paging>({ query: queryJson, cursors: newCursorCache() });
  if (paging.current.query !== queryJson) {
    paging.current = { query: queryJson, cursors: newCursorCache() };
  }
  // One read per page shown: the cursors its rows record later never change it (as the lists').
  const read = useMemo(
    () => listRead(queryOptions, pagination, effectiveMode, paging.current.cursors),
    [queryJson, pagination.mode, effectiveMode, page, pageSize]
  );
  const readOptions: QueryOptions = read.options ?? {};

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: reportQueryKey(view, readOptions, schema),
    queryFn: (context) => {
      const service = getCrudServiceInstance();
      if (!service) throw new Error('useReport: the CRUD service is not ready');
      // A report read (`report: true` down to `adapter.query`): the view's rows as they are.
      return service
        .getReportQueryOptions<T>(view, readOptions, schema)
        .queryFn(context);
    },
    enabled: enabled && isAvailable,
    gcTime: 0,
    staleTime: 0,
    refetchOnMount: 'always',
    ssr: false,
  });

  // Reload after a confirmed write; the count seen at mount is not a write to follow.
  const confirmedWrites = useCrudStore((state) => state.confirmedWrites);
  const seenWrites = useRef(confirmedWrites);
  useEffect(() => {
    if (seenWrites.current === confirmedWrites) return;
    seenWrites.current = confirmedWrites;
    void refetch();
  }, [confirmedWrites, refetch]);

  // Auto mode: switch to server pages when the read stopped short of the matching rows
  useEffect(() => {
    if (outgrowsClientRead(pagination.mode, autoSwitchedToServer, data)) setAutoSwitchedToServer(true);
  }, [data, pagination.mode, autoSwitchedToServer]);

  // Server mode: the page's rows; the cursor each page read ends with recorded (its last row's orderBy field).
  const rows = useMemo(() => {
    const items = data?.items ?? [];
    if (effectiveMode !== 'server' || orderField === undefined) return items;
    return pageOf(
      items,
      data?.lastVisible,
      paging.current.cursors,
      read.fromPage,
      page,
      pageSize,
      (row) => String(row[orderField] ?? '')
    );
  }, [data, read, effectiveMode, orderField, page, pageSize]);

  return {
    rows,
    total: data === undefined ? undefined : (data.total ?? data.items.length),
    effectiveMode,
    loading: isLoading,
    fetching: isFetching,
    error,
    refresh: async () => {
      // From page 1's cursor again, as the lists' refresh
      paging.current = { query: queryJson, cursors: newCursorCache() };
      await refetch();
    },
  };
}
