/**
 * @fileoverview Standalone filter matching utility
 * @description Pure function to check if an item value matches a filter value.
 * Extracted from EntityFilters.tsx for reuse in hooks and non-React contexts.
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { isCalendarDate } from '@donotdev/core';
import type { FieldFilterConfig } from '@donotdev/core';

import { getFilterType } from '../fieldTypeRegistry';

/** Filter types whose values are option codes or ids: matched exactly, any-of. */
export const OPTION_FILTER_TYPES: ReadonlySet<string> = new Set([
  'select',
  'multiselect',
  'reference',
]);

/** The stored values of an option field: each item of an array, else the value; empty ones left out. */
export function storedOptionsOf(value: unknown): string[] {
  return [value]
    .flat()
    .filter((item) => item !== null && item !== undefined && item !== '')
    .map(String);
}

/**
 * Whether stored options stand for every option of their field: the field has a `wildcard`
 * and they hold it, or nothing is stored (not filled in restricts nothing).
 */
export function coversEveryOption(
  stored: readonly string[],
  wildcard: string | undefined
): boolean {
  return (
    wildcard !== undefined && (stored.length === 0 || stored.includes(wildcard))
  );
}

/**
 * Whether a select / multiselect / reference value matches the selected options:
 * exact (case-sensitive) equality; an array value matches when any of its items is
 * selected; with a `wildcard`, {@link coversEveryOption} matches any selection.
 */
function matchesOptions(
  itemValue: unknown,
  selected: readonly unknown[],
  wildcard: string | undefined
): boolean {
  const values = storedOptionsOf(itemValue);
  if (coversEveryOption(values, wildcard)) return true;
  const wanted = new Set(selected.map(String));
  return values.some((value) => wanted.has(value));
}

/** Range field types whose value is a day or an instant; the other range types hold numbers. */
const DATE_TYPES = new Set([
  'date',
  'datetime-local',
  'timestamp',
  'month',
  'week',
]);

/**
 * How a `range` field type compares: `date` (a day, an instant, the first day of a month
 * or ISO week), `time` (`HH:mm`), else `number` (a price by its amount).
 */
export function rangeKindOf(fieldType: string): 'date' | 'time' | 'number' {
  if (fieldType === 'time') return 'time';
  return DATE_TYPES.has(fieldType) ? 'date' : 'number';
}

/** The number a number, year or price (its `amount`) field holds; NaN when none. */
export function numericValueOf(value: unknown): number {
  return Number(
    typeof value === 'object' && value !== null
      ? (value as { amount?: number }).amount
      : value
  );
}

const DAY_MS = 86_400_000;
const ISO_WEEK = /^(\d{4})-W(\d{2})$/;

/** A stored date value in ms (an ISO week: its Monday); NaN when it is not one. */
function instantOf(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return NaN;
  const week = ISO_WEEK.exec(value);
  if (!week) return new Date(value).getTime();
  const january4 = Date.UTC(Number(week[1]), 0, 4);
  const weekday = (new Date(january4).getUTCDay() + 6) % 7;
  return january4 + ((Number(week[2]) - 1) * 7 - weekday) * DAY_MS;
}

