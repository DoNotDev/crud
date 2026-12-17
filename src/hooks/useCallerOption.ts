// packages/features/crud/src/hooks/useCallerOption.ts

/**
 * @fileoverview The caller a CRUD hook was given, stable
 * @description Forms and child-row grids take `caller` as an option (`useCaller()` in
 * `@donotdev/ui`). This keeps one object per caller (same uid, role, tier, memberships,
 * visitor, aal) across renders, so memoized field sets and the form store do not churn on
 * a caller rebuilt inline, and gives a guest when none is passed (most restrictive).
 *
 * @version 0.1.0
 * @since 0.5.0
 * @author AMBROISE PARK Consulting
 */

import { useMemo } from 'react';

import { guestCaller } from '@donotdev/core';
import type { Caller } from '@donotdev/core';

/** The caller when none is given: a guest (one object, stable). */
const GUEST: Caller = guestCaller();

/**
 * The caller given to a hook, stable across renders while its content is the same.
 *
 * @param caller - The caller option (undefined: a guest)
 * @returns A stable caller
 *
 * @version 0.1.0
 * @since 0.5.0
 */
export function useCallerOption(caller: Caller | undefined): Caller {
  const signature = caller === undefined ? '' : JSON.stringify(caller);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- why: the signature identifies the caller's content
  return useMemo(() => caller ?? GUEST, [signature]);
}
