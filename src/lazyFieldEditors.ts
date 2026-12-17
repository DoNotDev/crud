'use client';
// packages/features/crud/src/lazyFieldEditors.ts

/**
 * @fileoverview The lazy field editors: one table (SSOT)
 * @description Every built-in form editor is a separate lazy chunk (`preloadableLazy`), so a
 * page that only displays values (a card list, a detail page) imports no editor and no
 * react-hook-form: the display formatters, the filter metadata and the registry stay eager and
 * light. This table is the single place that names, per field type: the lazy editor (and the
 * lazy uncontrolled adapter, when `FormFieldRenderer` renders the type with `value` /
 * `onChange`), both registered by `registerBuiltinFieldTypes`, and the height
 * `FormFieldRenderer` reserves while they load, so the form does not shift when the editor
 * takes the slot.
 *
 * Loading starts before the form needs it:
 * 1. a form's own fields: `preloadFieldEditors` (useEntityForm, on mount);
 * 2. the app's entities: `useIdleAppFieldEditors` (when the browser is idle; the field types
 *    come from the build, `routes.fieldTypes` of the generated config);
 * 3. intent: `preloadFieldEditorsOnIntent(entity)` props on the control that opens a form.
 *
 * Light on purpose: no editor is imported statically here (`lazyFieldEditors.imports.test.ts`
 * guards it).
 *
 * @version 0.1.0
 * @since 0.4.3
 * @author AMBROISE PARK Consulting
 */

import type { ComponentType, CSSProperties } from 'react';

import {
  preloadOnIntent,
  preloadableLazy,
  useIdlePreload,
} from '@donotdev/components';
import type {
  PreloadIntentProps,
  PreloadableLazyComponent,
} from '@donotdev/components';
import { getEntityFieldTypes } from '@donotdev/core';
import type { AnyEntity, EntityField } from '@donotdev/core';

import type { ControlledFieldProps } from './components/controlled';
import type { UncontrolledFieldProps } from './FieldRegistry';

/** A lazy editor (and its uncontrolled adapter) and the height reserved while its chunk loads. */
interface LazyFieldEditor {
  /** Controlled editor (react-hook-form). */
  component: PreloadableLazyComponent<ControlledFieldProps>;
  /** Uncontrolled adapter, for the types `FormFieldRenderer` also renders with `value` / `onChange`. */
  uncontrolled?: PreloadableLazyComponent<UncontrolledFieldProps>;
  /**
   * CSS height of the editor in its empty state (what the form shows on create): fixed, or
   * computed from the field's config when the editor's height scales with it.
   */
  minHeight: string | ((config: EntityField) => string);
}

// Heights below are read from each editor's markup (empty state), in rem and design tokens
// so they follow the density: label line 1.25rem, tight gap 0.5rem, text line 1.5rem.

/** One control with its label inside (Input, Combobox, DatePicker, switch row): one row (`--touch-target`). */
const INPUT_ROW = '2.5rem';
/** Label line and tight gap above a control. */
const LABEL_ABOVE = '1.75rem';
/** One line of text. */
const TEXT_LINE = '1.5rem';
/** Upload dropzone: label above, dashed box (2 x gap-lg padding) around an icon and a hint line. */
const DROPZONE = `calc(${LABEL_ABOVE} + 2 * var(--gap-lg) + var(--icon-md) + ${TEXT_LINE})`;
/** Textarea of `rows` text lines, label above. */
const textarea = (rows: number) =>
  `calc(${LABEL_ABOVE} + ${rows} * ${TEXT_LINE} + 1rem)`;
/** Label above one row (geopoint: latitude and longitude side by side; duration: preset chips). */
const LABELLED_ROW = `calc(${LABEL_ABOVE} + ${INPUT_ROW})`;
/** Label above one line of control (rating stars, range slider). */
const LABELLED_LINE = `calc(${LABEL_ABOVE} + ${TEXT_LINE})`;
/**
 * Label above a radio group: one line per option (the group is a vertical list). Options
 * given as a function depend on other fields' values, so they are not known here: two lines.
 */