/** The `YYYY-MM-DDTHH:mm…` text (UTC) of a stored date value; `''` when it is not one. */
function isoOf(value: unknown): string {
  const date = new Date(instantOf(value));
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

type DayAndTime = { date: string; time?: string };
type Bound = string | DayAndTime | undefined;

/** Whether a range bound is set. */
const isSet = (bound: Bound): bound is string | DayAndTime =>
  !!(typeof bound === 'object' ? bound.date : bound);

/** A date range bound in ms; a day without a time ends at its last millisecond as `max`. */
function dateBound(bound: string | DayAndTime, isMax: boolean): number {
  if (typeof bound === 'string') {
    const start = new Date(bound).getTime();
    return isMax && isCalendarDate(bound) ? start + DAY_MS - 1 : start;
  }
  const time = bound.time
    ? `${bound.time}:00`
    : isMax
      ? '23:59:59'
      : '00:00:00';
  return new Date(`${bound.date}T${time}`).getTime();
}

/** Whether a value of a `range` field lies within the set bounds, both included. */
function matchesRange(
  itemValue: unknown,
  { min, max }: { min?: Bound; max?: Bound },
  fieldType: string
): boolean {
  const kind = rangeKindOf(fieldType);
  if (kind !== 'date' && typeof min === 'object') return false;
  if (!isSet(min) && !isSet(max)) return true;
  if (itemValue === null || itemValue === undefined) return !isSet(min);

  if (kind === 'time') {
    const time = String(itemValue).slice(0, 5);
    return (!isSet(min) || time >= min) && (!isSet(max) || time <= max);
  }
  const value =
    kind === 'date' ? instantOf(itemValue) : numericValueOf(itemValue);
  if (Number.isNaN(value)) return false;
  const limit = (bound: string | DayAndTime, isMax: boolean) =>
    kind === 'date' ? dateBound(bound, isMax) : Number(bound);
  return (
    (!isSet(min) || value >= limit(min, false)) &&
    (!isSet(max) || value <= limit(max, true))
  );
}

/**
 * Pure filter matching utility — checks if an item value matches a filter value.
 *
 * Matching by the field type's filter type (`getFilterType`):
 * - `text`: case-insensitive substring; `address`: substring of `formatted_address`
 * - `select`, `multiselect`, `reference` (option codes, ids): exact, case-sensitive
 *   equality. An array item value (multiselect) matches when any of its items is
 *   selected; an array filter value selects any of its values (any-of). A value
 *   holding `filter.wildcard`, or empty on a field that has one, matches any selection.
 * - `range` (number, price amount, date, time): min/max, both included (a `max` day up to
 *   its end; a month or week by its first day); `rating`: minimum
 *
 * Null/undefined handling for range filters:
 * - MIN only → exclude null/undefined
 * - MAX only → include null/undefined
 * - MIN + MAX → exclude null/undefined
 *
 * @param itemValue - The item's field value to test
 * @param filterValue - The filter criterion (string, range, date, array)
 * @param fieldType - Entity field type (e.g. 'text', 'number', 'date', 'price')
 * @param filterConfig - The field's `filter` config (`wildcard`); `applyFilters` passes it
 * @returns true if item passes the filter
 *
 * @example
 * ```typescript
 * import { matchesFilter } from '@donotdev/crud';
 *
 * matchesFilter('hello world', 'hello', 'text'); // true (contains)
 * matchesFilter(42, { min: '10', max: '50' }, 'number'); // true (in range)
 * matchesFilter(null, { min: '10' }, 'number'); // false (null excluded)
 * matchesFilter('toner_pad', 'toner', 'select'); // false (exact)
 * matchesFilter(['dry', 'oily'], ['oily', 'normal'], 'multiselect'); // true (any-of)
 * matchesFilter(['all'], 'dry', 'multiselect', { wildcard: 'all' }); // true
 * matchesFilter(null, 'dry', 'multiselect', { wildcard: 'all' }); // true (not filled in)
 * ```
 */
export function matchesFilter(
  itemValue: unknown,

  filterValue:
    | string
    | { min?: string; max?: string }
    | string[]
    | { date: string; time?: string }
    | {
        min?: { date: string; time?: string };
        max?: { date: string; time?: string };
      }
    | { date: string; time?: string }[],

  fieldType: string,

  filterConfig?: FieldFilterConfig
): boolean {
  if (!filterValue) return true;

  const wildcard = filterConfig?.wildcard;

  const filterType = getFilterType(fieldType);
  const isOption = !!filterType && OPTION_FILTER_TYPES.has(filterType);
  const isDate = filterType === 'range' && rangeKindOf(fieldType) === 'date';

  if (Array.isArray(filterValue)) {
    if (filterValue.length === 0) return true;
    if (isOption) return matchesOptions(itemValue, filterValue, wildcard);
    const day = isoOf(itemValue).slice(0, 10);
    return filterValue.some((wanted) => {
      if (typeof wanted === 'object') return day !== '' && day === wanted.date;
      return isDate ? day === wanted : String(itemValue) === wanted;
    });
  }

  if (
    typeof filterValue === 'object' &&
    'date' in filterValue &&
    !('min' in filterValue)
  ) {
    if (!isDate) return false;
    const { date, time } = filterValue;
    if (!date) return true;
    const iso = isoOf(itemValue);
    const hasTime = fieldType === 'datetime-local' || fieldType === 'timestamp';
    return (
      iso.slice(0, 10) === date &&
      (!hasTime || !time || iso.slice(11, 16) === time)
    );
  }

  if (!filterType) {
    if (process.env.NODE_ENV === 'development') {
      console.warn(
        `[dndev] matchesFilter: field type "${fieldType}" not registered. Skipping filter.`
      );
    }
    return true;
  }

  if (
    filterType === 'range' &&
    typeof filterValue === 'object' &&
    !('date' in filterValue)
  ) {
    return matchesRange(itemValue, filterValue, fieldType);
  }

  if (isOption) return matchesOptions(itemValue, [filterValue], wildcard);

  if (itemValue === null || itemValue === undefined) return false;

  if (filterType === 'rating' && typeof filterValue === 'string') {
    return Number(itemValue) >= Number(filterValue);
  }

  if (filterType === 'address') {
    if (typeof itemValue !== 'object' || !('formatted_address' in itemValue)) {
      return false;
    }
    itemValue = itemValue.formatted_address;
  }
  return String(itemValue)
    .toLowerCase()
    .includes(String(filterValue).toLowerCase());
}
