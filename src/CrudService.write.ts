/**
 * @fileoverview The steps every single-row client write shares
 * @description `set` / `update` / `add` / `delete` and their optimistic variants run
 * through `runWrite`: overlay in the store, access check, rate limit, the write itself,
 * the toast, and on failure the overlay removed, the error reported and thrown. The
 * query caches are written by the write itself, once the server confirmed: a failure
 * leaves them as they are.
 *
 * @version 0.1.0
 * @since 0.5.3
 * @author AMBROISE PARK Consulting
 */

import { toast } from '@donotdev/components';
import type { dndevSchema, ICrudAdapter } from '@donotdev/core';
import { getI18nInstance, handleError, prepareCreate } from '@donotdev/core';

import {
  assertCanAccess,
  ensureAdapter,
  getEntityName,
  rateLimitKey,
  shouldShowSuccessToast,
} from './CrudService.internal';
import { writeSchemasOf, writtenOf } from './CrudService.writeRules';
import type {
  CrudServiceInternal,
  CrudStoreApi,
  MutationOptions,
} from './types';

type CrudStoreState = ReturnType<CrudStoreApi['getState']>;

/** What the user is told a write did (`messages.<kind>Success` / `messages.<kind>Error`). */
export type WriteKind = 'create' | 'update' | 'delete';

/**
 * Tell the user a write succeeded or failed, naming the entity in their language.
 *
 * @param outcome - Toast type
 * @param kind - The write
 * @param collection - Collection written
 *
 * @version 0.1.0
 * @since 0.5.3
 * @author AMBROISE PARK Consulting
 */
export function toastWrite(
  outcome: 'success' | 'error',
  kind: WriteKind,
  collection: string
): void {
  toast(
    outcome,
    getI18nInstance().t(
      `messages.${kind}${outcome === 'success' ? 'Success' : 'Error'}`,
      { ns: 'crud', entity: getEntityName(collection) }
    )
  );
}

/** One write, as {@link runWrite} runs it. */
export interface WriteSteps<R> {
  kind: WriteKind;
  /** Verb of the error's user message: « Failed to <verb> <collection> » */
  verb: 'save' | 'create' | 'update' | 'delete';
  /** Schema the access check reads; omitted: no check (a delete carries no field) */
  schema?: dndevSchema<unknown>;
  /** Report the write in the collection's `loading` / `error` state */
  tracked: boolean;
  /** The caller reports the failure itself: no toast, not logged, thrown */
  silent?: boolean;
  /** Show the change before the server confirms it */
  apply: (store: CrudStoreState) => void;
  /** Send the write, then cache what was stored, confirm the overlay and audit */
  write: (adapter: ICrudAdapter) => Promise<R>;
  /** Remove what `apply` showed */
  revert: (store: CrudStoreState) => void;
}

/**
 * Run one single-row write: overlay, access check, rate limit, write, toast. Any failure
 * on the way removes the overlay, is reported once and thrown.
 *
 * @param self - CRUD service
 * @param collection - Collection written
 * @param steps - The write
 * @param options - Toast options of the call
 * @returns What `steps.write` returns
 *
 * @version 0.1.0
 * @since 0.5.3
 * @author AMBROISE PARK Consulting
 */
export async function runWrite<R>(
  self: CrudServiceInternal,
  collection: string,
  steps: WriteSteps<R>,
  options?: MutationOptions
): Promise<R> {
  const adapter = await ensureAdapter(self);
  const store = self.store?.getState();
  if (steps.tracked) {
    store?.setLoading(collection, true);
    store?.setError(collection, null);
  }

  try {
    if (store) steps.apply(store);
    if (steps.schema) assertCanAccess(adapter, collection, steps.schema);
    await self.security?.checkRateLimit(
      rateLimitKey(self, collection),
      'write'
    );
    const result = await steps.write(adapter);
    if (shouldShowSuccessToast(self, options)) {
      toastWrite('success', steps.kind, collection);
    }
    return result;
  } catch (error) {
    if (store) steps.revert(store);
    const wrappedError = handleError(error, {
      userMessage: `Failed to ${steps.verb} ${collection}`,
      log: !steps.silent,
    });
    if (!steps.silent) toastWrite('error', steps.kind, collection);
    if (steps.tracked) store?.setError(collection, wrappedError);
    throw wrappedError;
  } finally {
    if (steps.tracked) store?.setLoading(collection, false);
  }
}

/**
 * Validate a new row by the CRUD rules (create) for the write's caller.
 *
 * @param self - CRUD service
 * @param collection - Collection written
 * @param input - Values given by the caller
 * @param context - Write site, named in the error
 * @returns The schema the row was validated with, the values to write, and whether the row is a draft
 * @throws {DoNotDevError} `validation-failed` when a value is invalid
 *
 * @version 0.1.0
 * @since 0.5.3
 * @author AMBROISE PARK Consulting
 */
export async function prepareNewRow<T>(
  self: CrudServiceInternal,
  collection: string,
  input: unknown,
  context: string
): Promise<{
  schema: dndevSchema<T>;
  data: Record<string, unknown>;
  isDraft: boolean;
}> {
  const values = input as Record<string, unknown>;
  const schemas = await writeSchemasOf(self, collection, {
    op: 'create',
    values,
  });
  const prepared = prepareCreate(schemas, values);
  return {
    // why: the entity's schemas are built at runtime (dndevSchema<unknown>); the adapter API carries the caller's row type T
    schema: schemas[prepared.schemaKey] as dndevSchema<T>,
    data: writtenOf(prepared, collection, context),
    isDraft: prepared.schemaKey === 'draft',
  };
}
