/**
 * @fileoverview useProcessedList - The list of useCrudList and useCrudCardList
 * @description The two hooks read other columns and page differently; what the visitor
 * chose in `EntityFilters` (sort, filters) and the search apply to both the same way.
 * Not exported to consumers.
 *
 * @version 0.1.0
 * @since 0.5.3
 * @author AMBROISE PARK Consulting
 */

import { useMemo } from 'react';

import type { AnyEntity, ListSchemaType, QueryOptions } from '@donotdev/core';

import { useBaseCrudList } from '../useBaseCrudList';
import type {
  PaginationConfig,
  UseBaseCrudListReturn,
} from '../useBaseCrudList';
import type { UseCrudOptions } from '../useCrud';
import { useCrudFilters } from './useCrudFilters';
import { useCrudSort } from './useCrudSort';
import { useGuestRead } from './useGuestRead';
import {
  applyFilters,
  applySearch,
  applySort,
} from '../utils/clientListProcessing';
import type {
  ClientSort,
  ClientSortConfig,
} from '../utils/clientListProcessing';
import { getListQuerySort, isAppSort } from '../utils/entitySortOptions';

/** Options shared by `useCrudList` and `useCrudCardList`. */
export interface UseProcessedListOptions<T> extends UseCrudOptions<T> {
  /** Automatically fetch data on mount (default: true) */
  enabled?: boolean;
  /** Where/orderBy/limit passed to the query (merged with pagination on server) */
  queryOptions?: QueryOptions;
  /** Client-side search query. Applied after filters. */
  searchQuery?: string;
  /** Client-side sort: field config, comparator function, or null to disable. Defaults to entity.defaultSort. The sort the visitor picks in `EntityFilters` wins over both; `null` turns every sort off. */
  clientSort?: ClientSort<T> | ClientSortConfig | null;
  /**
   * Apply the sort of the `EntityFilters` bar (the visitor's pick, else the default sort
   * when nothing else orders the list) to the query. `false` keeps the list's own order:
   * a list whose bar has `hideSort` or sorts itself.
   * @default true
   * @since 0.3.11
   */
  barSort?: boolean;
  /**
   * Read the rows a signed-out visitor reads, whatever the caller's role: the entity's
   * hidden statuses and read conditions (`access.readWhen`, time operands resolved when the
   * list mounts) are added to the query. For public UI that a signed-in admin must see as
   * visitors do (a shop's current notices), since an admin's own read skips those rules.
   * The database still applies the caller's access. Entity form only: it needs the
   * definition.
   * @default false
   * @since 0.5.1
   */
  asGuest?: boolean;
}

/** What {@link useProcessedList} returns. */
export interface UseProcessedListReturn<T> extends UseBaseCrudListReturn<T> {
  /** Items after client-side filters + search + sort: ready to render */
  processed: T[];
  /** Count of items after filters + search (before pagination) */
  filteredTotal: number;
}

/**
 * Reads a list in the visitor's order, then filters, searches and sorts its rows.
 *
 * @param entityOrCollection - Entity definition or collection name
 * @param schemaType - Columns read (`'list'` or `'listCard'`)
 * @param pagination - Pages, or null to read every row
 * @param options - Options of the public hook
 * @returns The list, raw and processed
 */
export function useProcessedList<
  T extends { id: string } & Record<string, unknown>,
>(
  entityOrCollection: AnyEntity | string,
  schemaType: ListSchemaType,
  pagination: PaginationConfig | null,
  options: UseProcessedListOptions<T>
): UseProcessedListReturn<T> {
  const entity =
    typeof entityOrCollection === 'string' ? undefined : entityOrCollection;
  const collection =
    typeof entityOrCollection === 'string'
      ? entityOrCollection
      : entityOrCollection.collection;

  const { chosen } = useCrudSort({ collection, entity });
  const barSort =
    options.barSort === false || (chosen && isAppSort(entity, chosen))
      ? null
      : chosen;
  const querySort = getListQuerySort({
    entity,
    chosen,
    clientSort: options.clientSort,
    hasQueryOrderBy: Boolean(options.queryOptions?.orderBy),
    barSort: options.barSort,
  });
  const ownQuery = useGuestRead(
    entityOrCollection,
    options.asGuest,
    options.queryOptions
  );
  const queryOptions = useMemo(
    () =>
      querySort
        ? {
            ...ownQuery,
            orderBy: [
              { field: querySort.field, direction: querySort.direction },
            ],
          }
        : ownQuery,
    [querySort?.field, querySort?.direction, ownQuery]
  );

  const base = useBaseCrudList<T>(entityOrCollection, schemaType, pagination, {
    enabled: options.enabled,
    queryOptions,
    schema: options.schema,
    entity: options.entity,
    staleTime: options.staleTime,
    noCache: options.noCache,
    translate: options.translate,
  });

  const { filters } = useCrudFilters({ collection });
  const { searchQuery } = options;
  const sort =
    options.clientSort === null
      ? null
      : (barSort ?? options.clientSort ?? entity?.defaultSort ?? null);

  const { processed, filteredTotal } = useMemo(() => {
    let rows = base.items;
    if (entity && Object.keys(filters).length > 0) {
      rows = applyFilters(rows, filters, entity);
    }
    if (entity && searchQuery) rows = applySearch(rows, searchQuery, entity);
    return {
      processed: sort ? applySort(rows, sort) : rows,
      filteredTotal: rows.length,
    };
  }, [base.items, filters, searchQuery, sort, entity]);

  return { ...base, processed, filteredTotal };
}
