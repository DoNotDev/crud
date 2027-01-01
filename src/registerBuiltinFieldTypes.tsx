'use client';

/**
 * @fileoverview Unified Built-in Field Type Registration
 * @description Single registration point for all built-in field types.
 * Coordinates schema, components, filter metadata, and display formatting.
 *
 * Display customization uses `displayKey` on field options — an i18n key (or array for fallback)
 * resolved via `t(displayKey, { value })`. Handled in `formatValue()` before type-specific formatters.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { Check } from 'lucide-react';
import type { ReactElement } from 'react';

import {
  Badge,
  Text,
  Stack,
  ImageGallery,
  Rating,
  CopyToClipboard,
  ResponsiveImg,
  VisuallyHidden,
} from '@donotdev/components';
import {
  FIELD_TEXT_FORMATTERS,
  effectivePrice,
  fieldOptionVariant,
  formatCurrency,
  isEmptyFieldValue,
  priceDiscountPercent,
  priceVatIncluded,
  sanitizeHref,
  stripHtmlTags,
} from '@donotdev/core';
import type {
  EntityField,
  FieldType,
  Picture,
  PublicFileAsset,
} from '@donotdev/core';

import {
  ImagePlaceholder,
  LIST_THUMBNAIL_SIZE,
} from './components/DisplayThumbnail';
import { PrivateFileLink } from './components/fields/display/PrivateFileLink';
import type {
  ComponentRegistration,
  FieldTypeMetadata,
  DisplayFormatter,
  DisplayFormatterOptions,
  FilterType,
} from './fieldTypeRegistry.types';
import { translateLabel } from './forms/utils/translateFieldLabel';
import { LAZY_FIELD_EDITORS } from './lazyFieldEditors';
import { formatFileSize, isPrivateFileAsset } from './utils/fileStorage';
import { renderRichText } from './utils/renderRichText';

const MUTED_STYLE = { color: 'var(--muted-foreground)' } as const;
const LINK_STYLE = { color: 'var(--primary)' } as const;
const GROW_STYLE = { flex: 1 } as const;
const CONTACT_LINK_STYLE = { ...LINK_STYLE, ...GROW_STYLE } as const;
const SMALL_TEXT_STYLE = { fontSize: 'var(--font-size-sm)' } as const;
const SWATCH_STYLE = {
  width: '20px',
  height: '20px',
  borderRadius: 'var(--radius-interactive)',
  border: '1px solid var(--border)',
} as const;
const RICH_TEXT_STYLE = {
  padding: 'var(--gap-sm)',
  fontSize: 'var(--font-size-sm)',
  lineHeight: '1.6',
} as const;

/**
 * Helper to render empty value
 */
function renderEmpty(compact: boolean): ReactElement {
  return compact ? (
    <span style={MUTED_STYLE}>—</span>
  ) : (
    <Text variant="muted">—</Text>
  );
}

/**
 * Text formatter of @donotdev/core for a built-in type (the card and SEO text).
 */
function text(type: string): DisplayFormatter {
  const format = FIELD_TEXT_FORMATTERS[type];
  if (!format)
    throw new Error(`No core text formatter for field type "${type}"`);
  return (value, config, t, options) =>
    format(value, config, t, { locale: options?.locale });
}

/**
 * {@link text}, returning `emptyText` for an empty value.
 */
function textOr(emptyText: string, type: string): DisplayFormatter {
  const format = text(type);
  return (value, config, t, options) =>
    isEmptyFieldValue(value) ? emptyText : format(value, config, t, options);
}

/**
 * {@link text}, rendering the empty dash for an empty value or an empty text.
 */
function textOrEmpty(type: string): DisplayFormatter {
  const format = text(type);
  return (value, config, t, options) => {
    const formatted = isEmptyFieldValue(value)
      ? ''
      : format(value, config, t, options);
    return formatted || renderEmpty(options?.compact ?? false);
  };
}

const CHECK_STYLE = {
  width: 'var(--icon-sm)',
  height: 'var(--icon-sm)',
  color: 'var(--success)',
} as const;
const THUMB_STYLE = {
  display: 'block',
  width: LIST_THUMBNAIL_SIZE,
  height: LIST_THUMBNAIL_SIZE,
  objectFit: 'cover',
  borderRadius: 'var(--radius-surface)',
} as const;
const FULL_IMAGE_STYLE = {
  display: 'block',
  maxWidth: '100%',
  maxHeight: '320px',
  objectFit: 'contain',
  borderRadius: 'var(--radius-surface)',
} as const;

