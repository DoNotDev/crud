/**
 * @fileoverview CrudService internal helpers
 * @description Toast/audit/rate-limit/resilience helpers used by the CrudService
 * facade and its impl siblings (mutations, queries, subscriptions, optimistic).
 *
 * **Why this split exists:**
 * The monolithic CrudService.ts exceeded the 500-LOC cap. These helpers are
 * pure, stateless where possible, and take the service instance explicitly so
 * they can live in a sibling file without mixins/proxies. Shared mutable state
 * (`_inflightMutations`, adapter, store, security context) stays on the class.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type { dndevSchema, ICrudAdapter } from '@donotdev/core';
import {
  getEntityByCollection,
  getI18nInstance,
  hasProvider,
  getProvider,
  hasRestrictedVisibility,
  withTimeout,
  DEFAULT_CRUD_TIMEOUT,
} from '@donotdev/core';

import type { CrudServiceInternal, MutationOptions } from './types';

/**
 * Determine if success toast should be shown based on per-call options and global setting
 * - options.showSuccessToast=true → always show
 * - options.showSuccessToast=false → never show
 * - options.showSuccessToast=undefined → use global !hideSuccessToasts
 */
export function shouldShowSuccessToast(
  self: CrudServiceInternal,
  options?: MutationOptions
): boolean {
  if (options?.showSuccessToast === true) return true;
  if (options?.showSuccessToast === false) return false;
  return !self.store?.getState().hideSuccessToasts;
}

/**
 * Resolve PII fields for a collection from `schema.metadata.security.piiFields`
 * (copied from `entity.security` by createSchemas).
 * Returns empty array when no security config or piiFields defined.
 */
function getPiiFields(schema?: dndevSchema<unknown>): string[] {
  return schema?.metadata.security?.piiFields ?? [];
}

/**
 * Decrypt the PII fields of one row read from the adapter (mirrors encryptPii on write).
 * Every read that reaches the TanStack cache goes through here (get, query, the
 * reactive query descriptors, subscriptions), so cached rows are always plaintext.
 *
 * @param self - CrudService (its security context; none = no decryption)
 * @param schema - Schema carrying `metadata.security.piiFields`
 * @param row - Row as returned by the adapter
 * @returns The row with PII fields decrypted
 */
export function decryptPiiRow<T>(
  self: CrudServiceInternal,
  schema: dndevSchema<unknown> | undefined,
  row: T
): T {
  if (!self.security) return row;
  const piiFields = getPiiFields(schema);
  if (piiFields.length === 0) return row;
  return self.security.decryptPii(
    row as unknown as Record<string, unknown>,
    piiFields
  ) as unknown as T;
}

/**
 * Encrypt the PII fields of the values one write sends (mirror of {@link decryptPiiRow}).
 * Every write that reaches the adapter goes through here.
 *
 * @param self - CrudService (its security context; none = no encryption)
 * @param schema - Schema the values were validated with, carrying `metadata.security.piiFields`
 * @param row - Values to write
 * @returns The values with PII fields encrypted
 */
export function encryptPiiRow(
  self: CrudServiceInternal,
  schema: dndevSchema<unknown> | undefined,
  row: Record<string, unknown>
): Record<string, unknown> {
  if (!self.security) return row;
  const piiFields = getPiiFields(schema);
  if (piiFields.length === 0) return row;
  return self.security.encryptPii(row, piiFields);
}

/**
 * Emit a CRUD audit event when security context is present.
 * Skips silently if auditLog is explicitly false on the schema.
 */
export function auditCrud(
  self: CrudServiceInternal,
  type: 'crud.create' | 'crud.read' | 'crud.update' | 'crud.delete',
  collection: string,
  docId?: string,
  userId?: string
): void {
  if (!self.security) return;
  self.security.audit({
    type,
    collection,
    docId,
    userId: userId ?? self.currentUserId ?? undefined,
  });
}

/**
 * Build the rate limit key for a write/read operation.
 * Uses `<userId>:<collection>` when a current user is set, ensuring per-user
 * isolation.
 *
 * **Warning:** Falls back to `<collection>` when no user is set, which means all
 * unauthenticated callers share one rate-limit bucket per collection. A single
 * anonymous client can exhaust the limit for all others. Call `setCurrentUser()`
 * after auth state changes to enable per-user isolation.
 */
export function rateLimitKey(
  self: CrudServiceInternal,
  collection: string
): string {
  return self.currentUserId
    ? `${self.currentUserId}:${collection}`
    : collection;
}

/**
 * Execute an adapter call with timeout and 1 retry on transient errors.
 * Transient errors: network errors, timeouts, 5xx status codes.
 */
export async function withResilience<T>(
  operation: () => Promise<T>,
  timeoutMs: number = DEFAULT_CRUD_TIMEOUT
): Promise<T> {
  try {
    return await withTimeout(operation(), timeoutMs);
  } catch (error) {
    if (isTransientError(error)) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      return await withTimeout(operation(), timeoutMs);
    }
    throw error;
  }
}

export function isTransientError(error: unknown): boolean {
  if (error instanceof Error) {
    if (error.name === 'TimeoutError') return true;
    if (
      error.message.includes('Failed to fetch') ||
      error.message.includes('NetworkError') ||
      error.message.includes('network')
    )
      return true;
    const statusMatch = error.message.match(/(?:status|code)\s*:?\s*(\d{3})/i);
    if (statusMatch?.[1] && parseInt(statusMatch[1]) >= 500) return true;
  }
  return false;
}

/**
 * The service's adapter, attached from the provider registry when it is not yet.
 *
 * @param self - CrudService
 * @returns The adapter
 * @throws When no CRUD provider is configured
 */
