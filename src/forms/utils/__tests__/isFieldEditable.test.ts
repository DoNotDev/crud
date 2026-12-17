/**
 * @fileoverview Unit tests for isFieldEditable
 * @description Tests field editability logic (entity descriptor `editableFor`): role hierarchy,
 * audience rules (tier, owner on the row), generated/computed, create-only, booleans,
 * technical fields, unknown fields.
 *
 * @version 0.1.0
 * @since 0.1.0
 * @author AMBROISE PARK Consulting
 */

import { describe, it, expect } from 'vitest';

import { defineEntity, EDITABLE } from '@donotdev/core';
import type { Editable, Visibility } from '@donotdev/core';
import { editableMatrixEntity } from '@dndev/test-entities';

import { isFieldEditable } from '../isFieldEditable';
import { callerAs } from '../../../__tests__/fixtures/callers';

/** Fields edited by an audience rule: a tier, the row's owner. */
const ruledEntity = defineEntity({
  name: 'RuledNote',
  collection: 'ruled_notes',
  ownership: { ownerFields: ['ownerId'] },
  fields: {
    ownerId: { name: 'ownerId', label: 'ownerId', type: 'text', visibility: 'guest', editable: false },
    proNote: { name: 'proNote', label: 'proNote', type: 'text', visibility: 'guest', editable: { tier: 'pro' } },
    ownNote: { name: 'ownNote', label: 'ownNote', type: 'text', visibility: 'guest', editable: 'owner' },
  },
});

/** The field of the shared `editableMatrixEntity` with the given `editable` and visibility. */
function probe(editable: Editable | undefined, visibility: Visibility = 'guest'): string {
  const key = `${String(editable)}|${visibility}`;
  const field = EDITABLE_FIELDS[key];
  if (!field) throw new Error(`editableMatrixEntity has no field for ${key}`);
  return field;
}
const EDITABLE_FIELDS: Record<string, string> = {
  'undefined|guest': 'editableUnset',
  'true|guest': 'editableTrue',
  'false|guest': 'editableFalse',
  [`${EDITABLE.COMPUTED}|guest`]: 'computed',
  [`${EDITABLE.GENERATED}|guest`]: 'generated',
  [`${EDITABLE.CREATE_ONLY}|guest`]: 'createOnly',
  'guest|guest': 'guestRole',
  'user|guest': 'userRole',
  'admin|guest': 'adminRole',
  'moderator|guest': 'moderatorRole',
  'super|guest': 'superRole',
  'undefined|technical': 'technicalUnset',
  'admin|technical': 'technicalAdmin',
};

