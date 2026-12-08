// packages/features/crud/src/types.ts

/**
 * @fileoverview Shared CRUD Types
 * @description Types shared between CrudService and CrudStore.
 *
 * **Architecture:**
 * - TanStack Query = single source of truth for data
 * - CrudStore = only tracks optimistic metadata (optimisticData + originalData)
 * - mergeWithOptimistic merges TanStack cache with optimistic data for display
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type {
  AnyEntity,
  BulkOperations,
  BulkResult,
  CrudCreateInput,
  CrudDocQuery,
  CrudListQuery,
  dndevSchema,
  ICrudAdapter,
  QueryClient,
  QueryOptions,
  PaginatedQueryResult,
  ListSchemaType,
  SecurityContext,
} from '@donotdev/core';

/**
 * Optimistic operation status
 */
export const OPTIMISTIC_STATUSES = {
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  FAILED: 'failed',
} as const;

/** Union of optimistic operation status values: 'pending' | 'confirmed' | 'failed'. */
export type OptimisticStatus =
  (typeof OPTIMISTIC_STATUSES)[keyof typeof OPTIMISTIC_STATUSES];

/** Optimistic mutation operation kind */
export const CRUD_OPERATION = {
  ADD: 'add',
  UPDATE: 'update',
  /** Full document replacement (set/upsert) — cache replaces, not merges */
  SET: 'set',
  DELETE: 'delete',
} as const;

/** Union of CRUD mutation operation kinds: 'add' | 'update' | 'set' | 'delete'. */
export type CrudOperation =
  (typeof CRUD_OPERATION)[keyof typeof CRUD_OPERATION];

/**
 * Optimistic operation metadata
 * Contains both original data (for rollback) and current data (for display)
 */
export interface OptimisticMeta {
  tempId: string;
  originalData: unknown | null; // null = new item (add operation)
  /** Current optimistic data to display (the new/updated value) */
  optimisticData: unknown;
  status: OptimisticStatus;
  operation: CrudOperation;
}

/**
 * Filter state type for list views
 * Persists across navigation within CrudStore
 * - string: single value filter (text, select)
 * - string[]: multi-select filter (multiple values)
 * - { min?: string; max?: string }: range filter (number, date)
 */
export type FilterState = Record<
  string,
  string | string[] | { min?: string; max?: string }
>;

/** A sort the visitor chose: entity field and direction. */
export interface CrudSortChoice {
  field: string;
  direction: 'asc' | 'desc';
}

/**
 * A sort the app computes itself (EntityFilters `extraSorts`), e.g. a price read from another
 * table: `field` is not an entity field (the list hooks never send it to the database), `label`
 * is the translated option text.
 */
export interface CrudExtraSort extends CrudSortChoice {
  label: string;
}

/**
 * Collection UI state (filters, sort, favorites toggle)
 * Persists across navigation
 */
export interface CollectionUIState {
  filters: FilterState;
  /** Sort the visitor chose in the filters bar (`EntityFilters`); absent = nothing chosen yet */
  sort?: CrudSortChoice;
  showFavoritesOnly: boolean;
  /** Persisted items-per-page preference (survives navigation) */
  pageSize?: number;
}

/**
 * CRUD store state interface
 * Note: No data field - TanStack Query owns data, CrudStore only tracks optimistic ops
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
export interface CrudState {
  crudService: CrudServiceInterface | null;

  /** Global flag to hide success toasts (set from app config) */
  hideSuccessToasts: boolean;

  /**
   * Count of confirmed writes (create / update / delete), all collections. Only grows.
   * `useReport` reloads its view when it changes.
   */
  confirmedWrites: number;

  // State per collection
  collections: Record<
    string,
    {
      loading: boolean;
      error: Error | null;
      lastUpdated: number;
      /** Optimistic operation metadata keyed by document id */
      optimistic: Record<string, OptimisticMeta>;
      /** UI state: filters and favorites toggle (persists across navigation) */
      ui: CollectionUIState;
    }
  >;
}

