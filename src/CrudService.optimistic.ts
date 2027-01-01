/**
 * @fileoverview CrudService optimistic variants
 * @description addOptimistic / updateOptimistic / deleteOptimistic: the writes of
 * `CrudService.mutations.ts` whose overlay carries `_optimistic: true`, so the UI can
 * show a pending write as such, and which leave the collection's `loading` / `error`
 * state alone. The stored row replaces the overlay.
 *
 * @version 0.2.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type { dndevSchema } from '@donotdev/core';

import { createRow, removeRow, updateRow } from './CrudService.mutations';
import type { CrudServiceInternal, MutationOptions } from './types';

export async function addOptimisticImpl<T extends { id?: string }>(
  self: CrudServiceInternal,
  collection: string,
  input: T,
  _schema: dndevSchema<T>,
  options?: MutationOptions
): Promise<T & { id: string }> {
  const { row } = await createRow<T>(self, collection, input, options, true);
  // why: rows are records; T is the caller's row type
  return row as T & { id: string };
}

export async function updateOptimisticImpl<T>(
  self: CrudServiceInternal,
  collection: string,
  id: string,
  patch: Partial<T>,
  _schema: dndevSchema<T>,
  options?: MutationOptions
): Promise<T> {
  const { merged } = await updateRow(self, collection, id, patch, options, true);
  // why: rows are records; T is the caller's row type
  return merged as T;
}

export async function deleteOptimisticImpl(
  self: CrudServiceInternal,
  collection: string,
  id: string,
  options?: MutationOptions
): Promise<void> {
  return removeRow(self, collection, id, options, true);
}
