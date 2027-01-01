'use client';

/**
 * @fileoverview DateFilter Component
 * @description Simple date filter component using open-ended From/To range
 * Supports date field types (date, week, month) - date only, no time
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { X } from 'lucide-react';
import { useState } from 'react';

import {
  Button,
  FloatingLabel,
  LazyCalendar,
  preloadCalendar,
  Sheet,
  Text,
  useIdlePreloadCalendar,
} from '@donotdev/components';
import { formatDate } from '@donotdev/core';

export type DateFilterValue = { min?: string; max?: string };

export interface DateFilterProps {
  /** Field label */
  label: string;
  /** Current filter value (range format: { min?: string; max?: string }) */
  value?: DateFilterValue;
  /** Callback when filter value changes */
  onChange: (value: DateFilterValue | undefined) => void;
  /** Translation function for CRUD namespace */
  tCrud: (key: string, opts?: { defaultValue?: string }) => string;
  /** Current locale for date formatting */
  locale?: string;
}

/** A Date's local calendar day (`YYYY-MM-DD`). */
const localDay = (date: Date): string =>
  [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');

/** The local calendar day `offset` days from today. */
const dayFromToday = (offset: number): string => {
  const now = new Date();
  return localDay(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
  );
};

/** The local calendar day number `day` of the month `monthOffset` months from now (0: the last of the month before). */
const dayOfMonth = (monthOffset: number, day: number): string => {
  const now = new Date();
  return localDay(
    new Date(now.getFullYear(), now.getMonth() + monthOffset, day)
  );
};

/** Shortcuts of each end of the range (`crud:filter.<key>`). */
const PRESETS = {
  start: [
    ['today', () => dayFromToday(0)],
    ['yesterday', () => dayFromToday(-1)],
    ['last7Days', () => dayFromToday(-7)],
    ['last30Days', () => dayFromToday(-30)],
    ['thisMonthStart', () => dayOfMonth(0, 1)],
  ],
  end: [
    ['today', () => dayFromToday(0)],
    ['tomorrow', () => dayFromToday(1)],
    ['next7Days', () => dayFromToday(7)],
    ['next30Days', () => dayFromToday(30)],
    ['thisMonthEnd', () => dayOfMonth(1, 0)],
  ],
} as const;

const SHEET_STYLE = {
  padding: 'var(--gap-md)',
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--gap-md)',
} as const;

const PRESETS_STYLE = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 'var(--gap-sm)',
} as const;

const TRIGGER_STYLE = {
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  paddingInlineStart: 'var(--gap-md)',
  justifyContent: 'flex-start',
} as const;

/**
 * DateFilter - Simple date filter component
 * Uses open-ended From/To range which covers all use cases:
 * - From only: set min, leave max empty
 * - To only: set max, leave min empty
 * - Between: set both min and max
 * - Exact: set min = max (same date)
 */
export function DateFilter({
  label,
  value,
  onChange,
  tCrud,
  locale = 'en',
}: DateFilterProps) {
  useIdlePreloadCalendar();
  const [activeRange, setActiveRange] = useState<'start' | 'end' | null>(null);

  const min = value?.min ?? '';
  const max = value?.max ?? '';

  const formatDisplayDate = (dateStr: string) => {
    if (!dateStr) return '';
    try {
      return formatDate(dateStr, locale);
    } catch {
      return dateStr;
    }
  };

  const renderBound = (range: 'start' | 'end') => {
    const isMin = range === 'start';
    const day = isMin ? min : max;
    const boundLabel = tCrud(isMin ? 'filter.min' : 'filter.max');
    const selected = day ? new Date(`${day}T00:00:00`) : undefined;
    const pick = (picked: string) => {
      onChange(isMin ? { min: picked, max } : { min, max: picked });
      setActiveRange(null);
    };

    return (
      <Sheet
        trigger={
          <Button
            variant="ghost"
            onPointerEnter={preloadCalendar}
            onFocus={preloadCalendar}
            onClick={() => setActiveRange(range)}
            style={TRIGGER_STYLE}
          >
            {day ? (
              formatDisplayDate(day)
            ) : (
              <Text as="span" level="small" variant="muted">
                {boundLabel}
              </Text>
            )}
          </Button>
        }
        title={`${label} - ${boundLabel}`}
        open={activeRange === range}
        onOpenChange={(isOpen) => setActiveRange(isOpen ? range : null)}
      >
        <div style={SHEET_STYLE}>
          <div style={PRESETS_STYLE}>
            {PRESETS[range].map(([preset, dayOf]) => (
              <Button
                key={preset}
                variant="outline"
                onClick={() => pick(dayOf())}
              >
                {tCrud(`filter.${preset}`)}
              </Button>
            ))}
          </div>

          <LazyCalendar
            selected={selected}
            mode="single"
            onSelect={(date) => {
              if (date) pick(localDay(date));
            }}
            defaultMonth={selected ?? new Date()}
          />

          <Button variant="ghost" display="compact" onClick={() => pick('')}>
            {tCrud('filter.clear')}
          </Button>
        </div>
      </Sheet>
    );
  };

  const range = (
    <div className="dndev-range-input">
      {renderBound('start')}
      <Text
        level="small"
        variant="muted"
        className="dndev-range-input-separator"
      >
        –
      </Text>
      {renderBound('end')}
      <button
        type="button"
        className="dndev-inline-action-btn"
        onClick={() => onChange(undefined)}
        disabled={!min && !max}
        aria-label={tCrud('filter.clear')}
      >
        <X />
      </button>
    </div>
  );

  return label ? <FloatingLabel label={label}>{range}</FloatingLabel> : range;
}