/**
 * Boolean display: in compact mode (list cells) a check icon for true and nothing
 * visible for false (screen readers read "No"); elsewhere, and as text, the translated
 * Yes / No (`crud:boolean.*`). A switch with its own checked / unchecked labels shows
 * them as text everywhere.
 */
function booleanDisplay(
  type: 'boolean' | 'checkbox' | 'switch'
): DisplayFormatter {
  const format = FIELD_TEXT_FORMATTERS[type]!;
  return (value, config, t, options) => {
    const label = format(value, config, t, { locale: options?.locale });
    const fieldSpecific = config.options?.fieldSpecific as
      { checkedLabel?: string; uncheckedLabel?: string } | undefined;
    const ownLabels =
      type === 'switch' &&
      Boolean(fieldSpecific?.checkedLabel || fieldSpecific?.uncheckedLabel);
    if (!options?.compact || options.asString || ownLabels) return label;
    return value ? (
      <Check role="img" aria-label={label} style={CHECK_STYLE} />
    ) : (
      <VisuallyHidden>{label}</VisuallyHidden>
    );
  };
}

/**
 * Option display: the option label (text), as a Badge when the value has a colour
 * (its option's `variant`, else a built-in status colour: `fieldOptionVariant`).
 */
function optionDisplay(type: 'select'): DisplayFormatter {
  const format = text(type);
  return (value, config, t, options) => {
    const label = format(value, config, t, options);
    if (options?.asString) return label;
    const variant = fieldOptionVariant(value, config);
    return variant ? (
      <Badge as="span" variant={variant}>
        {label}
      </Badge>
    ) : (
      label
    );
  };
}

/** The text of a scalar value; '' when it is empty. */
function textOf(value: unknown): string {
  return isEmptyFieldValue(value) ? '' : String(value);
}

/** Contact display: a link that opens the mail or phone app, and a copy button. */
function contactDisplay(
  scheme: 'mailto:' | 'tel:',
  copyLabelKey: string
): DisplayFormatter {
  return (value, config, t) => {
    const contact = textOf(value);
    return (
      <Stack direction="row" gap="tight" align="center">
        <a
          href={`${scheme}${contact}`}
          style={CONTACT_LINK_STYLE}
          onClick={(e) => e.stopPropagation()}
        >
          {contact}
        </a>
        <CopyToClipboard
          text={contact}
          tooltipText={t('crud:copyToClipboard')}
          ariaLabel={t(copyLabelKey)}
          onClick={(e) => e.stopPropagation()}
        />
      </Stack>
    );
  };
}

/** What the file display reads from a file value: a URL string or a file asset. */
function fileOf(
  value: unknown
): Partial<Pick<PublicFileAsset, 'url' | 'filename' | 'size'>> {
  if (typeof value === 'string') return { url: value };
  return typeof value === 'object' && value !== null ? value : {};
}

const FILE_SIZE_STYLE = {
  color: 'var(--muted-foreground)',
  marginInlineStart: 'var(--gap-sm)',
} as const;
const FILE_LINK_STYLES = {
  inline: { color: 'var(--primary)', textDecoration: 'none' },
  list: {
    color: 'var(--primary)',
    textDecoration: 'none',
    display: 'flex',
    alignItems: 'center',
    fontSize: 'var(--font-size-sm)',
  },
} as const;

/** Link to a stored file, with its name and size; a private file opens through a signed URL. */
function FileLink({
  file,
  config,
  fallbackName,
  layout,
}: {
  file: unknown;
  config: EntityField;
  /** Text when the file has no name */
  fallbackName: string;
  /** `list`: one line of a multi-file value; `inline`: single file value */
  layout: 'inline' | 'list';
}): ReactElement {
  const { url, filename, size } = fileOf(file);
  const content = (
    <>
      {filename || fallbackName}
      {size ? (
        <Text as="span" level="caption" style={FILE_SIZE_STYLE}>
          ({formatFileSize(size)})
        </Text>
      ) : null}
    </>
  );
  return isPrivateFileAsset(file) ? (
    <PrivateFileLink asset={file} bucket={fieldBucket(config)} layout={layout}>
      {content}
    </PrivateFileLink>
  ) : (
    <a
      href={sanitizeHref(url ?? '')}
      target="_blank"
      rel="noopener noreferrer"
      style={FILE_LINK_STYLES[layout]}
    >
      {content}
    </a>
  );
}

