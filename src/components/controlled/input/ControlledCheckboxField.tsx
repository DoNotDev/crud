'use client';

import type { ReactElement } from 'react';
import { Controller } from 'react-hook-form';

import { CheckboxFieldComponent } from '../../form/fields';
import { convertValidationRules, type ControlledFieldProps } from '../types';

/**

 * ControlledCheckboxField - Explicit controlled component for checkbox inputs

 * Uses standard React Hook Form Controller pattern

 */

export function ControlledCheckboxField(
  props: ControlledFieldProps
): ReactElement {
  const { control, fieldConfig, t, required } = props;

  const { name, label, validation } = fieldConfig;

  const labelContent = typeof label === 'string' ? t(label) : label;

  return (
    <Controller
      name={name}
      control={control}
      rules={validation ? convertValidationRules(validation) : undefined}
      render={({ field, fieldState }) => (
        <CheckboxFieldComponent
          label={labelContent}
          checked={Boolean(field.value)}
          onChange={(e) => field.onChange(e.target.checked)}
          required={required}
          error={fieldState.error?.message}
        />
      )}
    />
  );
}
