/**
 * @fileoverview useBaseCrudList Hook - Internal Base Hook for List Operations
 * @description Shared implementation for useCrudList and useCrudCardList.
 * Not exported to consumers - internal use only.
 *
 * @version 0.1.0
 * @since 0.0.10
 * @author AMBROISE PARK Consulting
 */

import { useMemo, useCallback, useRef, useState, useEffect } from 'react';

import { isClient, useQuery } from '@donotdev/core';
import type {
  AnyEntity,
  FeatureStatus,
  ListSchemaType,
  QueryOptions,
} from '@donotdev/core';

import { useCrudStore } from './CrudStore';
import { CRUD_OPERATION } from './types';
import type { OptimisticMeta } from './types';
import { useCrud, getCrudServiceInstance, EMPTY_OPTIMISTIC } from './useCrud';
import type { UseCrudOptions } from './useCrud';
import { useServerPrefetch } from './useServerPrefetch';
import {
  effectivePageMode,
  forgetCursors,
  listRead,
  newCursorCache,
  outgrowsClientRead,
  pageOf,
} from './utils/cursorPages';
import type { PaginationConfig } from './utils/cursorPages';
import { mergeWithOptimistic } from './utils/mergeWithOptimistic';
import { injectScopeFilter, getCurrentScopeValue } from './utils/scopeUtils';
import { useRowTranslator } from './utils/useRowTranslator';

export type { PaginationConfig } from './utils/cursorPages';

/** Base options for list hooks */
export interface UseBaseCrudListOptions<T> extends UseCrudOptions<T> {
  /** Automatically fetch data on mount (default: true) */
  enabled?: boolean;
  /** Where/orderBy/limit passed to query */
  queryOptions?: QueryOptions;
}

/** Base return type for list hooks */
export interface UseBaseCrudListReturn<T> {
  status: FeatureStatus;
  data: { items: T[]; total?: number } | null;
  /** Convenience: items array (data?.items ?? []) */
  items: T[];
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
  /** Effective pagination mode after auto-detection. 'client' or 'server'. */
  effectiveMode: 'client' | 'server';
}

/**
 * Internal base hook for list operations
 * Used by useCrudList and useCrudCardList
 *
 * @internal Not exported to consumers
 */