/** File display: a link to the file. */
const fileDisplay: DisplayFormatter = (value, config, t, options) =>
  value ? (
    <FileLink
      file={value}
      config={config}
      fallbackName={t('crud:fields.file')}
      layout="inline"
    />
  ) : (
    renderEmpty(options?.compact ?? false)
  );

/** Multi-file display: one link per line. */
const filesDisplay: DisplayFormatter = (value, config, t, options) =>
  Array.isArray(value) && value.length > 0 ? (
    <Stack gap="tight">
      {value.map((file, i) => (
        <FileLink
          key={i}
          file={file}
          config={config}
          fallbackName={`${t('crud:fields.file')} ${i + 1}`}
          layout="list"
        />
      ))}
    </Stack>
  ) : (
    renderEmpty(options?.compact ?? false)
  );

/** The image pair of an image value: a URL string or a `Picture` ({ fullUrl, thumbUrl }). */
function pictureOf(value: unknown): Picture | null {
  if (typeof value === 'string') {
    const url = sanitizeHref(value);
    return url ? { fullUrl: url, thumbUrl: url } : null;
  }
  if (value === null || typeof value !== 'object') return null;
  const { fullUrl, thumbUrl } = value as Partial<Picture>;
  const full = typeof fullUrl === 'string' ? sanitizeHref(fullUrl) : '';
  const thumb = typeof thumbUrl === 'string' ? sanitizeHref(thumbUrl) : '';
  if (!full && !thumb) return null;
  return { fullUrl: full || thumb, thumbUrl: thumb || full };
}

/** Bucket an upload field names (`options.fieldSpecific.bucket`): private files are signed in it. */
function fieldBucket(config: EntityField): string | undefined {
  const fieldSpecific = config.options?.fieldSpecific as
    { bucket?: string } | undefined;
  return fieldSpecific?.bucket;
}

/**
 * Display formatters for each field type
 */
