/**
 * @fileoverview useCrudList Hook - Collection Management with Pagination
 * @description Specialized hook for fetching and managing lists of entities.
 * Supports both client-side and server-side pagination.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type { AnyEntity, FeatureStatus, InferEntityRow } from '@donotdev/core';

import { useProcessedList } from './hooks/useProcessedList';
import type { UseProcessedListOptions } from './hooks/useProcessedList';
import type { PaginationConfig } from './useBaseCrudList';

/** Options for the {@link useCrudList} hook. */
export interface UseCrudListOptions<T> extends UseProcessedListOptions<T> {
  /**
   * Pagination mode:
   * - `'auto'` (default) — fetches up to 1000 client-side. If total > 1000, auto-switches to server pagination.
   * - `'client'` — forces client-side (fetches all, paginates in browser).
   * - `'server'` — forces server-side (cursor pagination, one page at a time).
   */
  pagination?: PaginationConfig['mode'];
  /** Page number for server-side pagination (1-indexed, default: 1) */
  page?: number;
  /** Page size for server-side pagination (default: 10) */
  pageSize?: number;
}

/** Return type of the {@link useCrudList} hook. */
export interface UseCrudListReturn<T> {
  status: FeatureStatus;
  data: { items: T[]; total?: number } | null;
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
  /** Effective pagination mode after auto-detection ('client' or 'server'). */
  effectiveMode: 'client' | 'server';
}

/**
 * React hook for fetching and managing a list of entities
 *
 * Use this hook for:
 * - Admin tables
 * - Data grids
 * - Lists of items
 *
 * @template T - Document type
 * @param entityOrCollection - Entity definition or collection name
 * @param options - Configuration options
 * @returns List data and control methods
 *
 * @example
 * ```typescript
 * // Basic usage — processed has filters + search + sort applied
 * const { processed, loading, refresh } = useCrudList(carEntity, {
 *   searchQuery: search,
 * });
 *
 * // With explicit sort
 * const { processed } = useCrudList(carEntity, {
 *   searchQuery: search,
 *   clientSort: { field: 'price', direction: 'asc' },
 * });
 * ```
 */
export function useCrudList<E extends AnyEntity>(
  entity: E,
  options?: UseCrudListOptions<InferEntityRow<E>>
): UseCrudListReturn<InferEntityRow<E>>;
export function useCrudList<
  T extends { id: string } & Record<string, unknown> = Record<
    string,
    unknown
  > & { id: string },
>(collection: string, options?: UseCrudListOptions<T>): UseCrudListReturn<T>;
export function useCrudList<
  T extends { id: string } & Record<string, unknown> = Record<
    string,
    unknown
  > & { id: string },
>(
  entityOrCollection: AnyEntity | string,
  options: UseCrudListOptions<T> = {}
): UseCrudListReturn<T> {
  return useProcessedList<T>(
    entityOrCollection,
    'list',
    {
      mode: options.pagination ?? 'auto',
      page: options.page ?? 1,
      pageSize: options.pageSize ?? 10,
    },
    options
  );
}
