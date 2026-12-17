import { describe, expect, it } from 'vitest';

import type { EntityField } from '@donotdev/core';

import '../fieldTypeRegistry';
import { getMetadataRegistry } from '../fieldTypeRegistry';
import {
  LAZY_FIELD_EDITORS,
  fieldEditorPlaceholderStyle,
  preloadFieldEditors,
} from '../lazyFieldEditors';

/** A minimal field of `type`, with the config keys a placeholder reads. */
const field = (type: string, extra: Record<string, unknown> = {}) =>
  ({
    name: 'f',
    label: 'f',
    type,
    visibility: 'guest',
    ...extra,
  }) as EntityField;

/** Built-in types registered with a form component. */
function registeredTypes(): string[] {
  return [...getMetadataRegistry()]
    .filter(([, metadata]) => metadata.components)
    .map(([type]) => type);
}

describe('lazy field editors table', () => {
  it('has an entry for every built-in type with a form component, and every editor is lazy', () => {
    expect(registeredTypes().sort()).toEqual(
      Object.keys(LAZY_FIELD_EDITORS).sort()
    );
    for (const [type, metadata] of getMetadataRegistry()) {
      expect(metadata.components?.controlled, type).toHaveProperty('preload');
      if (metadata.components?.uncontrolled) {
        expect(metadata.components.uncontrolled, type).toHaveProperty('preload');
      }
    }
  });

  it('registers each type with the very components of its entry (one preload, one render)', () => {
    for (const [type, { component, uncontrolled }] of Object.entries(
      LAZY_FIELD_EDITORS
    )) {
      const registered = getMetadataRegistry().get(type)?.components;
      expect(registered?.controlled, type).toBe(component);
      expect(registered?.uncontrolled, type).toBe(uncontrolled);
    }
  });

  it('reserves a real height for every entry', () => {
    for (const type of Object.keys(LAZY_FIELD_EDITORS)) {
      const style = fieldEditorPlaceholderStyle(field(type));
      expect(style.height, type).toMatch(/^(\d+(\.\d+)?rem|calc\(.+\))$/);
      expect(style.width).toBe('100%');
    }
  });

  it('reserves taller slots for the editors that are taller than one input row', () => {
    const height = (type: string) =>
      fieldEditorPlaceholderStyle(field(type)).height;
    expect(height('image')).not.toBe(height('text'));
    expect(height('radio')).not.toBe(height('text'));
    expect(height('textarea')).not.toBe(height('text'));
    expect(height('map')).not.toBe(height('date'));
  });

  it('reserves one line per option for a radio group', () => {
    const options = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        value: `o${i}`,
        label: `O${i}`,
      }));
    const height = (count: number) =>
      fieldEditorPlaceholderStyle(
        field('radio', { validation: { options: options(count) } })
      ).height;
    expect(height(2)).toBe('calc(1.75rem + 2 * 1.5rem)');
    expect(height(5)).toBe('calc(1.75rem + 5 * 1.5rem)');
    // options computed from other fields' values are unknown here: two lines
    expect(
      fieldEditorPlaceholderStyle(
        field('radio', { validation: { options: () => [] } })
      ).height
    ).toBe(height(2));
  });

  it('follows the rows option of a textarea', () => {
    const height = (options?: Record<string, unknown>) =>
      fieldEditorPlaceholderStyle(field('textarea', { options })).height;
    expect(height()).toBe('calc(1.75rem + 3 * 1.5rem + 1rem)');
    expect(height({ rows: 6 })).toBe('calc(1.75rem + 6 * 1.5rem + 1rem)');
    expect(height({ autoResize: true })).toBe(
      'calc(1.75rem + 1 * 1.5rem + 1rem)'
    );
  });

  it('reuses one style object per height and one input row for a type an app registered itself', () => {
    expect(fieldEditorPlaceholderStyle(field('image'))).toBe(
      fieldEditorPlaceholderStyle(field('image'))
    );
    expect(fieldEditorPlaceholderStyle(field('text')).height).toBe('2.5rem');
    expect(fieldEditorPlaceholderStyle(field('paris-district')).height).toBe(
      '2.5rem'
    );
  });

  it('preloads only the lazy editors among the given types', () => {
    expect(() =>
      preloadFieldEditors(['text', 'unknown-type', 'date', 'submit'])
    ).not.toThrow();
  });
});