const displayFormatters: Record<string, DisplayFormatter> = {
  timestamp: textOrEmpty('timestamp'),
  date: textOrEmpty('date'),
  'datetime-local': textOrEmpty('datetime-local'),
  time: textOrEmpty('time'),
  week: textOrEmpty('week'),
  month: textOrEmpty('month'),

  boolean: booleanDisplay('boolean'),
  checkbox: booleanDisplay('checkbox'),
  switch: booleanDisplay('switch'),

  year: text('year'),
  number: textOr('—', 'number'),
  currency: textOr('', 'currency'),
  price: (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- why: field value type is erased at registry dispatch (FieldType)
    value: any,
    config: EntityField,
    t: (key: string, options?: Record<string, unknown>) => string,
    options?: DisplayFormatterOptions
  ): string | ReactElement => {
    const compact = options?.compact ?? false;
    const asString = options?.asString ?? false;
    const locale = options?.locale;
    const normalized =
      value != null && typeof value === 'number'
        ? {
            amount: value,
            currency: 'EUR' as const,
            discountPercent: 0,
          }
        : value;
    if (
      normalized === null ||
      normalized === undefined ||
      typeof normalized !== 'object'
    ) {
      return renderEmpty(compact);
    }
    const effective = effectivePrice(normalized);
    if (effective === null) return renderEmpty(compact);
    if (asString) return text('price')(normalized, config, t, options);
    const currencyCode = normalized.currency || 'EUR';
    const discountPercent = priceDiscountPercent(normalized);
    const amountText = formatCurrency(effective, currencyCode, {}, locale);
    if (compact) {
      if (discountPercent <= 0) return amountText;
      return (
        <Stack direction="row" gap="tight" align="center" nowrap>
          <Text as="span">{amountText}</Text>
          <Badge as="span" variant="muted">
            {t('crud:price.discountPercent', {
              percent: Math.round(discountPercent),
            })}
          </Badge>
        </Stack>
      );
    }
    if (discountPercent <= 0)
      return text('price')(normalized, config, t, options);
    return (
      <Stack direction="row" gap="tight" align="baseline" wrap="wrap">
        <Text as="s" level="small" variant="muted">
          {formatCurrency(Number(normalized.amount), currencyCode, {}, locale)}
        </Text>
        <Text as="span">{amountText}</Text>
        {priceVatIncluded(normalized, config) && (
          <Text as="span" level="small" variant="muted">
            {t('crud:price.vatIncluded')}
          </Text>
        )}
      </Stack>
    );
  },
  range: text('range'),
  rating: (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- why: field value type is erased at registry dispatch (FieldType)
    value: any,
    config: EntityField,
    t: (key: string, options?: Record<string, unknown>) => string,
    options?: { compact?: boolean }
  ): string | ReactElement => {
    const compact = options?.compact ?? false;
    if (value === null || value === undefined) {
      return renderEmpty(compact);
    }
    const numValue = typeof value === 'number' ? value : parseFloat(value);
    if (isNaN(numValue)) {
      return renderEmpty(compact);
    }
    const max = config.validation?.max ?? 5;
    return (
      <Rating
        value={numValue}
        max={max}
        readonly
        aria-label={t('crud:rating.value', { value: numValue, max })}
      />
    );
  },
  duration: textOrEmpty('duration'),
  gdprConsent: textOrEmpty('gdprConsent'),

  select: optionDisplay('select'),
  radio: text('radio'),
  combobox: text('combobox'),
  multiselect: text('multiselect'),

  image: (value, config, t, options) => {
    const compact = options?.compact ?? false;
    const picture = pictureOf(value);
    if (!picture) return compact ? <ImagePlaceholder /> : renderEmpty(false);
    const alt = config.label ? translateLabel(config.label, t) : '';
    return compact ? (
      <ResponsiveImg
        image={{ fullUrl: picture.thumbUrl }}
        alt={alt}
        loading="lazy"
        style={THUMB_STYLE}
      />
    ) : (
      <ResponsiveImg
        image={picture}
        alt={alt}
        loading="lazy"
        style={FULL_IMAGE_STYLE}
      />
    );
  },
  images: (value, config, t, options) => {
    const compact = options?.compact ?? false;
    if (!Array.isArray(value) || value.length === 0) {
      return compact ? <ImagePlaceholder /> : renderEmpty(false);
    }
    if (compact) {
      const first = pictureOf(value[0]);
      return (
        <Stack direction="row" gap="tight" align="center" nowrap>
          {first ? (
            <ResponsiveImg
              image={{ fullUrl: first.thumbUrl }}
              alt=""
              loading="lazy"
              style={THUMB_STYLE}
            />
          ) : (
            <ImagePlaceholder />
          )}
          {value.length > 1 && (
            <Text as="span" level="caption" variant="muted">
              +{value.length - 1}
            </Text>
          )}
        </Stack>
      );
    }
    return <ImageGallery images={value} altPrefix={config.label || 'Image'} />;
  },

  files: filesDisplay,
  documents: filesDisplay,
  file: fileDisplay,
  document: fileDisplay,

  reference: (value, config, t, options) => {
    const compact = options?.compact ?? false;
    if (!value) {
      return renderEmpty(compact);
    }
    const refCollection = config.validation?.reference;
    if (options?.referenceData && typeof refCollection === 'string') {
      const resolved = options.referenceData[refCollection]?.[String(value)];
      if (resolved) return resolved;
    }
    return text('reference')(value, config, t, options);
  },
  geopoint: textOrEmpty('geopoint'),
  address: text('address'),
  map: (value, config, t, options) => {
    const compact = options?.compact ?? false;
    if (value && typeof value === 'object') {
      const entries = Object.entries(value);
      if (entries.length === 0) {
        return renderEmpty(compact);
      }
      return (
        <Stack direction="column" gap="tight">
          {entries.slice(0, 5).map(([k, v]) => (
            <Text key={k} style={SMALL_TEXT_STYLE}>
              <strong>{k}:</strong>{' '}
              {typeof v === 'object' && v !== null
                ? JSON.stringify(v)
                : String(v)}
            </Text>
          ))}
          {entries.length > 5 && (
            <Text variant="muted">+{entries.length - 5}</Text>
          )}
        </Stack>
      );
    }
    return renderEmpty(compact);
  },
  array: textOrEmpty('array'),
  'field-array': textOrEmpty('field-array'),
  password: text('password'),
  email: contactDisplay('mailto:', 'crud:actions.copyEmail'),
  tel: contactDisplay('tel:', 'crud:actions.copyPhone'),
  iban: (value, config, t, options) =>
    value ? (
      <Stack direction="row" gap="tight" align="center">
        <Text style={GROW_STYLE}>{textOf(value)}</Text>
        <CopyToClipboard
          text={textOf(value)}
          tooltipText={t('crud:copyToClipboard')}
          ariaLabel={t('crud:actions.copyIban')}
        />
      </Stack>
    ) : (
      renderEmpty(options?.compact ?? false)
    ),
  url: (value) => {
    const url = textOf(value);
    const safeHref = sanitizeHref(url);
    if (!safeHref) return <Text>{url}</Text>;
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        style={LINK_STYLE}
      >
        {url}
      </a>
    );
  },
  color: (value) => {
    const color = textOf(value);
    return (
      <Stack direction="row" gap="tight" align="center">
        <div style={{ ...SWATCH_STYLE, backgroundColor: color }} />
        <Text>{color}</Text>
      </Stack>
    );
  },
  textarea: text('textarea'),
  text: text('text'),
  vector: () => '',
  hidden: text('text'),
  avatar: text('text'),
  badge: text('text'),
  richtext: (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- why: field value type is erased at registry dispatch (FieldType)
    value: any,
    config: EntityField,
    t: (key: string, options?: Record<string, unknown>) => string,
    options?: { compact?: boolean }
  ): string | ReactElement => {
    const compact = options?.compact ?? false;
    if (value && typeof value === 'string') {
      if (compact) {
        return stripHtmlTags(value) || renderEmpty(true);
      }
      return <div style={RICH_TEXT_STYLE}>{renderRichText(value)}</div>;
    }
    return renderEmpty(compact);
  },
};

