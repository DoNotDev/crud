/**
 * @fileoverview Geo Point Field Component
 * @description Provides a coordinate input field. Form field component for geographic coordinate inputs in CRUD forms.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { useId } from 'react';
import type { ChangeEvent, ComponentProps, ComponentType } from 'react';

import {
  Label,
  Input,
  Stack,
  FieldMessage,
  fieldMessageAria,
} from '@donotdev/components';
import { useTranslation } from '@donotdev/core';

import { useNumberDraft } from './internal/useNumberDraft';
import { valueEvent } from './internal/valueEvent';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface GeoPointFieldComponentProps {
  /** Field label */
  label: string;
  /** Current coordinates */
  value?: GeoPoint;
  /** Change handler - accepts both event and direct value */
  onChange: (point: GeoPoint | ChangeEvent<HTMLInputElement>) => void;
  /** Validation error (translated): shown in place of `helperText` (FieldMessage) */
  error?: string;
  /** Helper text under the field while there is no error */
  helperText?: string;
  /** Whether the field is disabled */
  disabled?: boolean;
  /** Whether the field is required */
  required?: boolean;
}

const COORDINATES = [
  { axis: 'lat', labelKey: 'geopoint.latitude', limit: 90 },
  { axis: 'lng', labelKey: 'geopoint.longitude', limit: 180 },
] as const;

const LABEL_STYLE = {
  display: 'block',
  fontSize: 'var(--font-size-sm)',
  fontWeight: 500,
} as const;

interface CoordinateInputProps extends Omit<
  ComponentProps<typeof Input>,
  'value' | 'onChange'
> {
  value: number;
  /** Largest coordinate, both ways */
  limit: number;
  onChange: (coordinate: number) => void;
}

/** One coordinate; empty (or `-` alone) counts as 0, out of range is refused. */
function CoordinateInput({
  value,
  limit,
  onChange,
  ...props
}: CoordinateInputProps) {
  const { text, type, end } = useNumberDraft(value, String);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const coordinate = parseFloat(event.target.value) || 0;
    if (Math.abs(coordinate) > limit) return;
    type(event.target.value, coordinate);
    onChange(coordinate);
  };

  return (
    <Input
      type="number"
      value={text}
      onChange={handleChange}
      onBlur={end}
      min={-limit}
      max={limit}
      step="0.000001"
      className="dndev-w-full"
      {...props}
    />
  );
}

/**
 * GeoPointFieldComponent renders latitude and longitude input fields
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */
const GeoPointFieldComponent: ComponentType<GeoPointFieldComponentProps> = ({
  label,
  value = { lat: 0, lng: 0 },
  onChange,
  error,
  helperText,
  disabled,
  required,
}) => {
  const id = useId();

  const { t } = useTranslation('crud');

  return (
    <Stack gap="tight">
      <Label required={required} style={LABEL_STYLE}>
        {label}
      </Label>
      <Stack direction="row">
        {COORDINATES.map(({ axis, labelKey, limit }) => (
          <CoordinateInput
            key={axis}
            label={t(labelKey)}
            value={value[axis]}
            limit={limit}
            onChange={(coordinate) =>
              onChange(
                valueEvent(JSON.stringify({ ...value, [axis]: coordinate }))
              )
            }
            disabled={disabled}
            data-variant={error ? 'destructive' : undefined}
            {...fieldMessageAria({ id: `${id}-message`, error, helperText })}
          />
        ))}
      </Stack>
      <FieldMessage
        id={`${id}-message`}
        error={error}
        helperText={helperText}
      />
    </Stack>
  );
};

export default GeoPointFieldComponent;
