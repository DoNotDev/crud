'use client';

import { useMemo } from 'react';
import type { ReactElement } from 'react';
import { Controller } from 'react-hook-form';

import { translateLabel } from '../../../forms/utils';
import { ComboboxComponent } from '../../form/fields';
import { fieldInfo } from '../fieldOptions';
import { convertValidationRules, type ControlledFieldProps } from '../types';

/**
 * ControlledYearField - Year input using Combobox (type or select)
 * Auto-generates year options from validation.min/max or defaults to 1900-2100
 * Stores value as number, displays as string in combobox
 */
export function ControlledYearField(props: ControlledFieldProps): ReactElement {
  const { control, fieldConfig, t, placeholder, required } = props;
  const { name, label, validation, options: fieldOptions = {} } = fieldConfig;

  const yearOptions = useMemo(() => {
    const minYear = validation?.min ?? 1900;
    const maxYear = validation?.max ?? new Date().getFullYear() + 10;

    const years: Array<{ value: string; label: string }> = [];
    for (let y = maxYear; y >= minYear; y--) {
      years.push({ value: String(y), label: String(y) });
    }

    return years;
  }, [validation?.min, validation?.max]);

  return (
    <Controller
      name={name}
      control={control}
      rules={validation ? convertValidationRules(validation) : undefined}
      render={({ field, fieldState }) => {
        const handleChange = (
          value: string | React.ChangeEvent<HTMLSelectElement>
        ) => {
          const newValue =
            typeof value === 'string' ? value : value.target.value;
          const numValue = newValue === '' ? undefined : Number(newValue);
          field.onChange(numValue);
        };

        return (
          <ComboboxComponent
            {...field}
            label={translateLabel(label, t)}
            info={fieldInfo(fieldConfig, t)}
            value={
              field.value !== undefined && field.value !== null
                ? String(field.value)
                : ''
            }
            onChange={handleChange}
            onBlur={field.onBlur}
            options={yearOptions}
            error={fieldState.error?.message}
            required={required}
            placeholder={placeholder || fieldOptions.placeholder}
            translationNamespace="crud"
            placeholderKey="actions.selectYear"
            creatable={true}
          />
        );
      }}
    />
  );
}
