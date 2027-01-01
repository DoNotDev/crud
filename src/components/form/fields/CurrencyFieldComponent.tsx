/**
 * @fileoverview Currency Field Component
 * @description Currency input with locale-aware formatting and currency symbol
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { useId } from 'react';
import type { ChangeEvent, ComponentType, CSSProperties } from 'react';

import {
  Input,
  FloatingLabel,
  Stack,
  FieldMessage,
  fieldMessageAria,
} from '@donotdev/components';
import { numberFormat, useTranslation } from '@donotdev/core';

import { useNumberDraft } from './internal/useNumberDraft';
import { valueEvent } from './internal/valueEvent';

const WRAPPER_STYLE: CSSProperties = { position: 'relative' };

const SYMBOL_STYLE: CSSProperties = {
  position: 'absolute',
  insetInlineStart: 'var(--gap-md)',
  top: '50%',
  transform: 'translateY(-50%)',
  color: 'var(--muted-foreground)',
  pointerEvents: 'none',
  zIndex: 1,
};

const formatCents = (cents: number): string => String(cents / 100);

/** Decimals a currency is written with; 2 when Intl refuses the code. */
function currencyDecimalsOf(currency: string, locale: string): number {
  try {
    return (
      numberFormat(locale, { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

/**
 * Cents of a typed amount: the last `.` or `,` starts the decimals, unless exactly three
 * digits follow it, which makes it a thousands separator. A currency with three decimals
 * keeps them after the locale's decimal separator.
 */
function parseCents(
  typed: string,
  currency: string,
  locale: string
): number | null {
  const cleaned = typed.replace(/[^\d.,-]/g, '');
  const last = Math.max(cleaned.lastIndexOf('.'), cleaned.lastIndexOf(','));
  // why: no thousands group follows a leading zero, so `0.125` stays a decimal amount
  const grouping =
    /^-?[1-9][\d.,]*[.,]\d{3}$/.test(cleaned) &&
    (currencyDecimalsOf(currency, locale) < 3 ||
      cleaned[last] !==
        numberFormat(locale)
          .formatToParts(1.5)
          .find((part) => part.type === 'decimal')?.value);
  const amount = parseFloat(
    last === -1 || grouping
      ? cleaned.replace(/[.,]/g, '')
      : `${cleaned.slice(0, last).replace(/[.,]/g, '')}.${cleaned.slice(last + 1)}`
  );
  return Number.isNaN(amount) ? null : Math.round(amount * 100);
}

/** Symbol of a currency as the locale writes it; the code itself when Intl refuses it. */
function currencySymbolOf(currency: string, locale: string): string {
  try {
    return (
      numberFormat(locale, { style: 'currency', currency })
        .formatToParts(0)
        .find((part) => part.type === 'currency')?.value || currency
    );
  } catch {
    return currency;
  }
}

export interface CurrencyFieldComponentProps {
  /** Field label */
  label: string;
  /** Help text (entity field `hint`): an (i) after the label shows it */
  info?: string;
  /** Current value (number in cents/smallest unit) */
  value?: number;
  /** Change handler */
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  /** Currency code (e.g., 'EUR', 'USD') */
  currency?: string;
  /** Locale for formatting (e.g., 'fr-FR', 'en-US') */
  locale?: string;
  /** Validation error (translated): shown in place of `helperText` (FieldMessage) */
  error?: string;
  /** Helper text under the field while there is no error */
  helperText?: string;
  /** Required field */
  required?: boolean;
  /** Disabled state */
  disabled?: boolean;
  /** Placeholder */
  placeholder?: string;
}

/**
 * Currency field with locale-aware formatting
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
const CurrencyFieldComponent: ComponentType<CurrencyFieldComponentProps> = ({
  label,
  info,
  value,
  onChange,
  currency = 'EUR',
  locale,
  error,
  helperText,
  required = false,
  disabled = false,
  placeholder,
}) => {
  const id = useId();

  const { language } = useTranslation();
  const currencySymbol = currencySymbolOf(currency, locale ?? language);
  const { text, type, end } = useNumberDraft(value, formatCents);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const cents = parseCents(
      event.target.value,
      currency,
      locale ?? language
    );
    type(event.target.value, cents);
    onChange(valueEvent(cents));
  };

  return (
    <Stack gap="tight">
      <FloatingLabel
        htmlFor={id}
        label={label}
        info={info}
        disabled={disabled}
        required={required}
      >
        <div style={WRAPPER_STYLE}>
          <span style={SYMBOL_STYLE}>{currencySymbol}</span>
          <Input
            id={id}
            type="text"
            inputMode="decimal"
            bare
            value={text}
            onChange={handleChange}
            onBlur={end}
            disabled={disabled}
            placeholder={placeholder || '0'}
            data-variant={error ? 'destructive' : undefined}
            {...fieldMessageAria({
              id: `${id}-message`,
              error,
              helperText,
            })}
            style={{
              paddingInlineStart: `calc(var(--gap-md) + ${currencySymbol.length * 0.6}em + var(--gap-sm))`,
            }}
          />
        </div>
      </FloatingLabel>
      <FieldMessage
        id={`${id}-message`}
        error={error}
        helperText={helperText}
      />
    </Stack>
  );
};

export default CurrencyFieldComponent;
