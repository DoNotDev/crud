'use client';

/**

 * @fileoverview Entity Filters Component

 * @description Standalone, reusable component for auto-generating entity filters.

 * Features: Auto-generates filters based on entity field types (string, number, date).

 *

 * @todo Server-side filtering: Currently only handles client-side filtering.

 * When server-side pagination is needed, we'll need:

 * - "Apply Filters" button to send filters to server

 * - "Clear Filters" to reset

 * - Draft state (filters don't apply until "Apply" is clicked)

 * - Update useCrudList to accept filters in options

 * - Update backend query to handle filter parameters

 *

 * @version 0.1.0

 * @since 0.0.1

 * @author AMBROISE PARK Consulting

 */

import { ArrowUpDown, ListFilter, Search } from 'lucide-react';
import { useMemo, useState, useRef, useEffect } from 'react';

import {
  Button,
  Combobox,
  DropdownMenu,
  FloatingLabel,
  Grid,
  Input,
  Rating,
  RangeInput,
  ScrollArea,
  Select,
  Sheet,
  Slider,
  Stack,
  Tag,
  Text,
} from '@donotdev/components';
import type { GridCols } from '@donotdev/components';
import type { AnyEntity, Caller, EntityField } from '@donotdev/core';
import { useTranslation, isFieldVisible, labelOrder } from '@donotdev/core';

import { DateFilter } from './DateFilter';
import { YearFilter } from './YearFilter';
import { getFilterType, isFilterable } from '../fieldTypeRegistry';
import { translateFieldLabel, translateLabel } from '../forms/utils';
import { useCallerOption } from '../hooks/useCallerOption';
import { useCrudFilters } from '../hooks/useCrudFilters';
import { useCrudSort } from '../hooks/useCrudSort';
import { useReferenceResolver } from '../hooks/useReferenceResolver';
import type { CrudExtraSort, CrudSortChoice, FilterState } from '../types';
import { useCrudCardList } from '../useCrudCardList';
import { matchesFieldFilter } from '../utils/clientListProcessing';
import { getSortOptions, sortOptionId } from '../utils/entitySortOptions';
import {
  coversEveryOption,
  numericValueOf,
  OPTION_FILTER_TYPES,
  rangeKindOf,
  storedOptionsOf,
} from '../utils/matchesFilter';

export { matchesFilter } from '../utils/matchesFilter';

/** Narrowest inline filter column: labels and values stay readable. */
const FILTER_TRACK_MIN = '14rem';

/** As many columns of at least {@link FILTER_TRACK_MIN} as fit, at most 2 (mobile, tablet). */
const FILTER_COLS_UP_TO_2 = `repeat(auto-fit, minmax(max(min(100%, ${FILTER_TRACK_MIN}), calc((100% - var(--gap-md)) / 2)), 1fr))`;

/** As many columns of at least {@link FILTER_TRACK_MIN} as fit (laptop, desktop). */
const FILTER_COLS_ALL = `repeat(auto-fit, minmax(min(100%, ${FILTER_TRACK_MIN}), 1fr))`;

/**
 * Inline filter columns: sized by the panel's width, so a select never gets
 * narrower than 14rem whatever the viewport and the sidebar take; `auto-fit`
 * collapses empty columns so the filters fill the row. Every filter, ranges
 * included (min–max side by side), takes one cell: no holes in the grid.
 */
const INLINE_FILTER_COLS: GridCols = [
  FILTER_COLS_UP_TO_2,
  FILTER_COLS_UP_TO_2,
  FILTER_COLS_ALL,
  FILTER_COLS_ALL,
];

/** One grid cell per filter. Module-level: no style object per render. */
const FILTER_CELL_STYLE = { gridColumn: 'span 1', gridRow: 'span 1' } as const;

/**
 * ON PURPOSE (owner order 2026-11-26), do not "fix": no extra row, no extra gap, no
 * in-flow height. The layout is [filters] gap [results], with the count inside that gap.
 * Inline count: a zero-height row after the filters, so the count takes no space of its
 * own and its line sits in the gap the page puts between the filters and the results
 * (`--gap-lg` between Sections: 32px at 390px, a small text line ~18px). Offset half a
 * `--gap-sm` below the filters, out of the flow. Module-level: no style object per render.
 *
 * KNOWN LIMITATION (owner 2026-11-28): needs a clean solution, deferred. This only fits
 * when the parent is block flow with a gap of at least ~23px after the filters (a
 * top-level Section, as in the shop catalogue). In a flex Stack, the zero-height row is
 * its own flex item and gets a gap on both sides, so the line overflows into the next
 * item and is cut off (seen in shopkb admin: ProductGrid, ProductPicker,
 * AddProductsDialog).
 */
