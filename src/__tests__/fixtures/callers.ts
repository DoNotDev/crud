// packages/features/crud/src/__tests__/fixtures/callers.ts

/**
 * @fileoverview Callers of the CRUD tests
 * @description A {@link Caller} at a role (signed in below guest: uid `u-<role>`), the
 * lowest tier, no tenant; overrides for tier, uid and memberships.
 *
 * @version 0.1.0
 * @since 0.5.0
 * @author AMBROISE PARK Consulting
 */

import { guestCaller } from '@donotdev/core';
import type { Caller } from '@donotdev/core';

/**
 * A caller at `role`.
 *
 * @param role - Role (`guest`: no uid)
 * @param overrides - Other keys of the caller
 * @returns The caller
 */
export function callerAs(role: string, overrides: Partial<Caller> = {}): Caller {
  return {
    ...guestCaller(),
    role,
    uid: role === 'guest' ? null : `u-${role}`,
    ...overrides,
  };
}
