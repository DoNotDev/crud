/**
 * @fileoverview 1:1 extensions (pure)
 * @description A record split across two tables (e.g. products public +
 * product_offers private, unique productId) is read, edited and saved as one.
 * Extension fields are addressed with their key prefix (`offer.priceExclVat`) in
 * forms, cells, validation and drafts. A viewer without read access to an
 * extension entity gets none of its fields, data or errors.
 *
 * @version 0.1.0
 * @since 0.2.5
 * @author AMBROISE PARK Consulting
 */

import {
  checkEntityExtensions,
  describeEntity,
  isExtensionOwnedField,
} from '@donotdev/core';
import type { AnyEntity, Caller, CheckedExtension, EntityExtensions } from '@donotdev/core';

import { getFieldsForOperation } from './utils/getFieldsForOperation';
import { callerMay } from '../utils/callerMay';
import type { RenderableField } from './utils/getFieldsForOperation';

/**
 * Largest `in` list sent in one extension query: Firestore's `in` limit, the
 * strictest of the supported adapters. Longer id lists are read in chunks.
 */
export const EXTENSION_IN_CHUNK = 30;

/** An extension resolved for a caller. */
export interface ResolvedExtension extends CheckedExtension {
  /** The caller may read it (`access.read`); otherwise it does not exist for them */
  readable: boolean;
  /** The caller may insert / update it (`access.create` / `access.update`; owner and tenant rules: the server decides per row) */
  create: boolean;
  update: boolean;
}

/**
 * Validate and resolve `extend` for a caller: the contract's rules are
 * `checkEntityExtensions` (`@donotdev/core`), shared with the AI entity verbs.
 * Throws on a key with `.`, a key equal to a field of the extended entity, a
 * `field` that is not a reference to the extended entity's collection, or a
 * `where` key that is not another field of the extension entity, and on
 * `required`: a list or a form keeps every record (only the AI entity verbs apply it).
 *
 * @param entity - The extended entity
 * @param extend - The extensions (`undefined`: none)
 * @param caller - Who views the form
 */
export function resolveExtensions(
  entity: AnyEntity,
  extend: EntityExtensions | undefined,
  caller: Caller
): ResolvedExtension[] {
  return checkEntityExtensions(entity, extend).map((ext) => {
    if (ext.required)
      throw new Error(`extend.${ext.key}: "required" is for the AI entity verbs; a list or a form keeps every record.`);
    const readable = callerMay(ext.entity, 'read', caller);
    return {
      ...ext,
      readable,
      create: readable && callerMay(ext.entity, 'create', caller),
      update: readable && callerMay(ext.entity, 'update', caller),
    };
  });
}

/** Stable signature of `extend` (memo key: callers pass object literals). */
export function extensionsSignature(
  extend: EntityExtensions | undefined
): string {
  if (!extend) return '';
  return Object.entries(extend)
    .map(([key, spec]) => `${key}:${spec.entity.collection}:${spec.field}:${JSON.stringify(spec.where ?? {})}`)
    .join('|');
}

/** `key.field` */
export const extensionFieldName = (key: string, field: string): string =>
  `${key}.${field}`;

/**
 * `[key, field]` of a prefixed extension field name, or `null` for a field of
 * the extended entity itself.
 */
export function splitExtensionField(
  name: string
): [key: string, field: string] | null {
  const dot = name.indexOf('.');
  return dot === -1 ? null : [name.slice(0, dot), name.slice(dot + 1)];
}

/**
 * The extension entity without its link field: the extended record sets it, the
 * viewer never edits it (validation of extension values ignores it). Its mirrors of the link
 * field go with it: a mirror needs its reference field, and nobody writes a mirror.
 */
export function withoutLinkField(ext: ResolvedExtension): AnyEntity {
  let byField = withoutLinkCache.get(ext.entity);
  if (!byField) {
    byField = new Map();
    withoutLinkCache.set(ext.entity, byField);
  }
  let entity = byField.get(ext.field);
  if (!entity) {
    const fields = Object.fromEntries(
      Object.entries(ext.entity.fields).filter(
        ([name, field]) => name !== ext.field && field.mirror?.of !== ext.field
      )
    );
    entity = { ...ext.entity, fields };
    byField.set(ext.field, entity);
  }
  return entity;
}

/** One stable entity per (extension entity, link field): its schemas are cached by identity. */
const withoutLinkCache = new WeakMap<AnyEntity, Map<string, AnyEntity>>();