const COUNT_IN_GAP_STYLE = {
  blockSize: 0,
  position: 'relative',
  insetBlockStart: 'calc(var(--gap-sm) / 2)',
} as const;

/** Nothing to clear: the button keeps its place, not visible, focusable or announced. */
const RESERVED_STYLE = { visibility: 'hidden' } as const;

/** Debounce of typed filters (contains text, min / max) before they apply. */
const TYPED_FILTER_DELAY_MS = 250;

/** At most this many choices of a field without declared options (references, free values). */
const MAX_UNDECLARED_OPTIONS = 100;

/** A range filter without bounds. */
const NO_RANGE: { min?: string; max?: string } = {};

/** `drafts` without the draft of one field. */
const withoutDraft = <V,>(
  drafts: Record<string, V>,
  fieldName: string
): Record<string, V> => {
  const { [fieldName]: _, ...others } = drafts;
  return others;
};

/** Rows per stored option of a field, and those standing for every option. */
type OptionCounts = { byValue: Map<string, number>; everyOption: number };

/** Option `{ value, label }` of a select / multiselect field (`validation.options`). */
type FieldOption = { value: string; label: string };

/** The field's declared options (`validation.options`, array or function). */
function declaredOptionsOf(fieldConfig: EntityField): FieldOption[] {
  const validation = fieldConfig.validation as
    | {
        options?:
          | ReadonlyArray<FieldOption | string>
          | (() => ReadonlyArray<FieldOption | string>);
      }
    | undefined;
  const raw =
    typeof validation?.options === 'function'
      ? validation.options()
      : (validation?.options ?? []);
  return raw.map((opt) =>
    typeof opt === 'string' ? { value: opt, label: opt } : opt
  );
}

/** Props for {@link EntityFilters}, auto-generates filter UI based on entity field types. */
export interface EntityFiltersProps<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- why: interface-typed records have no implicit index signature; Record<string, unknown> would reject them
  T extends Record<string, any> & { id: string } = Record<string, any> & {
    id: string;
  },
> {
  /** The entity definition */
  entity: AnyEntity;

  /** Optional: Specific fields to show filters for (defaults to all entity fields) */
  fieldsToFilter?: string[];

  /** Layout variant: 'inline' (multi-column grid) or 'sidebar' (single column stack) */
  variant?: 'inline' | 'sidebar';

  /**
   * Override grid columns. Default for inline: as many columns of at least 14rem
   * as the container fits (the filter panel's own width, not the viewport), at most
   * 2 below laptop; 1 for sidebar. Inline, the clear button sits beside the filters
   * when they all fit on one row, else on its own full-width line below.
   */
  cols?: GridCols;

  /** Optional: Data array to extract unique values and min/max from (if not provided, fetches automatically) */
  data?: T[];
  /**
   * Who filters (`useCaller()` in `@donotdev/ui`); default: a guest. Fields whose
   * visibility does not admit them on any row (role, tier rules) are not offered.
   * @since 0.5.0
   */
  caller?: Caller;
  /**
   * Key of the filter state in CrudStore (read it with `useCrudFilters({ collection: filterKey })`).
   * Default: the entity's collection, shared with the lists of that collection.
   * Give a separate key to filters that must not affect them (e.g. a picker dialog).
   * @since 0.2.5
   */
  filterKey?: string;
  /**
   * Sync the filter state with the URL (`f_<field>` params). Default: on for the
   * entity's collection key, off with a `filterKey` (see `useCrudFilters` `urlSync`).
   * @since 0.3.0
   */
  urlSync?: boolean;
  /**
   * Hide the count of items matching the active filters (`filters.count`, pluralised),
   * shown under the filters by default. Inline, it takes no height: it sits in the gap
   * the page leaves between the filters and the results. In the sidebar, it ends the panel. The count applies the filter state to the
   * `data` prop (or the auto-fetched items) with `applyFilters`.
   * @default false
   */
  hideCount?: boolean;
  /**
   * Hide the sort select. By default the bar ends with one: "Newest" (the framework
   * creation timestamp, newest first), the name field A to Z / Z to A, ascending /
   * descending for each of the entity's `sortFields`, and the entity's `defaultSort`.
   * It starts on the default sort: `entity.defaultSort`, else newest first, the order
   * the lists apply from the first render.
   * The choice lives in CrudStore beside the filters (same `filterKey`): `useCrudCardList`
   * and `useCrudList` apply it (database `orderBy`, so `createdAt` works for roles that
   * do not read it); for a list you fetch yourself read `useCrudSort`. Set it with
   * `barSort: false` on the list of a bar over a list that sorts itself (column sort of
   * a table) or applies no sort (picker, dialog).
   * @default false
   * @since 0.3.11
   */
  hideSort?: boolean;
  /**
   * Sorts the app computes itself, after the entity's (e.g. a price that lives in another
   * table: "Price, low to high"). Each is a `{ field, direction }` the store keeps like the
   * others, on a `field` that is not an entity field, with its translated `label`. The list
   * hooks never send such a sort to the database: the app reads it (`useCrudSort`) and orders
   * its loaded list. Owner 2026-12-01 (catalogue price sorts).
   */
  extraSorts?: readonly CrudExtraSort[];
  /**
   * Inline variant only. Below tablet (768px), the filter fields fold into one
   * "Filters" button (active filter count as its badge) that opens them in a Sheet, with
   * a "Sort" dropdown beside it, so the results start right under them. CSS-driven (no JS breakpoint): the server HTML
   * already has the final layout. With a single filter field, nothing folds.
   * @default false
   * @since 0.3.10
   */
  collapseOnPhone?: boolean;
}

