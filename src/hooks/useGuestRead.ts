// packages/features/crud/src/hooks/useGuestRead.ts

/**
 * @fileoverview useGuestRead - The list query a signed-out visitor sends
 * @description The `asGuest` option of `useCrudList` / `useCrudCardList`: the entity's
 * visitor filter (`readFilterOf` for `guestCaller()`: hidden statuses, `access.readWhen`)
 * added to the list's own query, whatever the caller's role.
 *
 * @version 0.1.0
 * @since 0.5.1
 * @author AMBROISE PARK Consulting
 */

import { useMemo, useState } from 'react';

import { describeEntity, guestCaller, readFilterOf } from '@donotdev/core';
import type { AnyEntity, QueryOptions } from '@donotdev/core';

/**
 * The list's query, with the visitor's filter added when `asGuest`. Time operands of the
 * read conditions are resolved once, when the list mounts: resolved at each render, an
 * instant would change the query key every render. A date condition (`{ now: 'date' }`)
 * resolves to the same day on the server render and the browser's hydration, so both
 * share one cache entry; a list mounted on another day reads that day's rows.
 *
 * @param entityOrCollection - The list's entity (a collection name cannot be read as a guest)
 * @param asGuest - Add the visitor's filter
 * @param queryOptions - The list's own query
 * @returns The query to send (`queryOptions` itself when not `asGuest`)
 * @throws {Error} When `asGuest` is given a collection name instead of the entity
 */
export function useGuestRead(
  entityOrCollection: AnyEntity | string,
  asGuest: boolean | undefined,
  queryOptions: QueryOptions | undefined
): QueryOptions | undefined {
  if (asGuest && typeof entityOrCollection === 'string') {
    throw new Error(
      `[crud] asGuest needs the entity definition, not the collection name "${entityOrCollection}"`
    );
  }
  const entity = asGuest && typeof entityOrCollection !== 'string' ? entityOrCollection : null;
  const [readAt] = useState(() => new Date());
  return useMemo(() => {
    if (!entity) return queryOptions;
    const guestWhere = readFilterOf(describeEntity(entity), guestCaller(), readAt);
    if (guestWhere.length === 0) return queryOptions;
    return { ...queryOptions, where: [...(queryOptions?.where ?? []), ...guestWhere] };
  }, [entity, readAt, queryOptions]);
}