export function useBaseCrudList<T extends { id: string } = { id: string }>(
  entityOrCollection: AnyEntity | string,
  schemaType: ListSchemaType,
  pagination: PaginationConfig | null,
  options: UseBaseCrudListOptions<T> = {}
): UseBaseCrudListReturn<T> {
  const enabled = options.enabled ?? true;

  const status = useCrud('status');
  const isAvailable = status === 'ready';

  const crud = useCrud<T>(entityOrCollection, options);
  const {
    error: crudError,
    invalidate,
    _collection: collection,
    _schemas: schemas,
    _cacheOptions: cacheOptions,
    _scope: scope,
  } = crud;

  const optimistic = useCrudStore(
    (state) => state.collections[collection]?.optimistic || EMPTY_OPTIMISTIC
  ) as Record<string, OptimisticMeta>;

  const scopeValue = getCurrentScopeValue(scope);
  const cursorsKey = JSON.stringify([
    collection,
    options.queryOptions,
    scopeValue,
    pagination?.pageSize,
  ]);
  const cursors = useMemo(newCursorCache, [cursorsKey]);
  /** The page the current server read starts (`pageRead`), to cut its rows. */
  const readFromPageRef = useRef<number>(1);

  const [autoSwitchedToServer, setAutoSwitchedToServer] = useState(false);
  const effectiveMode = pagination
    ? effectivePageMode(pagination.mode, autoSwitchedToServer)
    : 'client';

  const queryOptions = useMemo(() => {
    if (!isAvailable || !schemas) return null;
    const service = getCrudServiceInstance();
    if (!service) return null;

    const schema = schemas.get;

    const scopedQueryOptions = injectScopeFilter(options.queryOptions, scope);

    if (!pagination) {
      return service.getListQueryOptions<T>(
        collection,
        scopedQueryOptions,
        schema,
        cacheOptions,
        schemaType
      );
    }

    const read = listRead(
      scopedQueryOptions,
      pagination,
      effectiveMode,
      cursors
    );
    readFromPageRef.current = read.fromPage;
    return service.getListQueryOptions<T>(
      collection,
      read.options,
      schema,
      cacheOptions,
      schemaType
    );
  }, [
    isAvailable,
    collection,
    cacheOptions,
    schemas ? 'hasSchema' : 'noSchema',
    schemaType,
    effectiveMode,
    pagination?.page,
    pagination?.pageSize,
    options.queryOptions,
    scope?.provider,
    scopeValue,
    cursors,
  ]);

  const {
    data: queryData,
    isLoading,
    isFetching,
    error: queryError,
    refetch,
  } = useQuery({
    queryKey: queryOptions?.queryKey ?? ['crud', collection, 'disabled'],
    queryFn: queryOptions?.queryFn ?? (() => Promise.resolve({ items: [] })),
    staleTime: queryOptions?.staleTime,
    enabled: enabled && !!queryOptions,
  });

  useServerPrefetch(queryOptions, enabled, scope);
  const onServer = !isClient();

  useEffect(() => {
    if (pagination && outgrowsClientRead(pagination.mode, autoSwitchedToServer, queryData)) {
      setAutoSwitchedToServer(true);
    }
  }, [queryData, pagination?.mode, autoSwitchedToServer]);

  const translateRow = useRowTranslator(entityOrCollection, options);
  const processedData = useMemo(() => {
    if (!queryData || !isAvailable) return { items: [], total: undefined };

    let items = queryData.items;

    if (effectiveMode === 'server' && pagination && items.length > 0) {
      items = pageOf(
        items,
        queryData.lastVisible,
        cursors,
        readFromPageRef.current,
        pagination.page,
        pagination.pageSize,
        (item) => item.id
      );
    }

    const mergedItems = mergeWithOptimistic(items, optimistic);

    const queryDataIds = new Set(items.map((item) => item.id));
    let optimisticAdditions = 0;
    let optimisticDeletions = 0;

    for (const [id, meta] of Object.entries(optimistic)) {
      if (meta.operation === CRUD_OPERATION.ADD && !queryDataIds.has(id)) {
        optimisticAdditions++;
      } else if (
        meta.operation === CRUD_OPERATION.DELETE &&
        queryDataIds.has(id)
      ) {
        optimisticDeletions++;
      }
    }

    const baseTotal = queryData.total ?? items.length;
    const adjustedTotal = baseTotal + optimisticAdditions - optimisticDeletions;

    return {
      items: mergedItems.map(translateRow),
      total: adjustedTotal,
    };
  }, [
    queryData,
    optimistic,
    translateRow,
    isAvailable,
    effectiveMode,
    pagination?.page,
    pagination?.pageSize,
    cursors,
  ]);

  const refreshList = useCallback(async () => {
    if (!isAvailable) return;
    forgetCursors(cursors);
    if (enabled) await invalidate();
    else await refetch();
  }, [invalidate, refetch, isAvailable, enabled, cursors]);

  if (!isAvailable) {
    const noop = async () => {};
    return {
      status,
      data: { items: [], total: undefined },
      items: [],
      loading: true,
      fetching: false,
      error: crudError,
      mutate: noop,
      refresh: noop,
      isAvailable: false,
      effectiveMode,
    };
  }

  const items = processedData?.items ?? [];

  return {
    status,
    data: processedData,
    items,
    loading: onServer ? enabled && queryData === undefined : isLoading,
    fetching: onServer ? false : isFetching,
    error: onServer ? null : (queryError ?? crudError),
    mutate: refreshList,
    refresh: refreshList,
    isAvailable: true,
    effectiveMode,
  };
}
