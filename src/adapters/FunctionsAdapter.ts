// packages/features/crud/src/adapters/FunctionsAdapter.ts

/**
 * @fileoverview Firebase Functions Backend Adapter
 * @description HTTP callable Functions adapter for secure CRUD operations
 *
 * **Features:**
 * - Server-side security (admin checks, auth verification)
 * - Schema validation on server
 * - Idempotency keys support
 * - Audit logs and metadata
 * - Rate limiting
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type {
  BulkOperations,
  BulkResult,
  CrudOperationOptions,
  dndevSchema,
  ICallableProvider,
  ICrudAdapter,
  ListSchemaType,
  PaginatedQueryResult,
  ServiceWrites,
} from '@donotdev/core';
import {
  getProvider,
  LIST_SCHEMA_TYPE,
  serviceWrites,
  validateWithSchema,
  wrapCrudError,
} from '@donotdev/core';

/**
 * Query options for Functions queries
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
export interface FunctionsQueryOptions {
  where?: Array<{ field: string; operator: string; value: unknown }>;
  orderBy?: Array<{ field: string; direction?: 'asc' | 'desc' }>;
  limit?: number;
  /** Cursor from previous page (QueryOptions uses startAfter; server uses startAfterId) */
  startAfter?: string | null;
  startAfterId?: string;
  /** Also count every matching row (`QueryOptions.count`): `total` only when asked */
  count?: boolean;
}