/**
 * CRUD store actions interface
 * Note: No setData/getData - TanStack Query owns data, CrudStore only tracks optimistic ops
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
export interface CrudActions {
  // Service management
  setCrudService: (service: CrudServiceInterface) => void;

  /** Set global flag to hide success toasts (called from app bootstrap) */
  setHideSuccessToasts: (hide: boolean) => void;

  // Collection-level domain methods
  setLoading: (collection: string, loading: boolean) => void;
  setError: (collection: string, error: Error | null) => void;
  clearCollection: (collection: string) => void;
  clearError: (collection: string) => void;

  // UI state (filters, favorites, pageSize) - persists across navigation
  setFilters: (collection: string, filters: FilterState) => void;
  setSort: (collection: string, sort: CrudSortChoice) => void;
  setShowFavoritesOnly: (collection: string, show: boolean) => void;
  setPageSize: (collection: string, pageSize: number) => void;
  getFilters: (collection: string) => FilterState;
  /**
   * URL sync of a filter state (`f_*` params, see CRUD.md "URL sync"). Default: a key
   * that is an entity collection (defineEntity) syncs with that entity's fields; any
   * other key (an `EntityFilters` `filterKey`) does not. `entity` opts a key in
   * (its fields decode the params), `null` opts it out.
   * @since 0.3.0
   */
  setFilterUrlSync: (key: string, entity: AnyEntity | null) => void;
  /**
   * Re-read a URL-synced filter state from the current URL (no-op for other keys, on
   * the server, or while this page's own URL write is pending).
   * @since 0.3.0
   */
  syncFiltersFromUrl: (key: string) => void;
  getShowFavoritesOnly: (collection: string) => boolean;
  getPageSize: (collection: string) => number | undefined;

  // Optimistic operations
  /** Add item optimistically (before server confirms) */
  addOptimistic: (collection: string, tempId: string, data: unknown) => void;
  /** Confirm optimistic add - replace temp item with real item */
  confirmOptimistic: (
    collection: string,
    tempId: string,
    realId: string,
    realData: unknown
  ) => void;
  /** Reject optimistic add - remove temp item */
  rejectOptimistic: (collection: string, tempId: string) => void;

  /** Update item optimistically */
  updateOptimistic: (
    collection: string,
    id: string,
    data: unknown,
    originalData: unknown
  ) => void;
  /** Confirm optimistic update */
  confirmUpdate: (collection: string, id: string) => void;
  /** Reject optimistic update - restore original data */
  rejectUpdate: (collection: string, id: string) => void;

  /** Delete item optimistically (hide but keep for rollback) */
  deleteOptimistic: (
    collection: string,
    id: string,
    originalData: unknown
  ) => void;
  /** Confirm optimistic delete - remove completely */
  confirmDelete: (collection: string, id: string) => void;
  /** Reject optimistic delete - restore item */
  rejectDelete: (collection: string, id: string) => void;

  // Getters
  getLoading: (collection: string) => boolean;
  getError: (collection: string) => Error | null;
  /** Check if item is optimistic (not yet confirmed by server) */
  isOptimistic: (collection: string, id: string) => boolean;
  /** Get optimistic status for an item */
  getOptimisticStatus: (
    collection: string,
    id: string
  ) => OptimisticStatus | null;
  /** Get optimistic data for an item (for display during pending state) */
  getOptimisticData: (collection: string, id: string) => unknown | null;
}

/**
 * Store API type for CrudService - typed instead of any
 * Used by CrudService to type the store it receives
 */
export type CrudStoreApi = {
  getState: () => CrudState & CrudActions;
};

/**
 * Cache options for read operations
 */
export interface CacheOptions {
  /** Bypass cache and fetch directly from adapter */
  noCache?: boolean;
  /** Custom stale time in ms (default: Infinity) */
  staleTime?: number;
}

/**
 * Options for mutation operations (add, update, delete, set)
 */
