'use client';

import type { ReactElement } from 'react';
import { Controller } from 'react-hook-form';

import { CurrencyFieldComponent } from '../../form/fields';
import { fieldInfo } from '../fieldOptions';
import { convertValidationRules, type ControlledFieldProps } from '../types';

/**
 * ControlledCurrencyField - Explicit controlled component for currency inputs
 * Uses CurrencyFieldComponent with currency code from field options
 */
export function ControlledCurrencyField(
  props: ControlledFieldProps
): ReactElement {
  const { control, fieldConfig, t, placeholder, required } = props;

  const { name, label, validation } = fieldConfig;

  const options = fieldConfig.options || {};

  // why: @donotdev/core declares no fieldSpecific shape for this field type, and FieldType is erased at registry dispatch
  const fieldSpecific = options.fieldSpecific as
    { currency?: string; locale?: string } | undefined;

  return (
    <Controller
      name={name}
      control={control}
      rules={validation ? convertValidationRules(validation) : undefined}
      render={({ field, fieldState }) => {
        const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
          const cents = parseFloat(e.target.value);
          field.onChange(Number.isNaN(cents) ? null : cents / 100);
        };

        // why: RHF types field.value as any for FieldValues; the stored value is a plain number
        const centsValue =
          field.value != null && !isNaN(field.value as number)
            ? Math.round((field.value as number) * 100)
            : undefined;

        return (
          <CurrencyFieldComponent
            label={t(label)}
            info={fieldInfo(fieldConfig, t)}
            value={centsValue}
            onChange={handleChange}
            currency={fieldSpecific?.currency || 'EUR'}
            locale={fieldSpecific?.locale}
            error={fieldState.error?.message}
            required={required}
            placeholder={placeholder}
          />
        );
      }}
    />
  );
}
