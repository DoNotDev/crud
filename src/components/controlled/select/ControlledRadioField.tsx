'use client';

import { useMemo } from 'react';
import type { ReactElement } from 'react';
import { Controller, useWatch } from 'react-hook-form';
import type { FieldValues, Path } from 'react-hook-form';

import { translateLabel } from '../../../forms/utils';
import { RadioFieldComponent } from '../../form/fields';
import { convertValidationRules, type ControlledFieldProps } from '../types';
import { useDependentValue } from './useDependentValue';

/**
 * ControlledRadioField - Explicit controlled component for radio inputs
 *
 * Forwards Controller's ref for focus/validation (simple input)
 *
 * Handles dynamic options
 */
export function ControlledRadioField(
  props: ControlledFieldProps
): ReactElement {
  const { control, fieldConfig, t, required } = props;

  const { name, label, validation } = fieldConfig;

  const dependsOn =
    'dependsOn' in fieldConfig ? fieldConfig.dependsOn : undefined;
  const dependsOnField = dependsOn ? dependsOn.field : undefined;

  const hasDynamicOptions = typeof validation?.options === 'function';

  useDependentValue(name, dependsOnField, validation?.options);

  const parentValue = useWatch({
    control,
    // why: useWatch has no overload for an optional name; `disabled` skips the watch when there is no parent
    name: dependsOnField as Path<FieldValues>,
    disabled: !dependsOnField,
  });

  const radioOptions = useMemo(() => {
    const options = validation?.options;
    if (!options) return [];

    if (typeof options === 'function') {
      const context = dependsOnField ? { [dependsOnField]: parentValue } : {};
      return options(context);
    }

    return options;
  }, [validation?.options, hasDynamicOptions, dependsOnField, parentValue]);

  const translatedOptions = useMemo(() => {
    return radioOptions.map((opt) => ({
      value: String(opt.value),

      label: translateLabel(opt.label, t),
    }));
  }, [radioOptions, t]);

  return (
    <Controller
      name={name}
      control={control}
      rules={validation ? convertValidationRules(validation) : undefined}
      render={({ field, fieldState }) => (
        <RadioFieldComponent
          {...field}
          label={t(label)}
          value={field.value ?? undefined}
          onChange={(value) => {
            const newValue =
              typeof value === 'string' ? value : value.target.value;

            field.onChange(newValue);
          }}
          options={translatedOptions}
          error={fieldState.error?.message}
          required={required}
        />
      )}
    />
  );
}
