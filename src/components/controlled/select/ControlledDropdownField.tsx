'use client';

import { useMemo } from 'react';
import type { ReactElement } from 'react';
import { Controller, useWatch, useFormContext } from 'react-hook-form';
import type { FieldValues, Path } from 'react-hook-form';

import { translateLabel } from '../../../forms/utils';
import { DropdownComponent } from '../../form/fields';
import { fieldInfo } from '../fieldOptions';
import { convertValidationRules, type ControlledFieldProps } from '../types';
import { useDependentValue } from './useDependentValue';

/**
 * ControlledDropdownField - Explicit controlled component for select/dropdown inputs
 *
 * Forwards Controller's ref for focus/validation (simple input)
 *
 * Handles dynamic options (function-based) and dependsOn logic
 */
export function ControlledDropdownField(
  props: ControlledFieldProps
): ReactElement {
  const { control, fieldConfig, t, required } = props;

  const { name, label, validation, options: fieldOptions = {} } = fieldConfig;

  const formContext = useFormContext();
  const setValue = formContext?.setValue;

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

  const dropdownOptions = useMemo(() => {
    const options = validation?.options;
    if (!options) return [];

    if (typeof options === 'function') {
      const context = dependsOnField ? { [dependsOnField]: parentValue } : {};
      return options(context);
    }

    return options;
  }, [validation?.options, hasDynamicOptions, dependsOnField, parentValue]);

  const translatedOptions = useMemo(() => {
    return dropdownOptions.map((opt) => ({
      ...opt,

      label: translateLabel(opt.label, t),
    }));
  }, [dropdownOptions, t]);

  // why: @donotdev/core declares no fieldSpecific shape for this field type, and FieldType is erased at registry dispatch
  const fieldSpecific = fieldOptions.fieldSpecific as
    | {
        setParentOnChange?: (
          childValue: string,
          formValues: Record<string, unknown>
        ) => unknown;
      }
    | undefined;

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

          field.onChange(newValue);

          if (dependsOn && setValue && fieldSpecific?.setParentOnChange) {
            const parentVal = fieldSpecific.setParentOnChange(
              newValue,
              dependsOnField ? { [dependsOnField]: parentValue } : {}
            );

            if (parentVal !== undefined && parentVal !== null) {
              setValue(
                dependsOn.field,

                parentVal,

                { shouldValidate: true, shouldDirty: true }
              );
            }
          }
        };

        return (
          <DropdownComponent
            label={t(label)}
            info={fieldInfo(fieldConfig, t)}
            value={
              field.value !== undefined && field.value !== null
                ? String(field.value)
                : ''
            }
            onChange={handleChange}
            onBlur={field.onBlur}
            options={translatedOptions}
            error={fieldState.error?.message}
            required={required}
          />
        );
      }}
    />
  );
}
