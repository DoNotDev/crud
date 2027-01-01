'use client';

import { useMemo } from 'react';
import type { ReactElement } from 'react';
import { Controller, useWatch, useFormContext } from 'react-hook-form';

import { fromInputValue, translateLabel } from '../../../forms/utils';
import { ComboboxComponent } from '../../form/fields';
import { fieldInfo } from '../fieldOptions';
import { convertValidationRules, type ControlledFieldProps } from '../types';
import { useDependentValue } from './useDependentValue';

/**

 * ControlledComboboxField - Explicit controlled component for combobox inputs

 * Forwards Controller's ref for focus/validation (simple input)

 * Handles dynamic options and creatable mode

 */

export function ControlledComboboxField(
  props: ControlledFieldProps
): ReactElement {
  const { control, fieldConfig, t, placeholder, required } = props;

  const { name, label, validation, options: fieldOptions = {} } = fieldConfig;

  const formContext = useFormContext();

  const setValue = formContext?.setValue;

  const formValues = useWatch({ control });

  const dependsOn =
    'dependsOn' in fieldConfig ? fieldConfig.dependsOn : undefined;

  const parentValue =
    dependsOn && formValues ? formValues[dependsOn.field] : undefined;

  useDependentValue(name, dependsOn?.field, validation?.options);

  const comboboxOptions = useMemo(() => {
    const options = validation?.options;

    if (!options) return [];

    if (typeof options === 'function') {
      return options(formValues || {});
    }

    return options;
  }, [validation?.options, formValues, parentValue]);

  const translatedOptions = useMemo(() => {
    return comboboxOptions.map((opt) => ({
      ...opt,

      label: translateLabel(opt.label, t),
    }));
  }, [comboboxOptions, t]);

  // why: @donotdev/core declares no fieldSpecific shape for this field type, and FieldType is erased at registry dispatch
  const fieldSpecific = fieldOptions.fieldSpecific as
    | {
        setParentOnChange?: (
          childValue: string,
          formValues: Record<string, unknown>
        ) => unknown;
        creatable?: boolean;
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

          field.onChange(fromInputValue(newValue));

          if (dependsOn && setValue && fieldSpecific?.setParentOnChange) {
            const parentValue = fieldSpecific.setParentOnChange(
              newValue,
              formValues || {}
            );

            if (parentValue !== undefined && parentValue !== null) {
              setValue(
                dependsOn.field,

                parentValue,

                { shouldValidate: true, shouldDirty: true }
              );
            }
          }
        };

        return (
          <ComboboxComponent
            {...field}
            label={t(label)}
            info={fieldInfo(fieldConfig, t)}
            value={field.value ?? ''}
            onChange={handleChange}
            onBlur={field.onBlur}
            options={translatedOptions}
            error={fieldState.error?.message}
            required={required}
            placeholder={placeholder || fieldOptions.placeholder}
            creatable={fieldSpecific?.creatable ?? false}
          />
        );
      }}
    />
  );
}
