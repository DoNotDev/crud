'use client';

/**
 * @fileoverview DisplayFieldRenderer component
 * @description Renders field values as read-only display (not editable inputs)
 * Used when editable=false or user doesn't have edit permissions
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import type { CSSProperties, ReactElement } from 'react';

import { Text, Stack } from '@donotdev/components';
import {
  FIELD_TEXT_FORMATTERS,
  formatFieldText,
  getI18nInstance,
  handleError,
  isEmptyFieldValue,
  useTranslation,
} from '@donotdev/core';
import type {
  EntityField,
  FieldTextFormatter,
  FieldType,
} from '@donotdev/core';

import { getDisplayFormatter } from '../fieldTypeRegistry';
import { ImagePlaceholder } from './DisplayThumbnail';
import type { DisplayFormatterOptions } from '../fieldTypeRegistry';
import { translateFieldLabel } from '../forms/utils';

/** Props for {@link DisplayFieldRenderer}, renders a field value as read-only text. */
export interface DisplayFieldRendererProps<T extends FieldType = FieldType> {
  /** Field identifier */
  name: string;
  /** Field configuration */
  config: EntityField<T>;
  /** Current field value */
  value: unknown;
  /** Translation function */
  t: (key: string, options?: Record<string, unknown>) => string;
}

const MUTED_STYLE: CSSProperties = { color: 'var(--muted-foreground)' };

const ROW_STYLE: CSSProperties = {
  marginBottom: 'var(--gap-sm)',
  padding: 'var(--gap-sm)',
  minHeight: '38px',
  alignItems: 'center',
};

const LABEL_STYLE: CSSProperties = {
  fontSize: 'var(--font-size-sm)',
  fontWeight: 500,
  minWidth: 'fit-content',
  flexShrink: 0,
};

const VALUE_STYLE: CSSProperties = {
  flex: 1,
  display: 'flex',
  alignItems: 'center',
};

/** Muted text: a plain span in a list cell (`compact`), else a `Text`. */
function mutedText(text: string, compact: boolean): ReactElement {
  return compact ? (
    <span style={MUTED_STYLE}>{text}</span>
  ) : (
    <Text variant="muted">{text}</Text>
  );
}

function warnUnregistered(config: EntityField): void {
  handleError(
    new Error(
      `Display formatter not registered for field type: ${config.type}`
    ),
    {
      userMessage: `Field type "${config.type}" is missing display formatter`,
      context: {
        fieldType: config.type,
        fieldName: config.label || 'unknown',
        operation: 'display_format',
        fix: 'Add displayFormatter to registerBuiltinFieldType() in registerBuiltinFieldTypes.tsx',
      },
      severity: 'warning',
    }
  );
}

function warnFormatError(config: EntityField, error: unknown): void {
  handleError(error, {
    userMessage: `Error formatting field "${config.label || config.name}"`,
    context: {
      fieldType: config.type,
      fieldName: config.label || 'unknown',
      operation: 'display_format',
    },
    severity: 'warning',
  });
}

/**
 * The registered display formatter of the field's type as a text formatter
 * (custom types, consumer overrides). Non-text output (React) → the core text.
 */
function registryTextFormatter(
  config: EntityField,
  options: DisplayFormatterOptions
): FieldTextFormatter | undefined {
  const formatter = getDisplayFormatter(config.type);
  if (!formatter) {
    warnUnregistered(config);
    return undefined;
  }
  return (value, field, t, { locale }) => {
    try {
      const result = formatter(value, field, t, { ...options, asString: true });
      if (typeof result === 'string') return result;
    } catch (error) {
      warnFormatError(config, error);
    }
    const core = FIELD_TEXT_FORMATTERS[field.type];
    return core ? core(value, field, t, { locale }) : String(value);
  };
}

/**
 * Formats a value for display based on field type.
 * Text output (`asString`, `displayKey`, `displayValue`) is `formatFieldText` from
 * `@donotdev/core`, the same text entity SEO uses; other output is the registered
 * display formatter's (React).
 *
 * @param value - Field value to format
 * @param config - Field configuration
 * @param t - Translation function
 * @param given - Formatting options
 * @param given.compact - List-cell formatting: price amount only (`fieldColumnTitle` puts
 *   "VAT incl." in the column title), booleans as a check icon, images as a 40 px thumbnail
 *   (a neutral tile when empty), plain spans for empty values
 * @param given.asString - Text only (card titles, SEO, placeholders): translated Yes / No,
 *   option labels, price with its VAT note
 * @param given.referenceData - Resolved reference labels (`useReferenceResolver`): a
 *   reference shows its label instead of its id
 * @returns Formatted value as string or ReactElement
 */
export function formatValue(
  value: unknown,
  config: EntityField,
  t: (key: string, options?: Record<string, unknown>) => string,
  given?: DisplayFormatterOptions
): string | ReactElement {
  const options: DisplayFormatterOptions = {
    ...given,
    locale: given?.locale || getI18nInstance()?.language,
  };
  const compact = options.compact ?? false;
  const asString = options.asString ?? false;

  const resolvedByEntity = Boolean(config.options?.displayValue && options.item);

  if (!resolvedByEntity && isEmptyFieldValue(value)) {
    if (asString) return '—';
    if (compact && (config.type === 'image' || config.type === 'images')) {
      return <ImagePlaceholder />;
    }
    return mutedText('—', compact);
  }

  if (asString || resolvedByEntity || config.options?.displayKey) {
    const text = formatFieldText(value, config, t, {
      item: options.item,
      locale: options.locale,
      formatter: registryTextFormatter(config, options),
    });
    if (text !== null) return text;
    return asString ? '' : <></>;
  }

  const formatter = getDisplayFormatter(config.type);
  if (formatter) {
    try {
      return formatter(value, config, t, options);
    } catch (error) {
      warnFormatError(config, error);
      return mutedText(String(value), compact);
    }
  }

  warnUnregistered(config);
  return mutedText(String(value), compact);
}

/**
 * DisplayFieldRenderer - Renders a field value as read-only display
 *
 * Used when:
 * - editable: false (field is never editable)
 * - editable: 'admin' and viewer is not admin
 * - `EDITABLE.CREATE_ONLY` and viewing existing record
 *
 * The label ends with the locale's colon (`crud:form.labelColon`: "SIRET :" in
 * French, "SIRET:" in English, a full-width colon in Chinese and Japanese).
 *
 * @version 0.2.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
export function DisplayFieldRenderer<T extends FieldType = FieldType>({
  name,
  config,
  value,
  t,
}: DisplayFieldRendererProps<T>): ReactElement {
  const { t: tCrud } = useTranslation('crud');
  const formattedValue = formatValue(value, config, t, { compact: false });
  const label = translateFieldLabel(name, config, t);

  return (
    <Stack
      direction="row"
      align="baseline"
      style={ROW_STYLE}
    >
      <Text
        variant="muted"
        style={LABEL_STYLE}
      >
        {tCrud('form.labelColon', { label })}
      </Text>
      <div
        style={VALUE_STYLE}
      >
        {typeof formattedValue === 'string' ? (
          <Text>{formattedValue}</Text>
        ) : (
          formattedValue
        )}
      </div>
    </Stack>
  );
}

export default DisplayFieldRenderer;
