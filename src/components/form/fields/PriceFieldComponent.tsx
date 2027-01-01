'use client';

/**
 * @fileoverview Price Field Component
 * @description Structured price: amount (FloatingLabel "Price (symbol)") + optional row (Currency select, VAT Incl., Discount %).
 * Value shape: { amount, currency?, vatIncluded?, discountPercent? }.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { CirclePlus, CircleMinus } from 'lucide-react';
import { useId, useState } from 'react';
import type { ChangeEvent, ComponentType, CSSProperties } from 'react';

import {
  Input,
  Checkbox,
  Stack,
  Select,
  CollapsiblePrimitive,
  CollapsibleTrigger,
  CollapsibleContent,
  FieldMessage,
  fieldMessageAria,
} from '@donotdev/components';
import { useTranslation, getCurrencySymbol } from '@donotdev/core';

export interface PriceValue {
  amount: number | null;
  currency?: string;
  vatIncluded?: boolean;
  discountPercent?: number;
}

export interface PriceFieldComponentProps {
  /** Field label (for amount) */
  label: string;
  /** Help text (entity field `hint`): an (i) after the label shows it */
  info?: string;
  /** Current value */
  value?: PriceValue | null;
  /** Change handler */
  onChange: (value: PriceValue) => void;
  /** Validation error (translated): shown in place of `helperText` (FieldMessage) */
  error?: string;
  /** Helper text under the field while there is no error */
  helperText?: string;
  /** Required */
  required?: boolean;
  /** Disabled */
  disabled?: boolean;
  /** Placeholder for amount */
  placeholder?: string;
  /** Default currency when value.currency is unset */
  defaultCurrency?: string;
  /** Label of the button that opens the options (default: `crud:price.options`) */
  optionsTitle?: string;
  /** Allowed currencies in the select; when set, only these are shown (e.g. ['EUR'] for single-currency) */
  currencies?: string[];
  /**
   * VAT toggle when the value states none: the field's declaration
   * (`options.fieldSpecific.vatIncluded`, `fieldVatIncluded` of `@donotdev/core`).
   * @default false
   */
  defaultVatIncluded?: boolean;
}

/** Default list when currencies prop is not set */
const DEFAULT_CURRENCY_OPTIONS = [
  'EUR',
  'USD',
  'GBP',
  'CHF',
  'JPY',
  'KRW',
] as const;

const AMOUNT_ROW_STYLE: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '1fr auto',
  gap: 'var(--gap-sm)',
  alignItems: 'end',
};

const TRIGGER_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 'var(--gap-sm)',
  background: 'none',
  border: 'none',
  cursor: 'pointer',
};

const SINGLE_CURRENCY_ROW_STYLE: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'auto 1fr',
  gap: 'var(--gap-sm)',
  alignItems: 'end',
  paddingTop: 'var(--gap-md)',
};

const OPTIONS_ROW_STYLE: CSSProperties = {
  ...SINGLE_CURRENCY_ROW_STYLE,
  gridTemplateColumns: '1fr auto 1fr',
};

/** The number an input holds; null when it is empty or not a number. */
function typedNumber(event: ChangeEvent<HTMLInputElement>): number | null {
  const number = parseFloat(event.target.value);
  return Number.isNaN(number) ? null : number;
}

const PriceFieldComponent: ComponentType<PriceFieldComponentProps> = ({
  label,
  info,
  value,
  onChange,
  error,
  helperText,
  required = false,
  disabled = false,
  placeholder = '0',
  defaultCurrency = 'EUR',
  optionsTitle,
  currencies: currenciesProp,
  defaultVatIncluded = false,
}) => {
  const amountId = useId();
  const { t } = useTranslation('crud');
  const currencyOptions = currenciesProp?.length
    ? currenciesProp
    : [...DEFAULT_CURRENCY_OPTIONS];
  const currency = value?.currency ?? defaultCurrency;
  const effectiveCurrency = currencyOptions.includes(currency)
    ? currency
    : (currencyOptions[0] ?? defaultCurrency);
  const vatIncluded = value?.vatIncluded ?? defaultVatIncluded;
  const discountPercent = value?.discountPercent ?? 0;
  const amountLabel = `${label} (${getCurrencySymbol(effectiveCurrency)})`;

  const update = (partial: Partial<PriceValue>) => {
    const next = {
      amount: value?.amount ?? null,
      currency,
      vatIncluded,
      discountPercent,
      ...partial,
    };
    onChange({
      ...next,
      currency: currencyOptions.includes(next.currency)
        ? next.currency
        : effectiveCurrency,
    });
  };

  const [optionsOpen, setOptionsOpen] = useState(false);
  const OptionsIcon = optionsOpen ? CircleMinus : CirclePlus;

  return (
    <CollapsiblePrimitive open={optionsOpen} onOpenChange={setOptionsOpen}>
      <Stack>
        <div style={AMOUNT_ROW_STYLE}>
          <Input
            id={amountId}
            type="number"
            inputMode="decimal"
            label={amountLabel}
            info={info}
            value={value?.amount ?? ''}
            onChange={(event) => update({ amount: typedNumber(event) })}
            disabled={disabled}
            placeholder={placeholder}
            required={required}
            min={0}
            step={0.01}
            data-variant={error ? 'destructive' : undefined}
            {...fieldMessageAria({
              id: `${amountId}-message`,
              error,
              helperText,
            })}
          />
          <CollapsibleTrigger asChild>
            <button
              type="button"
              aria-label={optionsTitle ?? t('price.options')}
              aria-expanded={optionsOpen}
              className="dndev-collapsible-trigger"
              style={TRIGGER_STYLE}
            >
              <OptionsIcon
                className="dndev-collapsible-icon"
                aria-hidden="true"
              />
            </button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent className="dndev-collapsible-content">
          <div
            style={
              currencyOptions.length > 1
                ? OPTIONS_ROW_STYLE
                : SINGLE_CURRENCY_ROW_STYLE
            }
          >
            {currencyOptions.length > 1 && (
              <Select
                value={effectiveCurrency}
                onValueChange={(next) =>
                  update({ currency: next || defaultCurrency })
                }
                placeholder={defaultCurrency}
                options={currencyOptions.map((c) => ({ value: c, label: c }))}
                disabled={disabled}
                label={t('price.currency')}
              />
            )}
            <Checkbox
              id={`${amountId}-vat`}
              label={t('price.vatIncluded')}
              checked={vatIncluded}
              onCheckedChange={(checked) =>
                update({ vatIncluded: checked === true })
              }
              disabled={disabled}
            />
            <Input
              id={`${amountId}-discount`}
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step={1}
              value={discountPercent === 0 ? '' : discountPercent}
              onChange={(event) =>
                update({ discountPercent: typedNumber(event) ?? 0 })
              }
              disabled={disabled}
              placeholder="0"
              label={t('price.discountLabel')}
            />
          </div>
        </CollapsibleContent>
      </Stack>
      <FieldMessage
        id={`${amountId}-message`}
        error={error}
        helperText={helperText}
      />
    </CollapsiblePrimitive>
  );
};

export default PriceFieldComponent;
