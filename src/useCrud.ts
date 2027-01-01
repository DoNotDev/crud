'use client';

/**
 * @fileoverview useCrud Hook - THE Parent CRUD Hook
 * @description Primary hook for all CRUD operations. Handles initialization, actions,
 * and provides state for child hooks (useCrudList, useCrudCardList).
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { useEffect, useMemo, useCallback } from 'react';

import {
  useFeatureConsent,
  FRAMEWORK_FEATURES,
  FEATURE_STATUS,
  handleError,
  isClient,
  createSchemas,
  DEGRADED_CRUD_API,
  getGlobalSingleton,
} from '@donotdev/core';
import type {
  AnyEntity,
  BulkOperations,
  BulkResult,
  CrudCreateInput,
  dndevSchema,
  FeatureStatus,
  InferEntityRow,
  OperationSchemas,
  CrudAPI,
  ScopeConfig,
  QueryOptions,
} from '@donotdev/core';

import { getCrudService } from './CrudService';
import { useCrudStore } from './CrudStore';
import type {
  CrudServiceInterface,
  CacheOptions,
  MutationOptions,
} from './types';
import { injectScope, injectScopeFilter } from './utils/scopeUtils';

export const EMPTY_DATA: Record<string, unknown> = {};
export const EMPTY_OPTIMISTIC: Record<string, unknown> = {};

interface CrudSingletonState {
  service: CrudServiceInterface | null;
  initPromise: Promise<void> | null;
  errorNotified: boolean;
}

function getCrudState(): CrudSingletonState {
  return getGlobalSingleton<CrudSingletonState>('crud-service', () => ({
    service: null,
    initPromise: null,
    errorNotified: false,
  }));
}

/**
 * Get the current CrudService instance (for use in callbacks)
 */
export function getCrudServiceInstance(): CrudServiceInterface | null {
  return readyCrudService();
}

/**
 * The CRUD service, usable during render as soon as the app has configured its CRUD
 * provider (`configureProviders` runs at module load, on the server and in the browser).
 * The server render and the hydration pass then build the same queries and render the
 * same data; waiting for an effect left both on "initializing" (empty first paint).
 * The store is not touched here (render-safe); the init effect publishes the service.
 */
function readyCrudService(): CrudServiceInterface | null {
  const crudState = getCrudState();
  const service =
    crudState.service ?? getCrudService();
  if (!service.attachProvider()) return null;
  if (!crudState.service) {
    service.setStore(useCrudStore);
    crudState.service = service;
  }
  return service;
}


/** Options for the {@link useCrud} hook. */
export interface UseCrudOptions<T> {
  schema?: dndevSchema<T>;
  /** Entity definition - auto-generates schema if schema not provided */
  entity?: AnyEntity;
  /** TanStack Query stale time in ms (default: Infinity) */
  staleTime?: number;
  /** Disable caching (bypass TanStack Query) */
  noCache?: boolean;
  /**
   * Read hooks (`useCrudDoc`, `useCrudList`, `useCrudCardList`): show fields defined
   * with `i18n: true` in the current language (default true). Edit forms pass false:
   * they must load and save the stored default-language values.
   *
   * @since 0.2.3
   */
  translate?: boolean;
}

/**
 * CRUD API return type - Single Document & Actions
 */
export interface UseCrudReturn<
  T extends Record<string, unknown>,
> extends CrudAPI<T> {
  /**
   * Bulk write — inserts + updates + deletes in one adapter call. Partial
   * success: rows that are written stay written; rows that fail are listed in
   * `result.failed` (with the reason) and only they are reverted in the cache.
   * One audit entry, one rate-limit hit, one toast. Throws `BulkCollisionError`
   * when the payload carries the same id in two mutually-exclusive buckets.
   *
   * @example
   * ```tsx
   * const { bulk } = useCrud<Event>(eventEntity);
   * await bulk({ inserts, updates, deletes });
   * ```
   */
  bulk: (
    ops: BulkOperations<T>,
    options?: MutationOptions
  ) => Promise<BulkResult>;


  /** @internal Collection name */
  _collection: string;
  /** @internal Generated schemas */
  _schemas: OperationSchemas | undefined;
  /** @internal Cache options */
  _cacheOptions: CacheOptions;
  /** @internal Scope configuration (for multi-tenancy) */
  _scope: ScopeConfig | undefined;
}


