'use client';

/**
 * @fileoverview MapFieldComponent
 * @description Input of a `map` field (a JSON object: keys to values, nested values included) as
 * JSON text. While someone types, the text stays as typed: a keystroke that leaves invalid JSON
 * (or JSON that is not an object) keeps the text and says so, and the form keeps the last valid
 * object; valid JSON updates the form at once. A value set elsewhere (record loaded, form reset)
 * replaces the text.
 *
 * @version 0.2.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { useState } from 'react';
import type { ComponentType } from 'react';

import { useTranslation } from '@donotdev/core';

import TextAreaComponent from './TextAreaComponent';

export interface MapFieldComponentProps {
  /** Field label */
  label: string;
  /** Map data as an object */
  value?: Record<string, unknown>;
  /** Called with the object of each valid JSON text */
  onChange: (value: Record<string, unknown>) => void;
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
  // why: the draft holds while the value is the one it was typed against or reported
  const [draft, setDraft] = useState<{ text: string; value: string } | null>(
    null
  );
  const current = JSON.stringify(value);
  const text =
    draft && draft.value === current
      ? draft.text
      : JSON.stringify(value, null, 2);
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
        const typed = event.target.value;
        const parsed = parseObject(typed);
        setDraft({
          text: typed,
          value: parsed ? JSON.stringify(parsed) : current,
        });
        if (parsed) onChange(parsed);
      }}
    />
  );
};

export default MapFieldComponent;