/**

 * Entity Filters Component - Auto-generates filter UI based on entity field types

 *

 * Features:

 * - Select/radio/multiselect/reference fields: multi-select Combobox (exact match,
 *   OR within the field; reference options labelled like list cells; a field's
 *   `filter.wildcard` value is never offered; a row holding it, or empty, matches every option)
 * - Text / address fields: a "contains" text input (case-insensitive substring),
 *   applied 250ms after typing stops

 * - Number fields: Min/Max inputs + Slider, in one cell

 * - Date fields: From/To date pickers + shortcuts, in one cell

 * - Rating fields: stars under the same floating label as every other filter

 * - Clear individual filters (chips "Field: option", the separator localised by
 *   `crud:filters.chip`), or all of them with the "Clear all filters" link before the chips
 * - `collapseOnPhone`: below tablet, one "Filters" button opening the fields in a Sheet
 * - The number of items matching the active filters under the filters (`hideCount` turns it off)
 * - A sort select ending the filters (`hideSort` turns it off; `useCrudSort`, `entity.sortFields`)
 * - URL sync of the entity collection's state (`urlSync`, CRUD.md "Filters")
 */
export function EntityFilters<
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- why: interface-typed records have no implicit index signature; Record<string, unknown> would reject them
  T extends Record<string, any> & { id: string } = Record<string, any> & {
    id: string;
  },
