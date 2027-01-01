/**
 * @fileoverview Duration Field Component
 * @description Form field for duration in minutes. Preset chips (30m, 1h, 1h30, etc.)
 * plus Custom option with slider. Stores and returns number (minutes).
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { Clock } from 'lucide-react';
import { useId, useState } from 'react';
import type { ComponentType } from 'react';

import {
  Label,
  Stack,
  Button,
  Slider,
  FieldMessage,
  fieldMessageAria,
} from '@donotdev/components';
import { formatFieldText, useTranslation } from '@donotdev/core';
import type { EntityField } from '@donotdev/core';

/** Preset durations in minutes */
export const DURATION_PRESETS = [15, 30, 45, 60, 90, 120, 150, 180] as const;

export interface DurationFieldComponentProps {
  /** Label for the field */
  label: string;
  /** Current value in minutes */
  value?: number;
  /** Change handler (minutes) */
  onChange: (value: number) => void;
  /** Validation error (translated): shown in place of `helperText` (FieldMessage) */
  error?: string;
  /** Helper text under the field while there is no error */
  helperText?: string;
  /** Whether the field is disabled */
  disabled?: boolean;
  /** Whether the field is required */
  required?: boolean;
  /** Read-only mode (display only) */
  readonly?: boolean;
  /** Min minutes for custom slider (default 0) */
  min?: number;
  /** Max minutes for custom slider (default 480 = 8h) */
  max?: number;
  /** Step for custom slider (default 5) */
  step?: number;
  /**
   * Translation function of the labels (`crud:duration.*`). Default: the app's own.
   */
  t?: (key: string, options?: Record<string, unknown>) => string;
}

const PRESET_I18N_KEYS: Record<(typeof DURATION_PRESETS)[number], string> = {
  15: 'crud:duration.15m',
  30: 'crud:duration.30m',
  45: 'crud:duration.45m',
  60: 'crud:duration.1h',
  90: 'crud:duration.1h30',
  120: 'crud:duration.2h',
  150: 'crud:duration.2h30',
  180: 'crud:duration.3h',
};

const DURATION_FIELD = { type: 'duration' } as EntityField;

/** Where the custom slider starts when no duration is set yet. */
const CUSTOM_START_MINUTES = 30;

const LABEL_STYLE = {
  fontSize: 'var(--font-size-sm)',
  fontWeight: 500,
} as const;
const READONLY_STYLE = {
  color: 'var(--muted-foreground)',
  fontSize: 'var(--font-size-sm)',
} as const;
const CHIPS_STYLE = { flexWrap: 'wrap' } as const;
const CHIP_ICON_STYLE = { marginInlineEnd: 'var(--gap-sm)' } as const;
const SLIDER_STYLE = { marginTop: 'var(--gap-sm)' } as const;

/**
 * DurationFieldComponent - Preset chips + Custom slider for duration (minutes)
 *
 * Used by the built-in entity field type `duration`.
 *
 * @see Entity field type: `duration` (registered in registerBuiltinFieldTypes)
 */
const DurationFieldComponent: ComponentType<DurationFieldComponentProps> = ({
  label,
  value,
  onChange,
  error,
  helperText,
  disabled,
  required,
  readonly,
  min = 0,
  max = 480,
  step = 5,
  t: givenT,
}) => {
  const id = useId();
  const numericValue =
    typeof value === 'number' && !Number.isNaN(value) ? value : 0;
  const isPreset = (DURATION_PRESETS as readonly number[]).includes(
    numericValue
  );
  // why: a value that is not a preset (a record loaded later) shows the slider by itself
  const [customChosen, setCustomChosen] = useState(false);
  const showCustom = customChosen || (!isPreset && numericValue > 0);

  const { t: crudT } = useTranslation('crud');
  const t = givenT ?? crudT;
  const presets = DURATION_PRESETS.map((minutes) => ({
    minutes,
    label: t(PRESET_I18N_KEYS[minutes]),
    selected: !showCustom && numericValue === minutes,
  }));
  const customLabel = t('crud:duration.custom');

  if (readonly) {
    return (
      <Stack gap="tight">
        <Label required={required} style={LABEL_STYLE}>
          {label}
        </Label>
        <Stack direction="row" gap="tight" align="center">
          <Clock size={18} style={READONLY_STYLE} aria-hidden />
          <span style={READONLY_STYLE}>
            {formatFieldText(numericValue, DURATION_FIELD, t)}
          </span>
        </Stack>
        <FieldMessage
          id={`${id}-message`}
          error={error}
          helperText={helperText}
        />
      </Stack>
    );
  }

  return (
    <Stack>
      <Label required={required} style={LABEL_STYLE}>
        {label}
      </Label>

      <Stack direction="row" gap="tight" align="center" style={CHIPS_STYLE}>
        {presets.map(({ minutes, label: chipLabel, selected }) => (
          <Button
            key={minutes}
            type="button"
            variant={selected ? 'primary' : 'outline'}
            disabled={disabled}
            onClick={() => {
              setCustomChosen(false);
              onChange(minutes);
            }}
            aria-pressed={selected}
            aria-label={chipLabel}
          >
            <Clock size={14} style={CHIP_ICON_STYLE} aria-hidden />
            {chipLabel}
          </Button>
        ))}
        <Button
          type="button"
          variant={showCustom ? 'primary' : 'outline'}
          disabled={disabled}
          onClick={() => {
            setCustomChosen(true);
            if (numericValue === 0) onChange(CUSTOM_START_MINUTES);
          }}
          aria-pressed={showCustom}
          aria-label={customLabel}
        >
          {customLabel}
        </Button>
      </Stack>

      {showCustom && (
        <Stack gap="tight" style={SLIDER_STYLE}>
          <Slider
            {...fieldMessageAria({ id: `${id}-message`, error, helperText })}
            value={[numericValue]}
            onValueChange={([v]) => {
              // why: dragging onto a preset value must not hide the slider
              setCustomChosen(true);
              onChange(Math.max(min, Math.min(max, v ?? 0)));
            }}
            min={min}
            max={max}
            step={step}
            showValue
            disabled={disabled}
            aria-label={label}
          />
        </Stack>
      )}

      <FieldMessage
        id={`${id}-message`}
        error={error}
        helperText={helperText}
      />
    </Stack>
  );
};

export default DurationFieldComponent;