export interface MutationOptions {
  /**
   * Override success toast behavior for this operation
   * - true: always show toast
   * - false: never show toast
   * - undefined: use global setting (hideSuccessToasts)
   */
  showSuccessToast?: boolean;
  /**
   * `false`: no error toast for a failed `add` and for the rows a `bulk` reports
   * refused (the caller reports them, e.g. one summary for a save made of several
   * writes, or a background write the visitor never asked for). A failed `add` is
   * then not logged either: it is thrown (its code, the backend's message in
   * `details.originalMessage`) for the caller to log once. Default: shown.
   * @since 0.3.9
   */
  showErrorToast?: boolean;
  /**
   * The collection's read schema (`useCrud` passes it): the stored row a write
   * returns is filtered with it for the requester's role before it is cached.
   * @since 0.3.0
   */
  readSchema?: dndevSchema<unknown>;
}

/**
 * CRUD Service Interface
 * Complete interface for CRUD operations with caching and optimistic updates
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
/**
 * TanStack query descriptor of a report read ({@link CrudServiceInterface.getReportQueryOptions}).
 * Its key is `['report', view, <schema field names, sorted>, JSON.stringify(queryOptions)]`
 * (`reportQueryKey`: the columns read are part of it), never `['crud', ...]`:
 * CRUD cache patching and invalidation never touch a report.
 *
 * @template T - Row type of the view
 * @version 0.1.0
 * @since 0.3.12
 */
export interface CrudReportQuery<T> {
  readonly queryKey: readonly ['report', string, string, string];
  queryFn: (context: { client: QueryClient }) => Promise<PaginatedQueryResult<T>>;
}

export interface CrudServiceInterface {
  /** Initialize the CRUD adapter from the provider registry. Call configureProviders() first. */
  initialize(): Promise<void>;
  /** Attach the configured CRUD provider synchronously (safe during render). */
  attachProvider(): boolean;
  /** Server render: list queries run with `client` read as the holder of `accessToken`. */
  bindRequestAccessToken(client: object, accessToken: string): boolean;
  setStore(store: CrudStoreApi): void;

  // Query options for reactive hooks (useQuery)
  /** Schema accepts unknown since OperationSchemas stores dndevSchema<unknown>. T is for return type. */
  getListQueryOptions<T>(
    collection: string,
    queryOptions: QueryOptions,
    schema: dndevSchema<unknown>,
    cacheOptions?: CacheOptions,
    schemaType?: ListSchemaType
  ): CrudListQuery<T>;
  /**
   * Query options of a report: a read-only view read with `report: true`
   * (`QueryOperationOptions`): its rows as the view gives them (no `id` / `status`
   * added, no default order), access-checked and PII-decrypted like a list. Key
   * `['report', view, …]` ({@link CrudReportQuery}). Used by `useReport`.
   * @since 0.3.12
   */
  getReportQueryOptions<T>(
    view: string,
    queryOptions: QueryOptions,
    schema: dndevSchema<unknown>
  ): CrudReportQuery<T>;
  /** Schema accepts unknown since OperationSchemas stores dndevSchema<unknown>. T is for return type. */
  getDocQueryOptions<T>(
    collection: string,
    id: string,
    schema: dndevSchema<unknown>,
    cacheOptions?: CacheOptions
  ): CrudDocQuery<T>;

  // Read operations (with caching)
  get<T>(
    collection: string,
    id: string,
    schema: dndevSchema<T>,
    options?: CacheOptions
  ): Promise<T | null>;
  query<T>(
    collection: string,
    options: QueryOptions,
    schema: dndevSchema<T>,
    cacheOptions?: CacheOptions,
    schemaType?: ListSchemaType
  ): Promise<PaginatedQueryResult<T>>;