/**
 * React hook for CRUD actions. It loads nothing by itself.
 *
 * Use this hook for:
 * - Checking feature status: `const status = useCrud('status');`
 * - Adding, updating, deleting items
 * - A one-off read in a handler (`get` / `query`, e.g. an export on click)
 *
 * To show data use `useCrudDoc`, `useCrudList` or `useCrudCardList`, never `get` / `query` in a
 * `useEffect`: effects do not run on the server and their result does not follow later edits.
 *
 * **IMPORTANT: Always destructure the return value.**
 * The returned object is a new reference every render (same pattern as
 * TanStack Query). Individual methods (`get`, `query`, `add`, `update`,
 * `delete`) are `useCallback`-stable and safe in dependency arrays.
 * The whole object in a dependency array re-runs it every render.
 *
 * @example
 * ```tsx
 * // Correct — destructure, use stable methods in deps
 * const { query, add } = useCrud<Car>(carEntity);
 * const onExport = useCallback(() => query({ limit: 50 }).then(download), [query]);
 *
 * // WRONG — new object, so a new callback, every render
 * const crud = useCrud<Car>(carEntity);
 * const onExport = useCallback(() => crud.query(...), [crud]);
 * ```
 *
 * @template T - Document type for this collection
 * @param entityOrCollection - Entity definition or collection name
 * @param options - Configuration options
 * @returns CRUD Actions API (destructure before using in deps)
 */
export function useCrud(key: 'status'): FeatureStatus;
export function useCrud<E extends AnyEntity>(
  entity: E,
  options?: UseCrudOptions<InferEntityRow<E>>
): UseCrudReturn<InferEntityRow<E>>;
export function useCrud<
  T extends Record<string, unknown> = Record<string, unknown>,
>(collection: string, options?: UseCrudOptions<T>): UseCrudReturn<T>;
export function useCrud<
  T extends Record<string, unknown> = Record<string, unknown>,
>(
  entityOrCollection: AnyEntity | string,
  options?: UseCrudOptions<T>
): UseCrudReturn<T>;
export function useCrud<
  T extends Record<string, unknown> = Record<string, unknown>,