/**
 * Renderable fields of an extension for a caller, prefixed `key.` (form fields,
 * list columns): visible to the caller, without its id, link field, status and
 * backend-generated fields. Labels are bound to the extension's namespace;
 * `scope` is the key (conditions read the extension's values). Editable and
 * written (derived fields) only when the caller may write the extension
 * (`create` / `update` access).
 *
 * @param ext - The resolved extension
 * @param caller - Who views the form
 * @param operation - `'create'` when the extension row does not exist yet
 * @param row - The extension row (edit): owner and tenant rules of its fields read it
 */
export function extensionFields(
  ext: ResolvedExtension,
  caller: Caller,
  operation: 'create' | 'edit',
  row?: Readonly<Record<string, unknown>>
): RenderableField[] {
  if (!ext.readable) return [];
  const mayWrite = operation === 'create' ? ext.create : ext.update;
  return getFieldsForOperation(ext.entity, { operation, caller, row })
    .filter((field) => !isExtensionOwnedField(ext, field.name))
    .map((field) => ({
      name: extensionFieldName(ext.key, field.name),
      config: {
        ...field.config,
        name: extensionFieldName(ext.key, field.name),
        label: (field.config.label || field.name).includes(':')
          ? field.config.label || field.name
          : `${ext.entity.namespace}:${field.config.label || field.name}`,
      },
      editable: field.editable && mayWrite,
      written: field.written && mayWrite,
      scope: ext.key,
    }));
}

/**
 * Extension field names (prefixed) the caller may write for an operation: inputs
 * editable for the caller and derived (`editable: 'computed'`) fields, with their
 * i18n companions (`<name>I18n`).
 *
 * @param ext - The resolved extension
 * @param caller - Who writes
 * @param operation - `'create'` (insert of the extension) or `'edit'` (update)
 * @param row - The extension row (edit)
 */
export function extensionWritable(
  ext: ResolvedExtension,
  caller: Caller,
  operation: 'create' | 'edit',
  row?: Readonly<Record<string, unknown>>
): Set<string> {
  const { fields } = describeEntity(ext.entity);
  return new Set(
    extensionFields(ext, caller, operation, row)
      .filter((field) => field.written)
      .flatMap((field) => {
        const companion = fields[splitExtensionField(field.name)?.[1] ?? field.name]?.companion;
        return companion ? [field.name, extensionFieldName(ext.key, companion)] : [field.name];
      })
  );
}

/**
 * {@link extensionWritable} without the prefix: the names as the extension's own row holds
 * them (a form keeps its values under its key).
 *
 * @param ext - The resolved extension
 * @param caller - Who writes
 * @param operation - `'create'` (insert of the extension) or `'edit'` (update)
 * @param row - The extension row (edit)
 */
export function extensionRowWritable(
  ext: ResolvedExtension,
  caller: Caller,
  operation: 'create' | 'edit',
  row?: Readonly<Record<string, unknown>>
): Set<string> {
  const names = extensionWritable(ext, caller, operation, row);
  return new Set([...names].map((name) => splitExtensionField(name)?.[1] ?? name));
}

/**
 * Split a flat patch into the extended record's own values and each
 * extension's values (unprefixed). Throws on a prefixed field of an unknown key.
 *
 * @param patch - Flat values (`price`, `offer.priceExclVat`)
 * @param extensions - The resolved extensions
 */
export function splitPatch(
  patch: Record<string, unknown>,
  extensions: readonly ResolvedExtension[]
): { own: Record<string, unknown>; byKey: Record<string, Record<string, unknown>> } {
  const own: Record<string, unknown> = {};
  const byKey: Record<string, Record<string, unknown>> = {};
  for (const [name, value] of Object.entries(patch)) {
    const split = splitExtensionField(name);
    if (!split) {
      own[name] = value;
      continue;
    }
    const [key, field] = split;
    if (!extensions.some((ext) => ext.key === key)) {
      throw new Error(`extend: no extension "${key}" for field "${name}".`);
    }
    byKey[key] = { ...byKey[key], [field]: value };
  }
  return { own, byKey };
}

/**
 * Set a value at a dotted path (`offer.image`) in a copy of `values`.
 *
 * @param values - The values
 * @param path - Field name, dotted for an extension field
 * @param value - The value
 */
export function setAtPath(
  values: Record<string, unknown>,
  path: string,
  value: unknown
): Record<string, unknown> {
  const split = splitExtensionField(path);
  if (!split) return { ...values, [path]: value };
  const [key, rest] = split;
  const current = values[key];
  const nested =
    typeof current === 'object' && current !== null && !Array.isArray(current)
      ? (current as Record<string, unknown>)
      : {};
  return { ...values, [key]: setAtPath(nested, rest, value) };
}