const radioGroup = (config: EntityField) => {
  const options = config.validation?.options;
  const count = Array.isArray(options) ? options.length : 2;
  return `calc(${LABEL_ABOVE} + ${count} * ${TEXT_LINE})`;
};
/** Textarea editors: `options.rows` lines (default 3; one line while `autoResize` grows it). */
const textareaOf = (config: EntityField) => {
  const { rows, autoResize } = (config.options ?? {}) as {
    rows?: number;
    autoResize?: boolean;
  };
  return textarea(autoResize ? 1 : (rows ?? 3));
};
/** A field that renders nothing visible. */
const NO_HEIGHT = '0rem';

/**
 * A lazy chunk for one named export of a module (each editor is its own file: never a barrel,
 * which would pull every editor with it).
 */
function lazyChunk<P extends object, K extends string>(
  load: () => Promise<Record<K, ComponentType<P>>>,
  name: K
): PreloadableLazyComponent<P> {
  return preloadableLazy<P>(() =>
    load().then((module) => ({ default: module[name] }))
  );
}

/** Editor chunks, one lazy component each (several field types share one). */
const editors = {
  text: lazyChunk<ControlledFieldProps, 'ControlledTextField'>(
    () => import('./components/controlled/input/ControlledTextField'),
    'ControlledTextField'
  ),
  textarea: lazyChunk<ControlledFieldProps, 'ControlledTextareaField'>(
    () => import('./components/controlled/input/ControlledTextareaField'),
    'ControlledTextareaField'
  ),
  password: lazyChunk<ControlledFieldProps, 'ControlledPasswordField'>(
    () => import('./components/controlled/input/ControlledPasswordField'),
    'ControlledPasswordField'
  ),
  phone: lazyChunk<ControlledFieldProps, 'ControlledPhoneField'>(
    () => import('./components/controlled/input/ControlledPhoneField'),
    'ControlledPhoneField'
  ),
  number: lazyChunk<ControlledFieldProps, 'ControlledNumberField'>(
    () => import('./components/controlled/input/ControlledNumberField'),
    'ControlledNumberField'
  ),
  currency: lazyChunk<ControlledFieldProps, 'ControlledCurrencyField'>(
    () => import('./components/controlled/input/ControlledCurrencyField'),
    'ControlledCurrencyField'
  ),
  price: lazyChunk<ControlledFieldProps, 'ControlledPriceField'>(
    () => import('./components/controlled/input/ControlledPriceField'),
    'ControlledPriceField'
  ),
  range: lazyChunk<ControlledFieldProps, 'ControlledRangeField'>(
    () => import('./components/controlled/input/ControlledRangeField'),
    'ControlledRangeField'
  ),
  rating: lazyChunk<ControlledFieldProps, 'ControlledRatingField'>(
    () => import('./components/controlled/input/ControlledRatingField'),
    'ControlledRatingField'
  ),
  duration: lazyChunk<ControlledFieldProps, 'ControlledDurationField'>(
    () => import('./components/controlled/input/ControlledDurationField'),
    'ControlledDurationField'
  ),
  checkbox: lazyChunk<ControlledFieldProps, 'ControlledCheckboxField'>(
    () => import('./components/controlled/input/ControlledCheckboxField'),
    'ControlledCheckboxField'
  ),
  gdprConsent: lazyChunk<ControlledFieldProps, 'ControlledGdprConsentField'>(
    () => import('./components/controlled/input/ControlledGdprConsentField'),
    'ControlledGdprConsentField'
  ),
  switch: lazyChunk<ControlledFieldProps, 'ControlledSwitchField'>(
    () => import('./components/controlled/input/ControlledSwitchField'),
    'ControlledSwitchField'
  ),
  year: lazyChunk<ControlledFieldProps, 'ControlledYearField'>(
    () => import('./components/controlled/select/ControlledYearField'),
    'ControlledYearField'
  ),
  combobox: lazyChunk<ControlledFieldProps, 'ControlledComboboxField'>(
    () => import('./components/controlled/select/ControlledComboboxField'),
    'ControlledComboboxField'
  ),
  multiDropdown: lazyChunk<
    ControlledFieldProps,
    'ControlledMultiDropdownField'
  >(
    () => import('./components/controlled/select/ControlledMultiDropdownField'),
    'ControlledMultiDropdownField'
  ),
  radio: lazyChunk<ControlledFieldProps, 'ControlledRadioField'>(
    () => import('./components/controlled/select/ControlledRadioField'),
    'ControlledRadioField'
  ),
  reference: lazyChunk<ControlledFieldProps, 'ControlledReferenceField'>(
    () => import('./components/controlled/select/ControlledReferenceField'),
    'ControlledReferenceField'
  ),
  file: lazyChunk<ControlledFieldProps, 'ControlledFileField'>(
    () => import('./components/controlled/file/ControlledFileField'),
    'ControlledFileField'
  ),
  multiFile: lazyChunk<ControlledFieldProps, 'ControlledMultiFileField'>(
    () => import('./components/controlled/file/ControlledMultiFileField'),
    'ControlledMultiFileField'
  ),
  document: lazyChunk<ControlledFieldProps, 'ControlledDocumentField'>(
    () => import('./components/controlled/file/ControlledDocumentField'),
    'ControlledDocumentField'
  ),
  multiDocument: lazyChunk<
    ControlledFieldProps,
    'ControlledMultiDocumentField'
  >(
    () => import('./components/controlled/file/ControlledMultiDocumentField'),
    'ControlledMultiDocumentField'
  ),
  image: lazyChunk<ControlledFieldProps, 'ControlledImageField'>(
    () => import('./components/controlled/file/ControlledImageField'),
    'ControlledImageField'
  ),
  multiImage: lazyChunk<ControlledFieldProps, 'ControlledMultiImageField'>(
    () => import('./components/controlled/file/ControlledMultiImageField'),
    'ControlledMultiImageField'
  ),
  date: lazyChunk<ControlledFieldProps, 'ControlledDateField'>(
    () => import('./components/controlled/complex/ControlledDateField'),
    'ControlledDateField'
  ),
  timestamp: lazyChunk<ControlledFieldProps, 'ControlledTimestampField'>(
    () => import('./components/controlled/complex/ControlledTimestampField'),
    'ControlledTimestampField'
  ),
  richText: lazyChunk<ControlledFieldProps, 'ControlledRichTextField'>(
    () => import('./components/controlled/complex/ControlledRichTextField'),
    'ControlledRichTextField'
  ),
  address: lazyChunk<ControlledFieldProps, 'ControlledAddressField'>(
    () => import('./components/controlled/complex/ControlledAddressField'),
    'ControlledAddressField'
  ),
  geoPoint: lazyChunk<ControlledFieldProps, 'ControlledGeoPointField'>(
    () => import('./components/controlled/complex/ControlledGeoPointField'),
    'ControlledGeoPointField'
  ),
  map: lazyChunk<ControlledFieldProps, 'ControlledMapField'>(
    () => import('./components/controlled/complex/ControlledMapField'),
    'ControlledMapField'
  ),
  multiInput: lazyChunk<ControlledFieldProps, 'ControlledMultiInputField'>(
    () => import('./components/controlled/complex/ControlledMultiInputField'),
    'ControlledMultiInputField'
  ),
  fieldArray: lazyChunk<ControlledFieldProps, 'ControlledFieldArrayField'>(
    () => import('./components/controlled/complex/ControlledFieldArrayField'),
    'ControlledFieldArrayField'
  ),
};

