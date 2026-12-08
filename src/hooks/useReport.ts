'use client';
// packages/features/crud/src/hooks/useReport.ts

/**
 * @fileoverview useReport Hook
 * @description Reads a database view (a read-only report) through the configured CRUD
 * adapter. Tables are records: edited, cached, patched in place after saves. A view is
 * a report: it loads each time it is shown, reloads after a confirmed save made while
 * it is shown, is never kept across visits and is never written.
 *
 * @version 0.2.0
 * @since 0.3.12
 * @author AMBROISE PARK Consulting
 */

import { useEffect, useRef } from 'react';

import { useQuery } from '@donotdev/core';
import type { dndevSchema, QueryOptions } from '@donotdev/core';

import { reportQueryKey } from '../CrudService.cache';
import { useCrudStore } from '../CrudStore';
import { getCrudServiceInstance, useCrud } from '../useCrud';

/** Options of {@link useReport}. */
export interface UseReportOptions {
  /** Read schema of the view's rows. */
  schema: dndevSchema<unknown>;
  /** Where/orderBy/limit passed to the query (same shape as the list hooks). */
  queryOptions?: QueryOptions;
  /** Load the report (default: true). */
  enabled?: boolean;
}

/** Return type of {@link useReport}. */
export interface UseReportReturn<T> {
  /** The view's rows (empty until the first load ends). */
  rows: T[];
  /** True during the first load of this mount (show skeletons). */
  loading: boolean;
  error: Error | null;
  /** Reload the report now. */
  refresh: () => Promise<void>;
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
 * whole view in pages of 1000 rows; with a `limit`, the rows are cut as asked. Supabase
 * reads the view; adapters without views read the collection as an ordinary query.
 *
 * @template T - Row type of the view
 * @param view - View name (the collection the adapter reads)
 * @param options - Read schema, query options, enabled flag
 * @returns `{ rows, loading, error, refresh }`
 *
 * @example
 * ```tsx
 * const { rows, loading, refresh } = useReport<SalesRow>('sales_by_month', {
 *   schema: salesByMonthSchema,
 *   queryOptions: { orderBy: [{ field: 'month', direction: 'desc' }], limit: 12 },
 * });
 * ```
 */
export function useReport<T extends Record<string, unknown> = Record<string, unknown>>(
  view: string,
  options: UseReportOptions
): UseReportReturn<T> {
  const { schema, queryOptions = {}, enabled = true } = options;
  const isAvailable = useCrud('status') === 'ready';

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: reportQueryKey(view, queryOptions, schema),
    queryFn: (context) => {
      const service = getCrudServiceInstance();
      if (!service) throw new Error('useReport: the CRUD service is not ready');
      // A report read (`report: true` down to `adapter.query`): the view's rows as they are.
      return service
        .getReportQueryOptions<T>(view, queryOptions, schema)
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

  return {
    rows: data?.items ?? [],
    loading: isLoading,
    error,
    refresh: async () => {
      await refetch();
    },
  };
}
