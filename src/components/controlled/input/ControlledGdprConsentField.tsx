'use client';

import type { ChangeEvent, ReactElement } from 'react';
import { Controller } from 'react-hook-form';

import { GdprConsentFieldComponent } from '../../form/fields';
import { fieldSpecificOf } from '../fieldOptions';
import { convertValidationRules, type ControlledFieldProps } from '../types';

/**
 * ControlledGdprConsentField - GDPR-compliant consent checkbox with automatic label generation
 * Uses standard React Hook Form Controller pattern
 */
export function ControlledGdprConsentField(
  props: ControlledFieldProps
): ReactElement {
  const { control, fieldConfig, required } = props;

  const { name, validation } = fieldConfig;

  const fieldSpecific = fieldSpecificOf<'gdprConsent'>(fieldConfig);

  const privacyPolicyPath =
    fieldSpecific?.privacyPolicyPath || '/legal/privacy';
  const termsPath = fieldSpecific?.termsPath || '/legal/terms';

  return (
    <Controller
      name={name}
      control={control}
      rules={validation ? convertValidationRules(validation) : undefined}
      render={({ field, fieldState }) => {
        const currentValue = field.value;
        const isChecked =
          typeof currentValue === 'object' && currentValue !== null
            ? Boolean(currentValue.gdprConsent)
            : Boolean(currentValue);

        const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
          const checked = e.target.checked;
          if (checked) {
            const today = new Date().toISOString().split('T')[0];
            field.onChange({
              gdprConsent: true,
              gdprConsentDate: new Date().toISOString(),
              gdprConsentVersion: today,
            });
          } else {
            field.onChange(false);
          }
        };

        return (
          <GdprConsentFieldComponent
            checked={isChecked}
            onChange={handleChange}
            required={required}
            error={fieldState.error?.message}
            privacyPolicyPath={privacyPolicyPath}
            termsPath={termsPath}
          />
        );
      }}
    />
  );
}