  // Write operations (with optimistic + cache updates)
  set<T>(
    collection: string,
    id: string,
    data: T,
    schema: dndevSchema<T>,
    options?: MutationOptions
  ): Promise<Record<string, unknown>>;
  update<T>(
    collection: string,
    id: string,
    data: Partial<T>,
    schema?: dndevSchema<T>,
    options?: MutationOptions
  ): Promise<Record<string, unknown>>;
  /** Logical delete (CRUD rule 3): the update `{ status: 'deleted' }`; `delete` is the hard delete. */
  remove(collection: string, id: string): Promise<void>;
  delete(
    collection: string,
    id: string,
    options?: MutationOptions
  ): Promise<void>;
  add<T extends Record<string, unknown>>(
    collection: string,
    data: CrudCreateInput<T>,
    schema: dndevSchema<T>,
    options?: MutationOptions
  ): Promise<string>;

  /**
   * Bulk write — one adapter call, one audit, one toast. Partial success: rows
   * that fail are returned in `BulkResult.failed`; written rows stay written.
   * An update with `expectedUpdatedAt` the backend refuses as changed since read
   * (`code: 'conflict'`) is not written; it is reverted and refetched wherever it is
   * cached, so screens show the current values.
   *
   * @param schemas - `create` validates inserts + resolves their PII fields;
   *   `update` resolves PII fields on update patches.
   * @throws {Error} {@link BulkCollisionError} when the payload carries an id
   *   in two mutually-exclusive buckets (detected before any side effect).
   *
   * Rows for bulk operations are always treated as object records so PII
   * encryption, cache merging and adapter mapping can rely on key/value
   * semantics.
   */
  bulk<T extends Record<string, unknown>>(
    collection: string,
    ops: BulkOperations<T>,
    schemas: {
      create?: dndevSchema<T>;
      draft?: dndevSchema<T>;
      update?: dndevSchema<T>;
    },
    options?: MutationOptions
  ): Promise<BulkResult>;

  // Subscriptions (with cache sync)
  subscribe<T>(
    collection: string,
    id: string,
    callback: (data: T | null, error?: Error) => void,
    schema: dndevSchema<T>
  ): () => void;
  subscribeToCollection<T>(
    collection: string,
    options: QueryOptions,
    callback: (data: T[], error?: Error) => void,
    schema: dndevSchema<T>
  ): () => void;

  // Optimistic operations
  /** Add with optimistic update - shows item immediately, confirms/rolls back after server */
  addOptimistic<T extends { id?: string }>(
    collection: string,
    data: T,
    schema: dndevSchema<T>,
    options?: MutationOptions
  ): Promise<T & { id: string }>;
  /** Update with optimistic update - shows change immediately, confirms/rolls back after server */
  updateOptimistic<T>(
    collection: string,
    id: string,
    data: Partial<T>,
    schema: dndevSchema<T>,
    options?: MutationOptions
  ): Promise<T>;
  /** Delete with optimistic update - hides item immediately, confirms/restores after server */
  deleteOptimistic(
    collection: string,
    id: string,
    options?: MutationOptions
  ): Promise<void>;

  // Cache control
  /** Invalidate all cached queries for a collection */
  invalidateCollection(collection: string): Promise<void>;
  /**
   * Cache a row stored by a write that did not go through this service (an app
   * RPC, a server function), without a refetch. A row already in a cache of the
   * collection (document cache non-null, or a cached list) replaces it there; a row
   * no cache knows is an insert: document cache set, row added to every cached query
   * of the collection whose filter it matches (`total` bumped), as `add` does.
   * @param row - The full row as the backend returned it, read-filtered for the requester
   * @since 0.3.0
   */
  cacheStored<T extends { id: string }>(collection: string, row: T): void;
  /** Get the shared QueryClient instance from @donotdev/core */
  getQueryClient(): QueryClient;
}

/**
 * @internal
 * Extended interface exposing CrudService's internal instance state to sibling
 * impl files (CrudService.*.ts) without forcing a cycle through CrudService.ts.
 * Not part of the public API — consumers must use CrudServiceInterface.
 */
export interface CrudServiceInternal extends CrudServiceInterface {
  adapter: ICrudAdapter | null;
  store: CrudStoreApi | null;
  security: SecurityContext | null;
  currentUserId: string | null;
  _inflightMutations: Map<string, Promise<unknown>>;
}