/** Uncontrolled adapter chunks (all in `uncontrolledFieldAdapters`: one shared chunk). */
const adapters = {
  text: lazyChunk<UncontrolledFieldProps, 'UncontrolledText'>(
    () => import('./uncontrolledFieldAdapters'),
    'UncontrolledText'
  ),
  email: lazyChunk<UncontrolledFieldProps, 'UncontrolledEmail'>(
    () => import('./uncontrolledFieldAdapters'),
    'UncontrolledEmail'
  ),
  url: lazyChunk<UncontrolledFieldProps, 'UncontrolledUrl'>(
    () => import('./uncontrolledFieldAdapters'),
    'UncontrolledUrl'
  ),
  color: lazyChunk<UncontrolledFieldProps, 'UncontrolledColor'>(
    () => import('./uncontrolledFieldAdapters'),
    'UncontrolledColor'
  ),
  iban: lazyChunk<UncontrolledFieldProps, 'UncontrolledIban'>(
    () => import('./uncontrolledFieldAdapters'),
    'UncontrolledIban'
  ),
  textarea: lazyChunk<UncontrolledFieldProps, 'UncontrolledTextarea'>(
    () => import('./uncontrolledFieldAdapters'),
    'UncontrolledTextarea'
  ),
  richText: lazyChunk<UncontrolledFieldProps, 'UncontrolledRichText'>(
    () => import('./uncontrolledFieldAdapters'),
    'UncontrolledRichText'
  ),
  hidden: lazyChunk<UncontrolledFieldProps, 'UncontrolledHidden'>(
    () => import('./uncontrolledFieldAdapters'),
    'UncontrolledHidden'
  ),
  avatar: lazyChunk<UncontrolledFieldProps, 'UncontrolledAvatar'>(
    () => import('./uncontrolledFieldAdapters'),
    'UncontrolledAvatar'
  ),
  badge: lazyChunk<UncontrolledFieldProps, 'UncontrolledBadge'>(
    () => import('./uncontrolledFieldAdapters'),
    'UncontrolledBadge'
  ),
  submit: lazyChunk<UncontrolledFieldProps, 'UncontrolledSubmit'>(
    () => import('./uncontrolledFieldAdapters'),
    'UncontrolledSubmit'
  ),
  reset: lazyChunk<UncontrolledFieldProps, 'UncontrolledReset'>(
    () => import('./uncontrolledFieldAdapters'),
    'UncontrolledReset'
  ),
};

