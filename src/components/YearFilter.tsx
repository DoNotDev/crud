'use client';

/**
 * @fileoverview YearFilter Component
 * @description Year range filter using RangeInput with numeric bounds.
 *
 * @version 0.3.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { RangeInput } from '@donotdev/components';

export type YearFilterValue = { min?: string; max?: string };

export interface YearFilterProps {
  /** Field label */
  label: string;
  /** Current filter value */
  value?: YearFilterValue;
  /** Callback when filter value changes */
  onChange: (value: YearFilterValue | undefined) => void;
  /** Translation function for CRUD namespace */
  tCrud: (key: string, opts?: { defaultValue?: string }) => string;
  /** Minimum year (from entity validation.min) */
  minYear?: number;
  /** Maximum year (from entity validation.max) */
  maxYear?: number;
}

/**
 * YearFilter - Year range filter backed by RangeInput (type="number").
 * Matches every other numeric range filter in the framework.
 */
export function YearFilter({
  label,
  value,
  onChange,
  tCrud,
  minYear = 1900,
  maxYear = new Date().getFullYear() + 10,
}: YearFilterProps) {
  const current = value ?? { min: '', max: '' };

  return (
    <RangeInput
      type="number"
      label={label}
      min={minYear}
      max={maxYear}
      minPlaceholder={tCrud('filter.min')}
      maxPlaceholder={tCrud('filter.max')}
      minValue={current.min || ''}
      maxValue={current.max || ''}
      onChange={(min, max) => {
        const from = min.slice(0, 4);
        const to = max.slice(0, 4);
        onChange(from || to ? { min: from, max: to } : undefined);
      }}
      onClear={() => onChange(undefined)}
    />
  );
}
