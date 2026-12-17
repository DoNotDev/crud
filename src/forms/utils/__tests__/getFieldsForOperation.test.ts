/**
 * @fileoverview Unit tests for getFieldsForOperation
 * @description Tests field filtering: visibility (role, tier, owner on the row), editability,
 * generated exclusion, computed read-only and written, vector fields left out, create vs edit.
 *
 * @version 0.1.0
 * @since 0.1.0
 * @author AMBROISE PARK Consulting
 */

import { describe, it, expect } from 'vitest';

import { defineEntity, EDITABLE, type EntityField, type FieldType } from '@donotdev/core';

import { requiredTitleEntity } from '@dndev/test-entities';

import { getFieldsForOperation } from '../getFieldsForOperation';
import { callerAs } from '../../../__tests__/fixtures/callers';

/** Helper to build minimal field config */
function field(
  overrides: Partial<EntityField<FieldType>> = {}
): EntityField<FieldType> {
  return {
    type: 'text',
    name: 'test',
    label: 'Test',
    visibility: 'guest',
    ...overrides,
  } as EntityField<FieldType>;
}

describe('getFieldsForOperation', () => {
  // -------------------------------------------------------------------------
  // Generated / Computed exclusion
  // -------------------------------------------------------------------------

  describe('generated and computed fields', () => {
    const fields: Record<string, EntityField<FieldType>> = {
      title: field({ name: 'title', label: 'Title' }),
      total: field({
        name: 'total',
        label: 'Total',
        editable: EDITABLE.GENERATED,
      }),
      derived: field({
        name: 'derived',
        label: 'Derived',
        editable: EDITABLE.COMPUTED,
      }),
      notes: field({ name: 'notes', label: 'Notes' }),
    };

    it('excludes generated fields from create forms', () => {
      const result = getFieldsForOperation(fields, {
        operation: 'create',
        caller: callerAs('admin'),
      });
      const names = result.map((f) => f.name);
      expect(names).toContain('title');
      expect(names).toContain('notes');
      expect(names).not.toContain('total');
    });

    it('excludes generated fields from edit forms', () => {
      const result = getFieldsForOperation(fields, {
        operation: 'edit',
        caller: callerAs('admin'),
      });
      const names = result.map((f) => f.name);
      expect(names).toContain('title');
      expect(names).toContain('notes');
      expect(names).not.toContain('total');
    });

    // Regression (design 3.4): computed fields were hidden; they are shown
    // read-only and written by the form.
    it.each(['create', 'edit'] as const)(
      'shows computed fields read-only and written on %s, regardless of viewer role',
      (operation) => {
        const result = getFieldsForOperation(fields, {
          operation,
          caller: callerAs('super'),
        });
        expect(result.find((f) => f.name === 'derived')).toMatchObject({
          editable: false,
          written: true,
        });
      }
    );

    it('marks inputs written and read-only fields not written', () => {
      const result = getFieldsForOperation(
        {
          ...fields,
          locked: field({ name: 'locked', label: 'Locked', editable: false }),
        },
        { operation: 'edit', caller: callerAs('admin') }
      );
      expect(result.find((f) => f.name === 'title')).toMatchObject({
        editable: true,
        written: true,
      });
      expect(result.find((f) => f.name === 'locked')).toMatchObject({
        editable: false,
        written: false,
      });
    });
  });

  // -------------------------------------------------------------------------
  // Visibility filtering
  // -------------------------------------------------------------------------

  describe('visibility', () => {
    const fields: Record<string, EntityField<FieldType>> = {
      public: field({ name: 'public', label: 'Public', visibility: 'guest' }),
      secret: field({
        name: 'secret',
        label: 'Secret',
        visibility: 'hidden',
      }),
      system: field({
        name: 'system',
        label: 'System',
        visibility: 'technical',
      }),
      adminOnly: field({
        name: 'adminOnly',
        label: 'Admin Only',
        visibility: 'admin',
      }),
    };

    it('hides hidden fields from all operations', () => {
      const create = getFieldsForOperation(fields, {
        operation: 'create',
        caller: callerAs('super'),
      });
      const edit = getFieldsForOperation(fields, {
        operation: 'edit',
        caller: callerAs('super'),
      });
      expect(create.map((f) => f.name)).not.toContain('secret');
      expect(edit.map((f) => f.name)).not.toContain('secret');
    });

    it('hides technical fields from create forms', () => {
      const result = getFieldsForOperation(fields, {
        operation: 'create',
        caller: callerAs('super'),
      });
      expect(result.map((f) => f.name)).not.toContain('system');
    });

    it('shows technical fields as read-only in edit forms for admins', () => {
      const result = getFieldsForOperation(fields, {
        operation: 'edit',
        caller: callerAs('admin'),
      });
      const systemField = result.find((f) => f.name === 'system');
      expect(systemField).toBeDefined();
      expect(systemField!.editable).toBe(false);
    });

    it('hides admin fields from guest viewers', () => {
      const result = getFieldsForOperation(fields, {
        operation: 'edit',
        caller: callerAs('guest'),
      });
      expect(result.map((f) => f.name)).not.toContain('adminOnly');
    });

    it('shows admin fields to admin viewers', () => {
      const result = getFieldsForOperation(fields, {
        operation: 'edit',
        caller: callerAs('admin'),
      });
      expect(result.map((f) => f.name)).toContain('adminOnly');
    });
  });

  // -------------------------------------------------------------------------
  // Editability
  // -------------------------------------------------------------------------

  describe('editability', () => {
    const fields: Record<string, EntityField<FieldType>> = {
      title: field({ name: 'title', label: 'Title' }),
      adminField: field({
        name: 'adminField',
        label: 'Admin Field',
        editable: 'admin',
      }),
      createOnly: field({
        name: 'createOnly',
        label: 'Create Only',
        editable: EDITABLE.CREATE_ONLY,
      }),
      readOnly: field({
        name: 'readOnly',
        label: 'Read Only',
        editable: false,
      }),
    };

    it('marks admin-only fields as non-editable for users', () => {
      const result = getFieldsForOperation(fields, {
        operation: 'edit',
        caller: callerAs('user'),
      });
      const adminField = result.find((f) => f.name === 'adminField');
      expect(adminField).toBeDefined();
      expect(adminField!.editable).toBe(false);
    });

    it('marks admin-only fields as editable for admins', () => {
      const result = getFieldsForOperation(fields, {
        operation: 'edit',
        caller: callerAs('admin'),
      });
      const adminField = result.find((f) => f.name === 'adminField');
      expect(adminField!.editable).toBe(true);
    });

    it('marks create-only fields as editable on create, read-only on edit', () => {
      const create = getFieldsForOperation(fields, {
        operation: 'create',
        caller: callerAs('user'),
      });
      const edit = getFieldsForOperation(fields, {
        operation: 'edit',
        caller: callerAs('user'),
      });
      expect(create.find((f) => f.name === 'createOnly')!.editable).toBe(true);
      expect(edit.find((f) => f.name === 'createOnly')!.editable).toBe(false);
    });

    it('marks false-editable fields as non-editable', () => {
      const result = getFieldsForOperation(fields, {
        operation: 'edit',
        caller: callerAs('super'),
      });
      expect(result.find((f) => f.name === 'readOnly')!.editable).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // availableFields filter
  // -------------------------------------------------------------------------

  describe('availableFields', () => {
    const fields: Record<string, EntityField<FieldType>> = {
      title: field({ name: 'title', label: 'Title' }),
      description: field({ name: 'description', label: 'Description' }),
      notes: field({ name: 'notes', label: 'Notes' }),
    };

    it('filters to only available fields in edit mode', () => {
      const result = getFieldsForOperation(fields, {
        operation: 'edit',
        caller: callerAs('user'),
        availableFields: ['title', 'notes'],
      });
      const names = result.map((f) => f.name);
      expect(names).toEqual(['title', 'notes']);
    });

    it('ignores availableFields in create mode', () => {
      const result = getFieldsForOperation(fields, {
        operation: 'create',
        caller: callerAs('user'),
        availableFields: ['title'],
      });
      // Create mode doesn't filter by availableFields (no backend data)
      // The function checks `operation === 'edit' && availableFields`
      expect(result.length).toBe(3);
    });
  });

  // -------------------------------------------------------------------------
  // Entity input format
  // -------------------------------------------------------------------------

  describe('accepts Entity object with name and fields', () => {
    it('extracts fields from Entity-shaped input', () => {
      // requiredTitleEntity: one consumer field (`title`) next to the framework fields.
      const result = getFieldsForOperation(requiredTitleEntity, {
        operation: 'create',
        caller: callerAs('user'),
      });
      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('title');
    });
  });

  // -------------------------------------------------------------------------
  // Default caller
  // -------------------------------------------------------------------------

  describe('defaults', () => {
    it('defaults the caller to a guest when not provided', () => {
      const fields: Record<string, EntityField<FieldType>> = {
        adminOnly: field({
          name: 'adminOnly',
          label: 'Admin',
          visibility: 'admin',
        }),
        public: field({ name: 'public', label: 'Public' }),
      };
      const result = getFieldsForOperation(fields, { operation: 'create' });
      const names = result.map((f) => f.name);
      expect(names).toContain('public');
      expect(names).not.toContain('adminOnly');
    });
  });
  // -------------------------------------------------------------------------
  // Audience rules and vector fields
  // -------------------------------------------------------------------------

  describe('audience rules', () => {
    const notes = defineEntity({
      name: 'AudienceNote',
      collection: 'audience_notes',
      ownership: { ownerFields: ['ownerId'] },
      fields: {
        ownerId: { name: 'ownerId', label: 'ownerId', type: 'text', visibility: 'guest', editable: false },
        body: { name: 'body', label: 'body', type: 'text', visibility: 'guest' },
        proTip: { name: 'proTip', label: 'proTip', type: 'text', visibility: { tier: 'pro' } },
        privateNote: { name: 'privateNote', label: 'privateNote', type: 'text', visibility: 'owner', editable: 'owner' },
        embedding: { name: 'embedding', label: 'embedding', type: 'vector', visibility: 'guest', options: { fieldSpecific: { dimensions: 3 } } },
      },
    });
    const names = (caller: ReturnType<typeof callerAs>, row?: Record<string, unknown>) =>
      getFieldsForOperation(notes, { operation: 'edit', caller, row }).map((f) => f.name);

    it('a tier visibility shows the field to that tier and above', () => {
      expect(names(callerAs('user'))).not.toContain('proTip');
      expect(names(callerAs('user', { tier: 'pro' }))).toContain('proTip');
    });

    it('an owner visibility reads the row: shown and editable to its owner only', () => {
      expect(names(callerAs('user'))).not.toContain('privateNote');
      expect(names(callerAs('user'), { ownerId: 'someone' })).not.toContain('privateNote');
      const own = getFieldsForOperation(notes, { operation: 'edit', caller: callerAs('user'), row: { ownerId: 'u-user' } });
      expect(own.find((f) => f.name === 'privateNote')?.editable).toBe(true);
    });

    it('a vector field is never in a form', () => {
      expect(names(callerAs('super'))).not.toContain('embedding');
    });
  });
});