/**
 * Lazy editor and reserved height per built-in field type: every built-in type that has a
 * form editor is here (`registerBuiltinFieldTypes` registers these very components), so
 * displaying values never imports an editor or react-hook-form.
 */
export const LAZY_FIELD_EDITORS: Readonly<Record<string, LazyFieldEditor>> = {
  text: {
    component: editors.text,
    uncontrolled: adapters.text,
    minHeight: INPUT_ROW,
  },
  email: {
    component: editors.text,
    uncontrolled: adapters.email,
    minHeight: INPUT_ROW,
  },
  url: {
    component: editors.text,
    uncontrolled: adapters.url,
    minHeight: INPUT_ROW,
  },
  color: {
    component: editors.text,
    uncontrolled: adapters.color,
    minHeight: INPUT_ROW,
  },
  iban: {
    component: editors.text,
    uncontrolled: adapters.iban,
    minHeight: INPUT_ROW,
  },
  textarea: {
    component: editors.textarea,
    uncontrolled: adapters.textarea,
    minHeight: textareaOf,
  },
  richtext: {
    component: editors.richText,
    uncontrolled: adapters.richText,
    minHeight: textareaOf,
  },
  password: { component: editors.password, minHeight: INPUT_ROW },
  tel: { component: editors.phone, minHeight: INPUT_ROW },
  number: { component: editors.number, minHeight: INPUT_ROW },
  currency: { component: editors.currency, minHeight: INPUT_ROW },
  price: { component: editors.price, minHeight: INPUT_ROW },
  range: { component: editors.range, minHeight: LABELLED_LINE },
  year: { component: editors.year, minHeight: INPUT_ROW },
  rating: { component: editors.rating, minHeight: LABELLED_LINE },
  duration: { component: editors.duration, minHeight: LABELLED_ROW },
  boolean: { component: editors.checkbox, minHeight: INPUT_ROW },
  checkbox: { component: editors.checkbox, minHeight: INPUT_ROW },
  gdprConsent: { component: editors.gdprConsent, minHeight: INPUT_ROW },
  switch: { component: editors.switch, minHeight: INPUT_ROW },
  select: { component: editors.combobox, minHeight: INPUT_ROW },
  combobox: { component: editors.combobox, minHeight: INPUT_ROW },
  multiselect: { component: editors.multiDropdown, minHeight: INPUT_ROW },
  radio: { component: editors.radio, minHeight: radioGroup },
  reference: { component: editors.reference, minHeight: INPUT_ROW },
  file: { component: editors.file, minHeight: DROPZONE },
  files: { component: editors.multiFile, minHeight: DROPZONE },
  document: { component: editors.document, minHeight: DROPZONE },
  documents: { component: editors.multiDocument, minHeight: DROPZONE },
  image: { component: editors.image, minHeight: DROPZONE },
  images: { component: editors.multiImage, minHeight: DROPZONE },
  date: { component: editors.date, minHeight: INPUT_ROW },
  'datetime-local': { component: editors.date, minHeight: INPUT_ROW },
  time: { component: editors.date, minHeight: INPUT_ROW },
  week: { component: editors.date, minHeight: INPUT_ROW },
  month: { component: editors.date, minHeight: INPUT_ROW },
  timestamp: { component: editors.timestamp, minHeight: INPUT_ROW },
  geopoint: { component: editors.geoPoint, minHeight: LABELLED_ROW },
  address: { component: editors.address, minHeight: INPUT_ROW },
  map: { component: editors.map, minHeight: textarea(6) },
  array: { component: editors.multiInput, minHeight: INPUT_ROW },
  'field-array': { component: editors.fieldArray, minHeight: INPUT_ROW },
  hidden: {
    component: editors.text,
    uncontrolled: adapters.hidden,
    minHeight: NO_HEIGHT,
  },
  // Embeddings: written by app code, never a form input (getFieldsForOperation skips them)
  vector: {
    component: editors.text,
    uncontrolled: adapters.hidden,
    minHeight: NO_HEIGHT,
  },
  avatar: {
    component: editors.text,
    uncontrolled: adapters.avatar,
    minHeight: INPUT_ROW,
  },
  badge: {
    component: editors.text,
    uncontrolled: adapters.badge,
    minHeight: INPUT_ROW,
  },
  submit: {
    component: editors.text,
    uncontrolled: adapters.submit,
    minHeight: INPUT_ROW,
  },
  reset: {
    component: editors.text,
    uncontrolled: adapters.reset,
    minHeight: INPUT_ROW,
  },
};

