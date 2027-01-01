/**
 * @fileoverview Number Field Component
 * @description Renders a number input field with validation and formatting. Form field component for number inputs in CRUD forms.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { useId } from 'react';
import type { ChangeEvent, ComponentType, FocusEvent } from 'react';

import {
  Input,
  cn,
  Stack,
  FieldMessage,
  fieldMessageAria,
} from '@donotdev/components';
import { numberFormat, useTranslation } from '@donotdev/core';

import { useNumberDraft } from './internal/useNumberDraft';
import { valueEvent } from './internal/valueEvent';

type NumberMask = 'currency' | 'mileage' | 'number';

function formatMasked(value: number, mask: NumberMask, locale: string): string {
  if (mask === 'currency') {
    return numberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  }
  if (mask === 'mileage') return numberFormat(locale).format(Math.round(value));
  return String(value);
}

/** The number typed with the locale's separators, or null. */
function parseLocaleNumber(typed: string, locale: string): number | null {
  const parts = numberFormat(locale).formatToParts(12345.6);
  const separator = (type: 'group' | 'decimal') =>
    parts.find((part) => part.type === type)?.value;
  const group = separator('group');
  const digits = (group ? typed.replaceAll(group, '') : typed)
    .replace(separator('decimal') ?? '.', '.')
    .replace(/[^\d.-]/g, '');
  const parsed = parseFloat(digits);
  return Number.isNaN(parsed) ? null : parsed;
}

const DISABLED_STYLE = {
  opacity: 'var(--opacity-muted)',
  cursor: 'not-allowed',
} as const;

export interface NumberFieldComponentProps {
  /** Label for the field */
  label: string;
  /** Help text (entity field `hint`): an (i) after the label shows it */
  info?: string;
  /** Current numeric value */
  value?: number;
  /** Change handler */
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  /** Blur handler of the input */
  onBlur?: (event: FocusEvent<HTMLInputElement>) => void;
  /** Validation error (translated): shown in place of `helperText` (FieldMessage) */
  error?: string;
  /** Helper text under the field while there is no error */
  helperText?: string;
  /** Minimum allowed value */
  min?: number;
  /** Maximum allowed value */
  max?: number;
  /** Step value for increments/decrements */
  step?: number;
  /** Whether the field is disabled */
  disabled?: boolean;
  /** Whether the field is required */
  required?: boolean;
  /** Optional className */
  className?: string;
  /** Input mask type: 'currency' (commas + 2 decimals), 'mileage' (commas, no decimals), or 'number' (no formatting) */
  mask?: NumberMask;
}

/**
 * NumberFieldComponent renders a styled number input with validation.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 * @param props - NumberFieldComponentProps
 * @returns JSX.Element
 */
const NumberFieldComponent: ComponentType<NumberFieldComponentProps> = ({
  label,
  info,
  value,
  onChange,
  onBlur,
  error,
  helperText,
  min,
  max,
  step,
  disabled,
  required,
  className,
  mask = 'number',
  ...props
}) => {
  const id = useId();
  const { language: locale } = useTranslation();

  const { text, type, end } = useNumberDraft(value, (number) =>
    formatMasked(number, mask, locale)
  );

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const typed = event.target.value;
    const parsed =
      mask === 'number' ? parseFloat(typed) : parseLocaleNumber(typed, locale);
    const number = Number.isNaN(parsed) ? null : parsed;
    type(typed, number);
    onChange(valueEvent(number === null ? '' : String(number), event));
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    end();
    onBlur?.(event);
  };

  return (
    <Stack gap="tight">
      <Input
        type={mask === 'number' ? 'number' : 'text'}
        inputMode={mask === 'number' ? undefined : 'decimal'}
        label={label}
        info={info}
        value={text}
        onChange={handleChange}
        onBlur={handleBlur}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        required={required}
        className={cn('dndev-w-full', className)}
        data-variant={error ? 'destructive' : undefined}
        {...fieldMessageAria({
          id: `${id}-message`,
          error,
          helperText,
        })}
        style={disabled ? DISABLED_STYLE : undefined}
        {...props}
      />
      <FieldMessage
        id={`${id}-message`}
        error={error}
        helperText={helperText}
      />
    </Stack>
  );
};

export default NumberFieldComponent;
