// packages/features/crud/src/utils/callerMay.ts

/**
 * @fileoverview Whether the UI offers an entity operation to a caller
 * @description The entity audiences (`access.create` / `read` / `update` / `delete`) read
 * for a {@link Caller}, for UX only (show the add, edit, delete actions): the CRUD service
 * and the database enforce them for every caller.
 *
 * @version 0.1.0
 * @since 0.5.0
 * @author AMBROISE PARK Consulting
 */

import { audienceVerdict, describeEntity } from '@donotdev/core';
import type {
  AnyEntity,
  AudienceOperation,
  AudienceRow,
  Caller,
} from '@donotdev/core';

/**
 * Whether the UI offers an operation of an entity to a caller: its audience admits them,
 * or may on the row (an owner or tenant rule without the row, `audienceVerdict` `'row'`:
 * the server decides per row). With `row`, owner and tenant rules are read on it.
 *
 * The tenant rule of a scoped entity (`scope`) is not read here: the server applies it to
 * every row it returns or writes.
 *
 * @param entity - Entity from `defineEntity()`
 * @param op - Operation (`access.<op>`)
 * @param caller - Who acts (`useCaller()` in `@donotdev/ui`)
 * @param row - The row acted on (stored row), when known
 * @returns False only when the audience cannot admit the caller
 *
 * @example
 * ```typescript
 * const canEdit = callerMay(noteEntity, 'update', caller, note);
 * ```
 *
 * @version 0.1.0
 * @since 0.5.0
 */
export function callerMay(
  entity: AnyEntity,
  op: AudienceOperation,
  caller: Caller,
  row?: AudienceRow
): boolean {
  const { access } = describeEntity(entity);
  return audienceVerdict(access.audience[op], caller, access, row) !== 'no';
}
