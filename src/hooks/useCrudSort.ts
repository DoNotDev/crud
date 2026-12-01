// packages/features/crud/src/hooks/useCrudSort.ts

/**
 * @fileoverview useCrudSort Hook - Collection sort from CrudStore
 * @description The sort the visitor picked in `EntityFilters`, stored per collection
 * key like the filters (same `filterKey`).
 *
 * @version 0.1.0
 * @since 0.3.11
 * @author AMBROISE PARK Consulting
 */

import type { AnyEntity } from '@donotdev/core';

import { useCrudStore } from '../CrudStore';
import type { CrudSortChoice } from '../types';
import { getDefaultSort } from '../utils/entitySortOptions';

/** Options for the {@link useCrudSort} hook. */
export interface UseCrudSortOptions {
  /** Entity collection name, or the `EntityFilters` `filterKey` */
  collection: string;
  /** The entity: its `defaultSort` is the default sort (else newest first). */
  entity?: AnyEntity;
}

/** Return type of the {@link useCrudSort} hook. */
export interface UseCrudSortReturn {
  /**
   * The sort in force: the visitor's choice, else the default sort (`entity.defaultSort`,
   * else `createdAt` newest first). What the filters bar's select shows.
   */
  sort: CrudSortChoice;
  /** The visitor's choice; `null` until they pick one. */
  chosen: CrudSortChoice | null;
  /** Store a choice (what the filters bar's sort select does). */
  setSort: (sort: CrudSortChoice) => void;
}

/**
 * Sort of a collection key: the visitor's pick in {@link EntityFilters} for a collection key. The card and
 * table list hooks (`useCrudCardList`, `useCrudList`) apply it themselves (query
 * `orderBy` and `processed`); read it for a list you fetch yourself.
 *
 * @example
 * ```typescript
 * const { sort } = useCrudSort({ collection: productEntity.collection, entity: productEntity });
 * const { items } = useCrudCardList(productEntity, {
 *   queryOptions: { orderBy: [{ field: sort.field, direction: sort.direction }] },
 *   clientSort: null,
 * });
 * ```
 */
export function useCrudSort(options: UseCrudSortOptions): UseCrudSortReturn {
  const { collection, entity } = options;
  const chosen = useCrudStore(
    (state) => state.collections[collection]?.ui?.sort ?? null
  );
  const setSort = (sort: CrudSortChoice) => {
    useCrudStore.getState().setSort(collection, sort);
  };
  return { sort: chosen ?? getDefaultSort(entity), chosen, setSort };
}
