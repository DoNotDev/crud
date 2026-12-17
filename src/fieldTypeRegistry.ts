'use client';
// packages/features/crud/src/fieldTypeRegistry.ts

/**
 * @fileoverview Unified Field Type Registry: storage, readers and the built-in registration.
 *
 * One module owns the registry and fills it: the first read registers the built-in types
 * (`registerAllBuiltinFieldTypes`), so no reader can see the registry without them, whatever
 * module a bundle loads first. The registration imports no editor (`lazyFieldEditors`) and
 * nothing that reads the registry back, so every reader (list processing included) imports
 * this module directly.
 *
 * @version 0.2.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { getGlobalSingleton } from '@donotdev/core';

import { getFieldRegistry } from './FieldRegistry';
import type {
  DisplayFormatter,
  FieldTypeMetadata,
  FilterType,
} from './fieldTypeRegistry.types';
import { registerAllBuiltinFieldTypes } from './registerBuiltinFieldTypes';

export type {
  FilterType,
  DisplayFormatterOptions,
  DisplayFormatter,
  ComponentRegistration,
  FieldTypeMetadata,
} from './fieldTypeRegistry.types';

// --- Storage (globalThis-backed to survive chunk splits) ---

interface MetadataRegistryState {
  registry: Map<string, FieldTypeMetadata>;
  builtinsRegistered: boolean;
}

function getState(): MetadataRegistryState {
  return getGlobalSingleton<MetadataRegistryState>(
    'field-type-metadata',
    () => ({ registry: new Map(), builtinsRegistered: false })
  );
}

/** The registry; the first read registers the built-in types. */
export function getMetadataRegistry(): Map<string, FieldTypeMetadata> {
  const state = getState();
  if (!state.builtinsRegistered) {
    state.builtinsRegistered = true;
    registerAllBuiltinFieldTypes(state.registry, getFieldRegistry());
  }
  return state.registry;
}

// --- Readers (public API) ---

export function getFieldTypeMetadata(
  type: string
): FieldTypeMetadata | undefined {
  return getMetadataRegistry().get(type);
}

export function getFilterType(type: string): FilterType | undefined {
  const custom = getFieldRegistry().getFilterType(type);
  if (custom) return custom as FilterType;
  return getMetadataRegistry().get(type)?.filterType;
}

export function getDisplayFormatter(
  type: string
): DisplayFormatter | undefined {
  const custom = getFieldRegistry().getDisplayFormatter(type);
  if (custom) return custom as DisplayFormatter;
  return getMetadataRegistry().get(type)?.displayFormatter;
}

export function isFilterable(type: string): boolean {
  if (getFieldRegistry().isFilterable(type)) return true;
  return getMetadataRegistry().get(type)?.filterable ?? false;
}

/** Empties the registry; the next read registers the built-in types again. */
export function clearFieldTypeRegistry(): void {
  const state = getState();
  state.registry.clear();
  state.builtinsRegistered = false;
}

// --- Registration ---

/**
 * Register a built-in field type with all metadata.
 * For internal/plugin use — consumers should use registerFieldType() instead.
 */
export function registerBuiltinFieldType(metadata: FieldTypeMetadata): void {
  const { type, components } = metadata;

  if (components) {
    getFieldRegistry().registerComponent(
      type,
      components.controlled,
      components.uncontrolled
    );
  }

  getMetadataRegistry().set(type, metadata);
}