>({
  entity,
  data: dataProp,
  fieldsToFilter,
  variant = 'inline',
  cols,
  caller: callerProp,
  filterKey,
  urlSync,
  hideCount = false,
  hideSort = false,
  extraSorts = [],
  collapseOnPhone = false,
}: EntityFiltersProps<T>) {
  const isSidebar = variant === 'sidebar';
  const caller = useCallerOption(callerProp);

  const { t: tCrud, i18n } = useTranslation('crud');

  const { t, language } = useTranslation([entity.namespace, 'crud']);

  const locale = i18n?.language || 'en';

  const { data: fetchedData } = useCrudCardList(entity, {
    enabled: !dataProp,
  });
  // why: fetched items are untyped entity records; T is the caller-declared row shape (useCrudCardList returns items with id)
  const data = (dataProp ?? (fetchedData?.items || [])) as T[];

  const { filters, setFilters } = useCrudFilters({
    collection: filterKey ?? entity.collection,
    urlSync,
    entity,
  });

  const { sort: sortChoice, setSort } = useCrudSort({
    collection: filterKey ?? entity.collection,
    entity,
  });

  const [draftRanges, setDraftRanges] = useState<
    Record<string, { min: string; max: string }>
  >({});
  const [sliderDrafts, setSliderDrafts] = useState<
    Record<string, [number, number]>
  >({});
  const [draftTexts, setDraftTexts] = useState<Record<string, string>>({});
  const typedTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const applyAfterTyping = (fieldName: string, apply: () => void) => {
    clearTimeout(typedTimers.current[fieldName]);
    typedTimers.current[fieldName] = setTimeout(apply, TYPED_FILTER_DELAY_MS);
  };
  const cancelTyping = (fieldName: string) => {
    clearTimeout(typedTimers.current[fieldName]);
    delete typedTimers.current[fieldName];
  };

  useEffect(
    () => () => Object.values(typedTimers.current).forEach(clearTimeout),
    []
  );

  const latestFilters = useRef(filters);
  useEffect(() => {
    latestFilters.current = filters;
  }, [filters]);

  const handleFilterChange = (
    fieldName: string,
    value: FilterState[string] | undefined
  ) => {
    const { [fieldName]: _, ...others } = latestFilters.current;
    const isEmpty =
      !value ||
      (typeof value === 'object' &&
        (Array.isArray(value) ? value.length === 0 : !value.min && !value.max));
    setFilters(isEmpty ? others : { ...others, [fieldName]: value });
  };

  const handleTextInputChange = (fieldName: string, text: string) => {
    setDraftTexts((prev) => ({ ...prev, [fieldName]: text }));
    applyAfterTyping(fieldName, () =>
      applyNow(fieldName, text.trim() === '' ? undefined : text)
    );
  };

  const handleRangeInputChange = (
    fieldName: string,
    min: string,
    max: string
  ) => {
    setDraftRanges((prev) => ({ ...prev, [fieldName]: { min, max } }));
    applyAfterTyping(fieldName, () => applyNow(fieldName, { min, max }));
  };

  /** Apply a filter at once: what was being typed or dragged gives way to it. */
  const applyNow = (
    fieldName: string,
    value: FilterState[string] | undefined
  ) => {
    cancelTyping(fieldName);
    setDraftRanges((prev) => withoutDraft(prev, fieldName));
    setSliderDrafts((prev) => withoutDraft(prev, fieldName));
    setDraftTexts((prev) => withoutDraft(prev, fieldName));
    handleFilterChange(fieldName, value);
  };

  const fieldsToShow = useMemo(() => {
    const candidateFields =
      fieldsToFilter && fieldsToFilter.length > 0
        ? fieldsToFilter
        : entity.listFields || Object.keys(entity.fields);

    return candidateFields.filter((fieldName) => {
      const fieldConfig = entity.fields[fieldName];
      return (
        !!fieldConfig &&
        isFilterable(fieldConfig.type || 'text') &&
        isFieldVisible(fieldConfig.visibility, caller)
      );
    });
  }, [fieldsToFilter, entity.listFields, entity.fields, caller]);

  const hasReferenceFilter = fieldsToShow.some(
    (fieldName) =>
      getFilterType(entity.fields[fieldName]?.type || 'text') === 'reference'
  );
  const referenceData = useReferenceResolver(entity, hasReferenceFilter);

  /**
   * Display label of a stored filter value: the translated option label (select,
   * multiselect), the referenced document's label (reference, raw id until resolved
   * or when the document is unknown, as in list cells), else the value.
   */
  const optionLabel = (fieldConfig: EntityField, value: string): string => {
    if (getFilterType(fieldConfig.type || 'text') === 'reference') {
      const collection = fieldConfig.validation?.reference;
      return (
        (typeof collection === 'string'
          ? referenceData[collection]?.[value]
          : undefined) ?? value
      );
    }
    const option = declaredOptionsOf(fieldConfig).find(
      (opt) => opt.value === value
    );
    return option ? translateLabel(option.label, t) : value;
  };

  /**
   * One pass over the rows: how many match every filter, and per option field, its options
   * counted over the rows matching the other filters.
   */
  const { matchingCount, optionCounts } = useMemo(() => {
    const counts: Record<string, OptionCounts> = {};
    for (const fieldName of fieldsToShow) {
      const filterType = getFilterType(
        entity.fields[fieldName]?.type || 'text'
      );
      if (filterType && OPTION_FILTER_TYPES.has(filterType)) {
        counts[fieldName] = { byValue: new Map(), everyOption: 0 };
      }
    }
    const optionFields = Object.keys(counts);
    const active = Object.entries(filters);
    let matching = 0;

    for (const item of data) {
      const refusing: string[] = [];
      for (const [fieldName, value] of active) {
        if (matchesFieldFilter(item, fieldName, value, entity)) continue;
        if (refusing.push(fieldName) > 1) break;
      }
      if (refusing.length > 1) continue;
      if (refusing.length === 0) matching += 1;

      for (const fieldName of refusing.length === 0 ? optionFields : refusing) {
        const count = counts[fieldName];
        if (!count) continue;
        const stored = storedOptionsOf(item[fieldName]);
        if (
          coversEveryOption(stored, entity.fields[fieldName]?.filter?.wildcard)
        ) {
          count.everyOption += 1;
          continue;
        }
        for (const value of new Set(stored)) {
          count.byValue.set(value, (count.byValue.get(value) ?? 0) + 1);
        }
      }
    }
    return { matchingCount: matching, optionCounts: counts };
  }, [data, filters, entity, fieldsToShow]);

  /** Lowest and highest value in the data, per number, price and year field. */
  const numberBounds = useMemo(() => {
    const bounds: Record<string, { min: number; max: number }> = {};
    for (const fieldName of fieldsToShow) {
      const fieldType = entity.fields[fieldName]?.type || 'text';
      if (
        getFilterType(fieldType) !== 'range' ||
        rangeKindOf(fieldType) !== 'number'
      ) {
        continue;
      }
      let min = Infinity;
      let max = -Infinity;
      for (const item of data) {
        const stored: unknown = item[fieldName];
        if (stored === null || stored === undefined || stored === '') continue;
        const value = numericValueOf(stored);
        if (value < min) min = value;
        if (value > max) max = value;
      }
      if (min <= max) bounds[fieldName] = { min, max };
    }
    return bounds;
  }, [data, entity.fields, fieldsToShow]);

  const handleClearFilters = () => {
    Object.keys(typedTimers.current).forEach(cancelTyping);
    setDraftTexts({});
    setDraftRanges({});
    setSliderDrafts({});
    setFilters({});
  };

  const compareLabels = labelOrder(language);

  /** The choices of an option field with their counts; declared ones without a row end the list, disabled. */
  const optionsFor = (fieldName: string, fieldConfig: EntityField) => {
    const wildcard = fieldConfig.filter?.wildcard;
    const { byValue, everyOption } = optionCounts[fieldName] ?? {
      byValue: new Map<string, number>(),
      everyOption: 0,
    };
    const choice = (value: string, label: string) => {
      const count = (byValue.get(value) ?? 0) + everyOption;
      return { value, label, count, disabled: count === 0 };
    };
    const declared = (
      getFilterType(fieldConfig.type || 'text') === 'reference'
        ? []
        : declaredOptionsOf(fieldConfig)
    ).filter((option) => option.value !== wildcard);

    if (declared.length > 0) {
      return declared
        .map((option) => choice(option.value, translateLabel(option.label, t)))
        .sort(
          (a, b) =>
            Number(a.disabled) - Number(b.disabled) ||
            compareLabels(a.label, b.label)
        );
    }
    return [...byValue.keys()]
      .filter((value) => value !== wildcard)
      .map((value) => choice(value, optionLabel(fieldConfig, value)))
      .sort((a, b) => compareLabels(a.label, b.label))
      .slice(0, MAX_UNDECLARED_OPTIONS);
  };

  const renderRange = (
    fieldName: string,
    label: string,
    fieldConfig: EntityField,
    range: { min?: string; max?: string }
  ) => {
    const fieldType = fieldConfig.type || 'text';
    const kind = rangeKindOf(fieldType);

    if (kind === 'date') {
      return (
        <DateFilter
          label={label}
          value={{
            min: range.min?.split('T')[0],
            max: range.max?.split('T')[0],
          }}
          locale={locale}
          onChange={(value) => handleFilterChange(fieldName, value)}
          tCrud={tCrud}
        />
      );
    }

    const shown = draftRanges[fieldName] ?? range;
    const bounds = numberBounds[fieldName];

    if (fieldType === 'year') {
      return (
        <YearFilter
          label={label}
          value={shown}
          onChange={(value) =>
            value
              ? handleRangeInputChange(
                  fieldName,
                  value.min ?? '',
                  value.max ?? ''
                )
              : applyNow(fieldName, undefined)
          }
          tCrud={tCrud}
          minYear={bounds?.min ?? fieldConfig.validation?.min}
          maxYear={bounds?.max ?? fieldConfig.validation?.max}
        />
      );
    }

    const { min, max } = bounds ?? { min: 0, max: 100 };
    const input = (
      <RangeInput
        type={kind}
        label={label}
        minPlaceholder={tCrud('filter.min')}
        maxPlaceholder={tCrud('filter.max')}
        minValue={shown.min ?? ''}
        maxValue={shown.max ?? ''}
        actualMin={kind === 'number' ? min : undefined}
        actualMax={kind === 'number' ? max : undefined}
        onChange={(from, to) => handleRangeInputChange(fieldName, from, to)}
        onClear={() => applyNow(fieldName, undefined)}
      />
    );
    if (kind === 'time') return input;

    return (
      <Stack gap="tight">
        {input}
        <Slider
          key={`${range.min ?? ''}-${range.max ?? ''}`}
          value={
            sliderDrafts[fieldName] ?? [
              range.min ? Number(range.min) : min,
              range.max ? Number(range.max) : max,
            ]
          }
          min={min}
          max={max}
          step={1}
          onValueChange={([from = min, to = max]) =>
            setSliderDrafts((prev) => ({ ...prev, [fieldName]: [from, to] }))
          }
          onValueCommit={([from = min, to = max]) =>
            applyNow(fieldName, { min: String(from), max: String(to) })
          }
        />
      </Stack>
    );
  };

  const renderFilter = (fieldName: string, fieldConfig: EntityField) => {
    const label = translateFieldLabel(fieldName, fieldConfig, t);
    const filterType = getFilterType(fieldConfig.type || 'text');
    const filterValue = filters[fieldName];
    const text = typeof filterValue === 'string' ? filterValue : '';

    if (filterType === 'rating') {
      const current = Number(text);
      return (
        <FloatingLabel label={label}>
          <Rating
            value={current}
            max={fieldConfig.validation?.max ?? 5}
            aria-label={label}
            onChange={(value) =>
              handleFilterChange(
                fieldName,
                value === current ? undefined : String(value)
              )
            }
          />
        </FloatingLabel>
      );
    }

    if (filterType === 'range') {
      const range =
        typeof filterValue === 'object' && !Array.isArray(filterValue)
          ? filterValue
          : rangeKindOf(fieldConfig.type || 'text') === 'date' && text
            ? { min: text, max: text }
            : NO_RANGE;
      return renderRange(fieldName, label, fieldConfig, range);
    }

    if (filterType && OPTION_FILTER_TYPES.has(filterType)) {
      const selected = Array.isArray(filterValue)
        ? filterValue
        : text
          ? [text]
          : [];
      return (
        <Combobox
          label={label}
          value={selected}
          onValueChange={(value) =>
            handleFilterChange(
              fieldName,
              [value]
                .flat()
                .filter((v): v is string => typeof v === 'string' && v !== '')
            )
          }
          options={optionsFor(fieldName, fieldConfig)}
          placeholder={tCrud('filter.placeholder')}
          selectedLabel={tCrud('filters.selected', { count: selected.length })}
          multiple
          clearable
          clearLabel={tCrud('filter.clear')}
        />
      );
    }

    return (
      <Input
        label={label}
        type="search"
        icon={Search}
        value={draftTexts[fieldName] ?? text}
        placeholder={tCrud('filter.contains')}
        onChange={(e) => handleTextInputChange(fieldName, e.target.value)}
      />
    );
  };

  const activeFilterCount = Object.keys(filters).length;

  const renderPill = (
    key: string,
    fieldName: string,
    value: string,
    remove: () => void
  ) => (
    <Tag
      key={key}
      size="sm"
      variant="outline"
      removeLabel={tCrud('form.remove')}
      onRemove={remove}
    >
      {tCrud('filters.chip', {
        label: translateFieldLabel(fieldName, entity.fields[fieldName], t),
        value,
      })}
    </Tag>
  );

  const filterPills = Object.entries(filters).flatMap(([fieldName, value]) => {
    const fieldConfig = entity.fields[fieldName];
    if (!fieldConfig) return [];
    if (Array.isArray(value)) {
      return value.map((option, i) =>
        renderPill(
          `${fieldName}-${i}`,
          fieldName,
          optionLabel(fieldConfig, option),
          () =>
            handleFilterChange(
              fieldName,
              value.filter((_, other) => other !== i)
            )
        )
      );
    }
    const text =
      typeof value === 'string'
        ? optionLabel(fieldConfig, value)
        : [value.min, value.max].filter(Boolean).join(' - ');
    if (!text) return [];
    return [
      renderPill(fieldName, fieldName, text, () =>
        applyNow(fieldName, undefined)
      ),
    ];
  });

  if (fieldsToShow.length === 0) return null;

  const filterCells = fieldsToShow.flatMap((fieldName) => {
    const fieldConfig = entity.fields[fieldName];
    return fieldConfig ? (
      <div key={fieldName} style={FILTER_CELL_STYLE}>
        {renderFilter(fieldName, fieldConfig)}
      </div>
    ) : (
      []
    );
  });

  const sortChoices: { id: string; sort: CrudSortChoice; label: string }[] =
    hideSort
      ? []
      : [
          ...getSortOptions(entity).map((option) => ({
            id: option.id,
            sort: option.sort,
            label:
              option.kind === 'fieldAsc' || option.kind === 'fieldDesc'
                ? tCrud(`filters.sort.${option.kind}`, {
                    field: translateFieldLabel(
                      option.sort.field,
                      entity.fields[option.sort.field],
                      t
                    ),
                  })
                : tCrud(`filters.sort.${option.kind}`),
          })),
          ...extraSorts.map(({ label, field, direction }) => {
            const sort = { field, direction };
            return { id: sortOptionId(sort), sort, label };
          }),
        ];

  const sortSelect = hideSort ? null : (
    <Select
      label={tCrud('filters.sort.label')}
      value={sortOptionId(sortChoice)}
      onValueChange={(id) => {
        const picked = sortChoices.find((choice) => choice.id === id);
        if (picked) setSort(picked.sort);
      }}
      options={sortChoices.map((choice) => ({
        value: choice.id,
        label: choice.label,
      }))}
    />
  );

  const sortMenu = hideSort ? null : (
    <DropdownMenu
      contentAlign="end"
      trigger={
        <Button
          variant="outline"
          icon={ArrowUpDown}
          aria-label={tCrud('filters.sort.label')}
        >
          {tCrud('filters.sort.button')}
        </Button>
      }
      items={sortChoices.map((choice) => ({
        label: choice.label,
        checked: choice.id === sortOptionId(sortChoice),
        onClick: () => setSort(choice.sort),
      }))}
    />
  );

  const countText = hideCount ? null : (
    <Text level="small" variant="muted">
      {tCrud('filters.count', { count: matchingCount })}
    </Text>
  );

  const renderContent = (gridCols: GridCols, withSort: boolean) => (
    <Stack direction="column" gap="tight">
      <Stack direction="row" gap="tight" align="center" wrap="wrap">
        <Button
          variant="link"
          onClick={handleClearFilters}
          style={filterPills.length > 0 ? undefined : RESERVED_STYLE}
        >
          {tCrud('filter.clearAll')}
        </Button>
        {filterPills}
      </Stack>

      <Grid cols={gridCols}>
        {filterCells}
        {withSort && sortSelect && (
          <div style={FILTER_CELL_STYLE}>{sortSelect}</div>
        )}
      </Grid>

      {isSidebar && countText}
    </Stack>
  );

  if (isSidebar) {
    return (
      <ScrollArea style={{ maxHeight: '100%' }}>
        {renderContent(cols ?? 1, true)}
      </ScrollArea>
    );
  }

  const inlineContent = renderContent(cols ?? INLINE_FILTER_COLS, true);

  const content =
    collapseOnPhone && filterCells.length > 1 ? (
      <div>
        <div className="dndev-phone-only">
          <Stack direction="row" gap="tight" align="center">
            <Sheet
              size="narrow"
              title={tCrud('filters.title')}
              closeLabel={tCrud('actions.close')}
              trigger={
                <Button
                  variant="outline"
                  icon={ListFilter}
                  badge={activeFilterCount}
                  aria-label={
                    activeFilterCount > 0
                      ? tCrud('filters.buttonActive', {
                          count: activeFilterCount,
                        })
                      : tCrud('filters.button')
                  }
                >
                  {tCrud('filters.button')}
                </Button>
              }
            >
              {renderContent(1, false)}
            </Sheet>
            {sortMenu}
          </Stack>
        </div>
        <div className="dndev-hide-phone">{inlineContent}</div>
      </div>
    ) : (
      inlineContent
    );

  return countText ? (
    <>
      {content}
      <div style={COUNT_IN_GAP_STYLE}>{countText}</div>
    </>
  ) : (
    content
  );
}
