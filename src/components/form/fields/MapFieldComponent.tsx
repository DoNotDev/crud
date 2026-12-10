'use client';
// packages/features/crud/src/components/form/fields/MapFieldComponent.tsx

/**
 * @fileoverview MapFieldComponent
 * @description Input of a `map` field (a JSON object: keys to values, nested values included) as
 * JSON text. The text is the editor's own: a keystroke that leaves invalid JSON (or JSON that is
 * not an object) keeps the text and says so, and the form keeps the last valid object; valid
 * JSON updates the form at once.
 *
 * @version 0.2.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { useState } from 'react';
import type { ChangeEvent, ComponentType } from 'react';

import { useTranslation } from '@donotdev/core';

import TextAreaComponent from './TextAreaComponent';

export interface MapFieldComponentProps {
  /** Field label */
  label: string;
  /** Map data as an object */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- why: exported signature; narrowing it is a breaking change for importers (deferred to a major, any-audit 2026-11-11)
  value?: Record<string, any>;
  /** Change handler - accepts both event and direct value */
  onChange: (
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- why: exported signature; narrowing it is a breaking change for importers (deferred to a major, any-audit 2026-11-11)
    value: Record<string, any> | ChangeEvent<HTMLInputElement>
  ) => void;
  /** Validation error (translated): shown in place of `helperText` (FieldMessage) */
  error?: string;
  /** Helper text under the field while there is no error */
  helperText?: string;
  /** Whether the field is required */
  required?: boolean;
}

/** Rows of the JSON text area. */
const JSON_ROWS = 6;

/** The object a JSON text holds, or null when it is not valid JSON of an object. */
function parseObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

const MapFieldComponent: ComponentType<MapFieldComponentProps> = ({
  label,
  value = {},
  onChange,
  error,
  helperText,
  required,
}) => {
  const { t } = useTranslation('crud');
  const [text, setText] = useState(() => JSON.stringify(value, null, 2));
  const invalid = parseObject(text) === null;

  return (
    <TextAreaComponent
      label={label}
      value={text}
      rows={JSON_ROWS}
      required={required}
      helperText={helperText}
      error={error ?? (invalid ? t('form.invalidJson') : undefined)}
      onChange={(event) => {
        setText(event.target.value);
        const parsed = parseObject(event.target.value);
        if (parsed) onChange(parsed);
      }}
    />
  );
};

export default MapFieldComponent;