>(
  entityOrCollectionOrKey: AnyEntity | string | 'status',
  options: UseCrudOptions<T> = {}
): FeatureStatus | UseCrudReturn<T> {
  const canProceed = useFeatureConsent(FRAMEWORK_FEATURES.CRUD);

  const storeCrudService = useCrudStore((state) => state.crudService);
  const isInitializing = canProceed && !storeCrudService && !readyCrudService();
  const status: FeatureStatus = !canProceed
    ? FEATURE_STATUS.DEGRADED
    : isInitializing
      ? FEATURE_STATUS.INITIALIZING
      : FEATURE_STATUS.READY;

  const isStatusCheck = entityOrCollectionOrKey === 'status';
  const entity =
    !isStatusCheck && typeof entityOrCollectionOrKey === 'object'
      ? entityOrCollectionOrKey
      : options.entity;
  const collection = isStatusCheck
    ? '__status__'
    : typeof entityOrCollectionOrKey === 'string'
      ? entityOrCollectionOrKey
      : entityOrCollectionOrKey.collection;

  const scope = entity?.scope;

  const noCache = options.noCache ?? false;
  const staleTime = options.staleTime;

  const cacheOptions: CacheOptions = useMemo(
    () => ({ noCache, staleTime }),
    [noCache, staleTime]
  );

  const schemas: OperationSchemas | undefined = useMemo(() => {
    if (isStatusCheck) return undefined;
    if (options.schema) {
      // why: OperationSchemas is not generic; the caller's dndevSchema<T> is stored row-type-erased
      const schemaTyped = options.schema as dndevSchema<
        Record<string, unknown>
      >;
      return {
        create: schemaTyped,
        draft: schemaTyped,
        update: schemaTyped,
        get: schemaTyped,
        list: schemaTyped,
        listCard: schemaTyped,
        delete: schemaTyped,
      };
    }
    if (entity) {
      return createSchemas(entity);
    }
    return undefined;
  }, [isStatusCheck, options.schema, entity?.name, collection]);

  if (
    process.env.NODE_ENV === 'development' &&
    !isStatusCheck &&
    !collection.startsWith('__') &&
    !schemas
  ) {
    console.warn(
      `[useCrud] No schema provided for collection "${collection}". ` +
        `CRUD operations will return degraded API. Pass { schema } or { entity } to enable.`
    );
  }

  const storeLoading = useCrudStore(
    (state) => state.collections[collection]?.loading || false
  );
  const error = useCrudStore(
    (state) => state.collections[collection]?.error || null
  );


  useEffect(() => {
    if (!isClient()) return;
    if (!canProceed) return;
    if (!schemas) return;

    const { crudService: existingService } = useCrudStore.getState();

    const ready = readyCrudService();
    if (ready) {
      if (!existingService) useCrudStore.getState().setCrudService(ready);
      return;
    }

    const crudState = getCrudState();
    if (existingService) return;
    if (crudState.service) return;
    if (crudState.initPromise) return;

    crudState.initPromise = (async () => {
      try {
        if (crudState.service || useCrudStore.getState().crudService) {
          return;
        }

        const service = getCrudService();
        crudState.service = service;

        service.setStore(useCrudStore);
        await service.initialize();

        crudState.errorNotified = false;

        useCrudStore.getState().setCrudService(service);
      } catch (err) {
        if (!crudState.errorNotified) {
          handleError(err, {
            userMessage: 'Failed to initialize CRUD service.',
            context: { collection },
            severity: 'error',
          });
          crudState.errorNotified = true;
        }
      } finally {
        crudState.initPromise = null;
      }
    })();
  }, [canProceed, collection, schemas ? 'hasSchema' : 'noSchema']);

  const loading = isInitializing || storeLoading;
  const isAvailable = status === FEATURE_STATUS.READY;

  // ==========================================================================
  // CRUD Methods (thin wrappers around CrudService)
  // ==========================================================================
  // why: `schemas` is built per collection at runtime (OperationSchemas holds dndevSchema<Record<string, unknown>>); the `as dndevSchema<T>` casts below re-attach the caller's row type T
  const get = useCallback(
    async (id: string): Promise<T | null> => {
      const service = getCrudServiceInstance();
      if (!service || !schemas) return null;
      return service.get<T>(
        collection,
        id,
        schemas.get as dndevSchema<T>,
        cacheOptions
      );
    },
    [collection, schemas ? 'hasSchema' : 'noSchema', cacheOptions]
  );

  // The CRUD rules (core/schemas crud/) run in the service, on the entity's schemas.
  // why: `schemas` is built per collection at runtime (dndevSchema<unknown>); the service API re-attaches the caller's row type T
  const writeSchemas = schemas as { create: dndevSchema<T>; update: dndevSchema<T>; get: dndevSchema<T> } | undefined;

  const set = useCallback(
    async (
      id: string,
      setData: T,
      options?: MutationOptions
    ): Promise<Record<string, unknown> | undefined> => {
      const service = getCrudServiceInstance();
      if (!service || !writeSchemas) return undefined;
      const scopedData = injectScope(setData, scope);
      return service.set(collection, id, scopedData, writeSchemas.create, {
        ...options,
        readSchema: writeSchemas.get,
      });
    },
    [collection, schemas ? 'hasSchema' : 'noSchema', scope?.provider]
  );

  const update = useCallback(
    async (
      id: string,
      updateData: Partial<T>,
      options?: MutationOptions
    ): Promise<Record<string, unknown> | undefined> => {
      const service = getCrudServiceInstance();
      if (!service || !writeSchemas) return undefined;
      return service.update(collection, id, updateData, writeSchemas.update, {
        ...options,
        readSchema: writeSchemas.get,
      });
    },
    [collection, schemas]
  );

  const remove = useCallback(
    async (id: string): Promise<void> => {
      const service = getCrudServiceInstance();
      if (!service || !writeSchemas) return;
      await service.remove(collection, id);
    },
    [collection, schemas]
  );

  const deleteDoc = useCallback(
    async (id: string, options?: MutationOptions): Promise<void> => {
      const service = getCrudServiceInstance();
      if (!service) return;
      await service.delete(collection, id, options);
    },
    [collection]
  );

  const addFn = useCallback(
    async (
      addData: CrudCreateInput<T>,
      options?: MutationOptions
    ): Promise<string> => {
      const service = getCrudServiceInstance();
      if (!service || !writeSchemas) return '';
      const scopedData = injectScope(addData, scope);
      return service.add(collection, scopedData, writeSchemas.create, {
        ...options,
        readSchema: writeSchemas.get,
      });
    },
    [collection, schemas ? 'hasSchema' : 'noSchema', scope?.provider]
  );


  const bulkFn = useCallback(
    async (
      ops: BulkOperations<T>,
      options?: MutationOptions
    ): Promise<BulkResult> => {
      const service = getCrudServiceInstance();
      if (!service || !schemas)
        return { insertedIds: [], updatedIds: [], deletedIds: [], failed: [] };
      const scopedOps: BulkOperations<T> = {
        inserts: ops.inserts?.map((row) => injectScope(row, scope)),
        updates: ops.updates,
        deletes: ops.deletes,
      };
      return service.bulk<T>(
        collection,
        scopedOps,
        {
          create: schemas.create as dndevSchema<T>,
          draft: schemas.draft as dndevSchema<T>,
          update: schemas.update as dndevSchema<T>,
        },
        options
      );
    },
    [collection, schemas ? 'hasSchema' : 'noSchema', scope?.provider]
  );

  const queryFn = useCallback(
    async (queryOptions: QueryOptions): Promise<T[]> => {
      const service = getCrudServiceInstance();
      if (!service || !schemas) return [];

      const scopedQueryOptions = injectScopeFilter(queryOptions, scope);

      const result = await service.query<T>(
        collection,
        scopedQueryOptions,
        schemas.get as dndevSchema<T>,
        cacheOptions
      );
      return result.items;
    },
    [
      collection,
      schemas ? 'hasSchema' : 'noSchema',
      cacheOptions,
      scope?.provider,
    ]
  );

  const subscribe = useCallback(
    (
      id: string,
      callback: (data: T | null, error?: Error) => void
    ): (() => void) => {
      const service = getCrudServiceInstance();
      if (!service || !schemas) return () => {};
      return service.subscribe(
        collection,
        id,
        callback,
        schemas.get as dndevSchema<T>
      );
    },
    [collection, schemas ? 'hasSchema' : 'noSchema']
  );

  const subscribeToCollection = useCallback(
    (
      queryOptions: QueryOptions,
      callback: (data: T[], error?: Error) => void
    ): (() => void) => {
      const service = getCrudServiceInstance();
      if (!service || !schemas) return () => {};
      return service.subscribeToCollection(
        collection,
        queryOptions,
        callback,
        schemas.get as dndevSchema<T>
      );
    },
    [collection, schemas ? 'hasSchema' : 'noSchema']
  );

  const invalidate = useCallback(async (): Promise<void> => {
    const service = getCrudServiceInstance();
    if (!service) return;
    await service.invalidateCollection(collection);
  }, [collection]);

  if (isStatusCheck) {
    return status;
  }

  if (!isAvailable) {
    return {
      // why: DEGRADED_CRUD_API is one non-generic module constant; its stubs are valid for every T
      ...(DEGRADED_CRUD_API as unknown as UseCrudReturn<T>),
      status,
      loading,
      error,

      subscribe,
      subscribeToCollection,
      invalidate,
      bulk: bulkFn,

      _collection: collection,
      _schemas: schemas,
      _cacheOptions: cacheOptions,
      _scope: scope,
    };
  }

  return {
    status: FEATURE_STATUS.READY,
    loading,
    error,
    get,
    set,
    update,
    remove,
    delete: deleteDoc,
    add: addFn,
    bulk: bulkFn,
    query: queryFn,
    subscribe,
    subscribeToCollection,
    invalidate,
    isAvailable: true,
    _collection: collection,
    _schemas: schemas,
    _cacheOptions: cacheOptions,
    _scope: scope,
  };
}
