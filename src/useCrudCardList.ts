/**
 * @fileoverview useCrudCardList Hook - Optimized Card List Management
 * @description Specialized hook for fetching lists of entities optimized for card views.
 * Fetches only the fields defined in `listCardFields` (or `listFields`) to reduce payload size.
 *
 * **Pagination strategy:** This hook fetches all documents at once and applies client-side
 * filtering, sorting, and search. This is the recommended approach for collections under
 * ~1,000 documents — it provides instant search/filter UX with no round-trips. For larger
 * collections (1,000+ docs), consider server-side cursor pagination via `queryOptions`.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type { AnyEntity, FeatureStatus, InferEntityRow } from '@donotdev/core';

import { useProcessedList } from './hooks/useProcessedList';
import type { UseProcessedListOptions } from './hooks/useProcessedList';

/** Options for the {@link useCrudCardList} hook: `queryOptions` go to the listCard query. */
export type UseCrudCardListOptions<T> = UseProcessedListOptions<T>;

/** Return type of the {@link useCrudCardList} hook. */
export interface UseCrudCardListReturn<T> {
  status: FeatureStatus;
  data: { items: T[] } | null;
  /** Convenience: items array (data?.items ?? []) — raw + optimistic, no client processing */
  items: T[];
  /** Items after client-side filters + search + sort — ready to render */
  processed: T[];
  /** Count of items after filters + search (before pagination) */
  filteredTotal: number;
  /** True during initial fetch (show skeletons) */
  loading: boolean;
  /** True during background refetch (show subtle indicator) */
  fetching: boolean;
  error: Error | null;
  /** Manual refresh function */
  mutate: () => Promise<void>;
  /** Alias for mutate (manual refresh) */
  refresh: () => Promise<void>;
  isAvailable: boolean;
}

/**
 * React hook for fetching a list of entities optimized for Card views
 *
 * Use this hook for:
 * - Public-facing grids
 * - Dashboard widgets
 * - Summary lists
 *
 * @template T - Document type
 * @param entityOrCollection - Entity definition or collection name
 * @param options - Configuration options
 * @returns List data and control methods
 *
 * @example
 * ```typescript
 * // processed has filters + search + sort applied
 * const { processed, loading } = useCrudCardList(carEntity, {
 *   searchQuery: search,
 * });
 * ```
 */
export function useCrudCardList<E extends AnyEntity>(
  entity: E,
  options?: UseCrudCardListOptions<InferEntityRow<E>>
): UseCrudCardListReturn<InferEntityRow<E>>;
export function useCrudCardList<
  T extends { id: string } & Record<string, unknown> = Record<
    string,
    unknown
  > & { id: string },
>(
  collection: string,
  options?: UseCrudCardListOptions<T>
): UseCrudCardListReturn<T>;
export function useCrudCardList<
  T extends { id: string } & Record<string, unknown> = Record<
    string,
    unknown
  > & { id: string },
>(
  entityOrCollection: AnyEntity | string,
  options: UseCrudCardListOptions<T> = {}
): UseCrudCardListReturn<T> {
  const list = useProcessedList<T>(
    entityOrCollection,
    'listCard',
    null,
    options
  );
  return {
    status: list.status,
    data: list.data ? { items: list.data.items } : null,
    items: list.items,
    processed: list.processed,
    filteredTotal: list.filteredTotal,
    loading: list.loading,
    fetching: list.fetching,
    error: list.error,
    mutate: list.mutate,
    refresh: list.refresh,
    isAvailable: list.isAvailable,
  };
}