/**
 * Functions backend adapter
 * Works with any collection dynamically (collection name passed per operation)
 * Assumes Functions are named: `get_${collection}`, `create_${collection}`, etc.
 *
 * All backends go through ICallableProvider. If none configured, falls back to FirebaseCallableProvider.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
export class FunctionsAdapter implements ICrudAdapter {
  readonly serverSideOnly = true;

  /**
   * Resolve ICallableProvider from provider registry.
   * Consumer must configure via configureProviders({ callable: adapter }).
   */
  private getCallable(): ICallableProvider {
    return getProvider('callable');
  }

  /**
   * Get callable function invoker. Always uses ICallableProvider (configured or Firebase fallback).
   */
  private async getCallableFn<TReq, TRes>(
    functionName: string
  ): Promise<(data: TReq) => Promise<{ data: TRes }>> {
    const callable = this.getCallable();
    return async (data: TReq) => ({
      data: await callable.call<TReq, TRes>(functionName, data),
    });
  }

  async get<T>(
    collectionName: string,
    id: string,
    schema: dndevSchema<unknown>
  ): Promise<T | null> {
    const functionName = `get_${collectionName}`;
    const getFn = await this.getCallableFn<{ id: string }, T>(functionName);
    try {
      const result = await getFn({ id });
      const data = result.data;
      // Validate response if schema provided
      if (schema) {
        const validated = validateWithSchema(
          schema,
          data,
          'FunctionsAdapter.get'
        ) as Record<string, unknown>;
        return { ...validated, id } as T;
      }
      // Include document ID in result (mirrors FirestoreAdapter contract)
      return { ...(data as Record<string, unknown>), id } as T;
    } catch (error) {
      throw wrapCrudError(error, 'FunctionsAdapter', 'get', collectionName, id);
    }
  }

  /** The CRUD service's writes (`create_` / `update_` / `delete_` / `bulk_<collection>`). */
  private writes(): ServiceWrites {
    return serviceWrites(this.getCallable(), 'FunctionsAdapter');
  }

  /** A full replacement: the service's update of the whole row. Returns the stored row. */
  async set<T>(
    collectionName: string,
    id: string,
    data: T,
    schema: dndevSchema<T>
  ): Promise<Record<string, unknown>> {
    const validated = schema ? validateWithSchema(schema, data, 'FunctionsAdapter.set') : data;
    // why: a validated entity row is a record
    return this.writes().update(collectionName, id, validated as Record<string, unknown>);
  }

  /** Returns the stored row (read back by the service after the write). */
  async update<T>(collectionName: string, id: string, data: Partial<T>): Promise<Record<string, unknown>> {
    // why: a partial entity row is a record
    return this.writes().update(collectionName, id, data as Record<string, unknown>);
  }

  async delete(collectionName: string, id: string): Promise<void> {
    await this.writes().delete(collectionName, id);
  }

  /**
   * Bulk through the service's `bulk_<collection>` (`serviceWrites`): an id in two buckets
   * throws `BulkCollisionError` before any call, an empty bulk is a zeroed result, the
   * request and the reply are validated. The service validates every row against the entity.
   *
   * @param collection - Target collection (drives the callable name)
   * @param ops - Bulk operations to perform. All buckets are optional.
   * @param _schema - Unused: the service validates each row against the entity's schemas
   * @param _options - Unused: audit and rate limits are the service's
   * @returns The server-echoed ids, order-preserved per bucket
   */
  async bulk<T extends Record<string, unknown>>(
    collection: string,
    ops: BulkOperations<T>,
    _schema?: dndevSchema<T>,
    _options?: CrudOperationOptions
  ): Promise<BulkResult> {
    return this.writes().bulk(collection, ops);
  }

  /** Returns the stored row (with `findOrCreate`, the row already holding the unique key). */
  async add<T>(
    collectionName: string,
    data: T,
    schema?: dndevSchema<T>
  ): Promise<{ id: string; data: Record<string, unknown> }> {
    const validated = schema ? validateWithSchema(schema, data, 'FunctionsAdapter.add') : data;
    // why: a validated entity row is a record
    const row = await this.writes().create(collectionName, validated as Record<string, unknown>);
    return { id: row.id, data: row };
  }

  async query<T>(
    collectionName: string,
    options: FunctionsQueryOptions,
    schema: dndevSchema<unknown>,
    schemaType: ListSchemaType = LIST_SCHEMA_TYPE.LIST
  ): Promise<PaginatedQueryResult<T>> {
    const functionName =
      schemaType === LIST_SCHEMA_TYPE.LIST_CARD
        ? `listCard_${collectionName}`
        : `list_${collectionName}`;

    // Transform options to server format
    // Server expects: { where: Array<[field, op, value]>, orderBy: Array[field, dir]>, limit, startAfterId, search }
    const serverParams: {
      where?: Array<[string, string, unknown]>;
      orderBy?: Array<[string, 'asc' | 'desc']>;
      limit?: number;
      startAfterId?: string;
      count?: boolean;
    } = {};

    if (options.where) {
      serverParams.where = options.where.map((w) => [
        w.field,
        w.operator,
        w.value,
      ]);
    }
    if (options.orderBy) {
      serverParams.orderBy = options.orderBy.map((o) => [
        o.field,
        (o.direction || 'asc') as 'asc' | 'desc',
      ]);
    }
    if (options.limit) {
      serverParams.limit = options.limit;
    }
    if (options.startAfter) {
      serverParams.startAfterId = options.startAfter;
    }
    if (options.count) {
      serverParams.count = true;
    }

    const listFn = await this.getCallableFn<
      typeof serverParams,
      {
        items: T[];
        lastVisible: string | null;
        count?: number;
        hasMore: boolean;
      }
    >(functionName);

    try {
      const result = await listFn(serverParams);
      if (!result.data) {
        throw wrapCrudError(
          new Error('Query function returned no data'),
          'FunctionsAdapter',
          'query',
          collectionName
        );
      }
      return {
        items: result.data.items,
        ...(typeof result.data.count === 'number' && { total: result.data.count }),
        hasMore: result.data.hasMore,
        lastVisible: result.data.lastVisible,
      };
    } catch (error) {
      throw wrapCrudError(error, 'FunctionsAdapter', 'query', collectionName);
    }
  }

  // Functions backend doesn't support subscriptions — return no-op instead of throwing
  // CrudService guards with `if (!adapter.subscribe)` but the method IS defined,
  // so throwing would crash callers. Warn + no-op is the correct degradation.
  subscribe<T>(): () => void {
    if (process.env.NODE_ENV === 'development') {
      console.warn(
        '[dndev] FunctionsAdapter: subscriptions not supported. Use Firestore backend for real-time features.'
      );
    }
    return () => {};
  }

  subscribeToCollection<T>(): () => void {
    if (process.env.NODE_ENV === 'development') {
      console.warn(
        '[dndev] FunctionsAdapter: subscriptions not supported. Use Firestore backend for real-time features.'
      );
    }
    return () => {};
  }
}
