// packages/features/crud/src/__tests__/fieldTypeRegistry.test.ts

/**
 * @fileoverview The registry always carries the built-in field types
 * @description Any reader, first or not, sees the built-ins: the registry module registers them
 * itself on its first read (regression: a page whose first reader reached the registry storage
 * alone rendered `tel` as "has no registered component").
 */

import { describe, expect, it } from 'vitest';

import { getFieldRegistry } from '../FieldRegistry';
import {
  clearFieldTypeRegistry,
  getFieldTypeMetadata,
  getFilterType,
} from '../fieldTypeRegistry';

describe('field type registry: built-in types', () => {
  it('the first read, a filter lookup, registers every built-in with its editor', () => {
    expect(getFilterType('tel')).toBe('text');
    expect(getFieldTypeMetadata('tel')).toBeDefined();
    expect(getFieldRegistry().getControlledComponent('tel')).toBeDefined();
  });

  it('a cleared registry registers the built-ins again on its next read', () => {
    clearFieldTypeRegistry();
    expect(getFieldTypeMetadata('tel')).toBeDefined();
  });
});
