'use client';

import type { ReactElement } from 'react';
import { Controller } from 'react-hook-form';

import { MapFieldComponent } from '../../form/fields';
import { valueEvent } from '../../form/fields/internal/valueEvent';
import { convertValidationRules, type ControlledFieldProps } from '../types';

/**

 * ControlledMapField - Explicit controlled component for map data inputs

 * NO ref forwarding - complex component handles its own refs

 */

export function ControlledMapField(props: ControlledFieldProps): ReactElement {
  const { control, fieldConfig, required, t } = props;

  const { name, label, validation } = fieldConfig;

  return (
    <Controller
      name={name}
      control={control}
      rules={validation ? convertValidationRules(validation) : undefined}
      render={({ field, fieldState }) => {
        // why: wrapped as an event, so a map with a `target` key is not read as one
        const handleChange = (value: Record<string, unknown>) =>
          field.onChange(valueEvent(value));

        return (
          <MapFieldComponent
            label={t(label)}
            value={field.value || {}}
            onChange={handleChange}
            error={fieldState.error?.message}
            required={required}
          />
        );
      }}
    />
  );
}