/** Height of a field type without an entry: the editor of a type an app registered itself. */
const DEFAULT_MIN_HEIGHT = INPUT_ROW;

/** Placeholder styles, built once per type and height (no style object per render). */
const placeholderStyles = new Map<string, CSSProperties>();

/**
 * Style of the placeholder `FormFieldRenderer` shows while a field's editor loads: the
 * editor's real height, so the form does not shift when it arrives. A type whose editor
 * height scales with the field (radio: one line per option; textarea: `options.rows`) gets
 * it computed from the field's config.
 *
 * @param field - The field (its type, and its config for the types that scale with it)
 * @returns Same object for the same type and height
 *
 * @version 0.2.0
 * @since 0.4.3
 * @author AMBROISE PARK Consulting
 */
export function fieldEditorPlaceholderStyle(field: EntityField): CSSProperties {
  const minHeight = LAZY_FIELD_EDITORS[field.type]?.minHeight;
  const height =
    typeof minHeight === 'function'
      ? minHeight(field)
      : (minHeight ?? DEFAULT_MIN_HEIGHT);
  let style = placeholderStyles.get(height);
  if (!style) {
    style = { height, width: '100%' };
    placeholderStyles.set(height, style);
  }
  return style;
}

/**
 * Start loading the editors of these field types (each chunk once; a type an app
 * registered itself, with a static editor, is skipped).
 *
 * @param types - Field types, e.g. a form's own fields
 *
 * @version 0.1.0
 * @since 0.4.3
 * @author AMBROISE PARK Consulting
 */
export function preloadFieldEditors(types: Iterable<string>): void {
  for (const type of types) {
    const editor = LAZY_FIELD_EDITORS[type];
    void editor?.component.preload();
    void editor?.uncontrolled?.preload();
  }
}

/** Preloads of the app's field types, one function per list (stable for the idle queue). */
const appPreload = () => preloadFieldEditors(getEntityFieldTypes());

/**
 * Queue the editors of the field types the app's entities use (from the build) for when the
 * browser is idle, once per page. Mounted by the framework providers when crud is installed.
 *
 * @version 0.1.0
 * @since 0.4.3
 * @author AMBROISE PARK Consulting
 */
export function useIdleAppFieldEditors(): void {
  useIdlePreload(appPreload);
}

/** Preload functions per entity, so the intent props keep one identity per entity. */
const entityPreloads = new WeakMap<object, () => void>();

/**
 * Props for the control that opens a form on `entity` (a create / edit button, a row link):
 * pointer, focus or touch start loading the editors of the entity's field types. Spread them
 * on the control.
 *
 * @param entity - Entity the form edits
 * @returns `onPointerEnter`, `onFocus`, `onTouchStart`
 *
 * @version 0.1.0
 * @since 0.4.3
 * @author AMBROISE PARK Consulting
 */
export function preloadFieldEditorsOnIntent(
  entity: AnyEntity
): PreloadIntentProps {
  let preload = entityPreloads.get(entity);
  if (!preload) {
    preload = () =>
      preloadFieldEditors(
        Object.values(entity.fields).map((field) => field.type)
      );
    entityPreloads.set(entity, preload);
  }
  return preloadOnIntent(preload);
}