/** Filter of each built-in type in `EntityFilters`; `none`: not filterable. */
const BUILTIN_FILTERS: Record<FieldType, FilterType> = {
  text: 'text',
  email: 'text',
  url: 'text',
  color: 'text',
  textarea: 'text',
  richtext: 'text',
  password: 'none',
  tel: 'text',
  iban: 'text',
  number: 'range',
  currency: 'range',
  price: 'range',
  range: 'range',
  year: 'range',
  rating: 'rating',
  duration: 'range',
  boolean: 'select',
  checkbox: 'select',
  gdprConsent: 'select',
  switch: 'select',
  date: 'range',
  'datetime-local': 'range',
  time: 'range',
  week: 'range',
  month: 'range',
  timestamp: 'range',
  file: 'none',
  files: 'none',
  document: 'none',
  documents: 'none',
  image: 'none',
  images: 'none',
  geopoint: 'none',
  address: 'address',
  map: 'none',
  array: 'none',
  'field-array': 'none',
  select: 'select',
  combobox: 'select',
  multiselect: 'multiselect',
  radio: 'select',
  reference: 'reference',
  hidden: 'none',
  avatar: 'none',
  badge: 'none',
  vector: 'none',
  submit: 'none',
  reset: 'none',
};

/**
 * Register all built-in field types with unified registry.
 * This is the single source of truth for framework built-ins.
 * Display formatters and filter metadata are registered here, eagerly; the form
 * components (controlled editors, uncontrolled adapters) are the lazy ones of
 * `LAZY_FIELD_EDITORS`, so importing this file never imports an editor or react-hook-form.
 * The built-in uncontrolled adapters (`uncontrolledFieldAdapters`) translate label keys with
 * the supplied `t` before rendering visual components; custom adapter props remain unchanged.
 *
 * Called once by `fieldTypeRegistry.ts`, which owns both registries and passes them in
 * (this file never imports the registry: no cycle).
 */
export function registerAllBuiltinFieldTypes(
  metadataRegistry: Map<string, FieldTypeMetadata>,
  fieldRegistry: {
    registerComponent: (
      type: string,
      controlled: ComponentRegistration['controlled'],
      uncontrolled?: ComponentRegistration['uncontrolled']
    ) => void;
  }
): void {
  for (const [type, filterType] of Object.entries(BUILTIN_FILTERS) as [
    FieldType,
    FilterType,
  ][]) {
    const editor = LAZY_FIELD_EDITORS[type];
    if (!editor) {
      throw new Error(
        `No lazy field editor for field type "${type}" (add it to LAZY_FIELD_EDITORS)`
      );
    }
    const components: ComponentRegistration = {
      controlled: editor.component,
      uncontrolled: editor.uncontrolled,
    };
    fieldRegistry.registerComponent(
      type,
      components.controlled,
      components.uncontrolled
    );
    metadataRegistry.set(type, {
      type,
      filterable: filterType !== 'none',
      filterType,
      displayFormatter: displayFormatters[type],
      components,
    });
  }
}