export async function ensureAdapter(
  self: CrudServiceInternal
): Promise<ICrudAdapter> {
  if (!self.adapter) await self.initialize();
  if (!self.adapter) throw new Error('Adapter not initialized');
  return self.adapter;
}

/**
 * Throws if `adapter` is direct (neither `serverSideOnly` nor `dbLevelSecurity`) and
 * the entity schema has an app field with restricted visibility (`hasRestrictedVisibility`),
 * or the entity registered for `collection` declares read conditions (`access.readWhen`) or
 * a mirror field (enforced by row security only).
 * The base fields `defineEntity` adds (id, status, createdAt, updatedAt, createdById,
 * updatedById) do not count at their default visibility: on a direct adapter they are
 * readable by whoever can read the document. Call before any adapter read or write, with
 * the adapter that performs it (the shared one, or a request-scoped one on the server).
 */
export function assertCanAccess(
  adapter: ICrudAdapter | null,
  collection: string,
  schema?: dndevSchema<unknown>
): void {
  if (!adapter) return;
  if (
    schema &&
    hasRestrictedVisibility(schema) &&
    !adapter.serverSideOnly &&
    !adapter.dbLevelSecurity
  ) {
    throw new Error(
      `[dndev] Direct adapter cannot access "${collection}": entity has restricted field visibility ` +
        `(a field with a visibility other than 'guest'; the base fields id, status, createdAt, updatedAt, ` +
        `createdById, updatedById at their default visibility do not count). ` +
        `Use a server-side adapter (FunctionsAdapter for Firebase, or SupabaseCrudAdapter: database rules ` +
        `generated from the entities by dn deploy) to enforce field-level security ` +
        `(serverSideOnly = true | dbLevelSecurity = true).`
    );
  }
  const entity = adapter.serverSideOnly || adapter.dbLevelSecurity ? undefined : getEntityByCollection(collection);
  if (entity && hasReadRules(entity)) {
    throw new Error(
      `[dndev] Direct adapter cannot access "${collection}": entity declares access.readWhen or a mirror field, ` +
        `which only the database rules generated from entities enforce (Supabase). Firebase cannot enforce them ` +
        `(dn deploy refuses the entity).`
    );
  }
}

/** Whether an entity declares read conditions (`access.readWhen`) or a mirror field. */
function hasReadRules(entity: { access?: { readWhen?: readonly unknown[] }; fields: Record<string, { mirror?: unknown }> }): boolean {
  return (entity.access?.readWhen?.length ?? 0) > 0 || Object.values(entity.fields).some((field) => field.mirror !== undefined);
}

/**
 * Initialize the CRUD adapter from the provider registry.
 * Apps must call `configureProviders({ crud: adapter })` at startup before any CRUD.
 *
 * @throws If no CRUD provider is configured
 */
export async function initializeImpl(self: CrudServiceInternal): Promise<void> {
  if (attachProviderImpl(self)) {
    if (self.store) self.store.getState().setCrudService(self);
    return;
  }

  if (!hasProvider('crud')) {
    throw new Error(
      '[dndev] No CRUD adapter configured. Call configureProviders({ crud: yourAdapter }) at app startup.\n' +
        'Examples:\n' +
        '  import { FirestoreAdapter } from "@donotdev/firebase";\n' +
        '  import { FunctionsAdapter } from "@donotdev/crud";\n' +
        '  import { SupabaseCrudAdapter } from "@donotdev/supabase";\n' +
        '\n' +
        '  configureProviders({ crud: new FirestoreAdapter() })       // Firebase direct\n' +
        '  configureProviders({ crud: new FunctionsAdapter() })       // via callable functions\n' +
        '  configureProviders({ crud: new SupabaseCrudAdapter(sb) })  // Supabase (generated database rules; writes via the CRUD service)'
    );
  }
}

/**
 * Attach the configured CRUD provider synchronously, without touching the store, so it
 * is safe during render (server render and the hydration pass). `configureProviders`
 * runs at module load on both sides, so the provider is there before the first render.
 *
 * @returns Whether an adapter is attached
 */
export function attachProviderImpl(self: CrudServiceInternal): boolean {
  if (self.adapter) return true;
  if (!hasProvider('crud')) return false;
  self.adapter = getProvider('crud');
  return true;
}

/**
 * Helper to get translated entity name from collection
 * Tries entity-{collection}:name and entity-{singular}:name patterns
 * Falls back to collection name if translation not found
 */
export function getEntityName(collection: string): string {
  const i18n = getI18nInstance();

  let entityNamespace = `entity-${collection}`;
  let translated = i18n.t('name', {
    ns: entityNamespace,
    defaultValue: null,
  });
  if (
    translated &&
    translated !== 'name' &&
    translated !== `${entityNamespace}:name`
  ) {
    return translated;
  }

  if (collection.endsWith('s') && collection.length > 1) {
    const singular = collection.slice(0, -1);
    entityNamespace = `entity-${singular}`;
    translated = i18n.t('name', { ns: entityNamespace, defaultValue: null });
    if (
      translated &&
      translated !== 'name' &&
      translated !== `${entityNamespace}:name`
    ) {
      return translated;
    }
  }

  return collection;
}

/**
 * Run the writes to one document one after the other, in call order (each waits for the
 * one before it, whatever its outcome); writes to different documents run in parallel.
 */
export async function runSerializedMutation<T>(
  self: CrudServiceInternal,
  collection: string,
  id: string,
  run: () => Promise<T>
): Promise<T> {
  const key = `${collection}:${id}`;
  const previous = self._inflightMutations.get(key);
  const promise = previous ? previous.catch(() => {}).then(run) : run();
  self._inflightMutations.set(key, promise);
  try {
    return await promise;
  } finally {
    if (self._inflightMutations.get(key) === promise) {
      self._inflightMutations.delete(key);
    }
  }
}