describe('isFieldEditable', () => {
  // -------------------------------------------------------------------------
  // Defaults
  // -------------------------------------------------------------------------

  describe('defaults', () => {
    it('returns true when editable is undefined', () => {
      expect(isFieldEditable(editableMatrixEntity, probe(undefined), callerAs('user'), 'create')).toBe(true);
      expect(isFieldEditable(editableMatrixEntity, probe(undefined), callerAs('guest'), 'edit')).toBe(true);
    });

    it('returns true when editable is true', () => {
      expect(isFieldEditable(editableMatrixEntity, probe(true), callerAs('guest'), 'create')).toBe(true);
      expect(isFieldEditable(editableMatrixEntity, probe(true), callerAs('user'), 'edit')).toBe(true);
    });

    it('returns false when editable is false', () => {
      expect(isFieldEditable(editableMatrixEntity, probe(false), callerAs('super'), 'create')).toBe(false);
      expect(isFieldEditable(editableMatrixEntity, probe(false), callerAs('admin'), 'edit')).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // Generated / Computed
  // -------------------------------------------------------------------------

  describe('generated and computed', () => {
    it('returns false for generated fields regardless of role or operation', () => {
      expect(isFieldEditable(editableMatrixEntity, probe(EDITABLE.GENERATED), callerAs('super'), 'create')).toBe(
        false
      );
      expect(isFieldEditable(editableMatrixEntity, probe(EDITABLE.GENERATED), callerAs('admin'), 'edit')).toBe(false);
      expect(isFieldEditable(editableMatrixEntity, probe(EDITABLE.GENERATED), callerAs('guest'), 'create')).toBe(
        false
      );
    });

    it('returns false for computed fields regardless of role or operation', () => {
      expect(isFieldEditable(editableMatrixEntity, probe(EDITABLE.COMPUTED), callerAs('super'), 'create')).toBe(false);
      expect(isFieldEditable(editableMatrixEntity, probe(EDITABLE.COMPUTED), callerAs('admin'), 'edit')).toBe(false);
      expect(isFieldEditable(editableMatrixEntity, probe(EDITABLE.COMPUTED), callerAs('user'), 'create')).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // Create-only
  // -------------------------------------------------------------------------

  describe('create-only', () => {
    it('returns true for create operation', () => {
      expect(isFieldEditable(editableMatrixEntity, probe(EDITABLE.CREATE_ONLY), callerAs('user'), 'create')).toBe(
        true
      );
      expect(isFieldEditable(editableMatrixEntity, probe(EDITABLE.CREATE_ONLY), callerAs('admin'), 'create')).toBe(
        true
      );
    });

    it('returns false for edit operation', () => {
      expect(isFieldEditable(editableMatrixEntity, probe(EDITABLE.CREATE_ONLY), callerAs('user'), 'edit')).toBe(false);
      expect(isFieldEditable(editableMatrixEntity, probe(EDITABLE.CREATE_ONLY), callerAs('super'), 'edit')).toBe(
        false
      );
    });
  });

  // -------------------------------------------------------------------------
  // Role-based (hierarchy: guest < user < admin < super)
  // -------------------------------------------------------------------------

  describe('role hierarchy', () => {
    it('admin field: admin+ can edit, below cannot', () => {
      expect(isFieldEditable(editableMatrixEntity, probe('admin'), callerAs('guest'), 'edit')).toBe(false);
      expect(isFieldEditable(editableMatrixEntity, probe('admin'), callerAs('user'), 'edit')).toBe(false);
      expect(isFieldEditable(editableMatrixEntity, probe('admin'), callerAs('admin'), 'edit')).toBe(true);
      expect(isFieldEditable(editableMatrixEntity, probe('admin'), callerAs('super'), 'edit')).toBe(true);
    });

    it('user field: user+ can edit, guest cannot', () => {
      expect(isFieldEditable(editableMatrixEntity, probe('user'), callerAs('guest'), 'edit')).toBe(false);
      expect(isFieldEditable(editableMatrixEntity, probe('user'), callerAs('user'), 'edit')).toBe(true);
      expect(isFieldEditable(editableMatrixEntity, probe('user'), callerAs('admin'), 'edit')).toBe(true);
      expect(isFieldEditable(editableMatrixEntity, probe('user'), callerAs('super'), 'edit')).toBe(true);
    });

    it('super field: only super can edit', () => {
      expect(isFieldEditable(editableMatrixEntity, probe('super'), callerAs('guest'), 'edit')).toBe(false);
      expect(isFieldEditable(editableMatrixEntity, probe('super'), callerAs('user'), 'edit')).toBe(false);
      expect(isFieldEditable(editableMatrixEntity, probe('super'), callerAs('admin'), 'edit')).toBe(false);
      expect(isFieldEditable(editableMatrixEntity, probe('super'), callerAs('super'), 'edit')).toBe(true);
    });

    it('guest field: everyone can edit', () => {
      expect(isFieldEditable(editableMatrixEntity, probe('guest'), callerAs('guest'), 'edit')).toBe(true);
      expect(isFieldEditable(editableMatrixEntity, probe('guest'), callerAs('user'), 'create')).toBe(true);
    });

    it('role check works for both create and edit operations', () => {
      expect(isFieldEditable(editableMatrixEntity, probe('admin'), callerAs('admin'), 'create')).toBe(true);
      expect(isFieldEditable(editableMatrixEntity, probe('admin'), callerAs('admin'), 'edit')).toBe(true);
      expect(isFieldEditable(editableMatrixEntity, probe('admin'), callerAs('user'), 'create')).toBe(false);
      expect(isFieldEditable(editableMatrixEntity, probe('admin'), callerAs('user'), 'edit')).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // Edge cases
  // -------------------------------------------------------------------------

  describe('edge cases', () => {
    it('unknown role string returns false (hasRoleAccess fail-safe)', () => {
      expect(isFieldEditable(editableMatrixEntity, probe('admin'), callerAs('unknown-role'), 'edit')).toBe(false);
    });

    it('unknown editable role string is checked via hierarchy', () => {
      // A custom role string not in ROLE_HIERARCHY defaults to Infinity required level
      expect(isFieldEditable(editableMatrixEntity, probe('moderator'), callerAs('admin'), 'edit')).toBe(false);
      expect(isFieldEditable(editableMatrixEntity, probe('moderator'), callerAs('super'), 'edit')).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // Descriptor rules (regression: same rule as forms and grids)
  // -------------------------------------------------------------------------

  describe('descriptor rules', () => {
    it('technical fields are read-only unless editable says otherwise', () => {
      expect(isFieldEditable(editableMatrixEntity, probe(undefined, 'technical'), callerAs('super'), 'edit')).toBe(false);
      expect(isFieldEditable(editableMatrixEntity, probe('admin', 'technical'), callerAs('admin'), 'edit')).toBe(true);
    });

    it('backend-generated names are never editable', () => {
      // editableMatrixEntity sets `createdAt: { editable: true }`.
      expect(isFieldEditable(editableMatrixEntity, 'createdAt', callerAs('super'), 'create')).toBe(false);
    });

    it('a tier rule admits that tier and above, and admins', () => {
      expect(isFieldEditable(ruledEntity, 'proNote', callerAs('user'), 'edit')).toBe(false);
      expect(isFieldEditable(ruledEntity, 'proNote', callerAs('user', { tier: 'pro' }), 'edit')).toBe(true);
      expect(isFieldEditable(ruledEntity, 'proNote', callerAs('admin'), 'edit')).toBe(true);
    });

    it('an owner rule reads the row: its owner edits, others and no row do not', () => {
      const user = callerAs('user');
      expect(isFieldEditable(ruledEntity, 'ownNote', user, 'edit', { ownerId: 'u-user' })).toBe(true);
      expect(isFieldEditable(ruledEntity, 'ownNote', user, 'edit', { ownerId: 'someone' })).toBe(false);
      expect(isFieldEditable(ruledEntity, 'ownNote', user, 'edit')).toBe(false);
      expect(isFieldEditable(ruledEntity, 'ownNote', callerAs('admin'), 'edit')).toBe(true);
    });

    it('throws for a field the entity does not have', () => {
      expect(() => isFieldEditable(editableMatrixEntity, 'missing', callerAs('admin'), 'edit')).toThrow(/no field "missing"/);
    });
  });
});
