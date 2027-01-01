'use client';

import { useEffect } from 'react';
import { useFormContext } from 'react-hook-form';

/** A field's `validation.options`: a fixed list, or a function of the form values. */
type FieldOptionsSource =
  | readonly { value: unknown }[]
  | ((values: Record<string, unknown>) => readonly { value: unknown }[])
  | undefined;

/**
 * The one rule of a dependent choice field (dropdown, combobox, radio, multiselect):
 * when the user changes the parent, a child value that is not among the new options
 * is emptied (a multiselect keeps the values still offered).
 *
 * Only a change typed or picked by the user counts. Loading a record (`reset`),
 * `setValue` and options that arrive later never empty a stored value.
 *
 * @param name - The child field
 * @param parent - The field it depends on, if any
 * @param options - The child's options
 */
export function useDependentValue(
  name: string,
  parent: string | undefined,
  options: FieldOptionsSource
): void {
  const form = useFormContext();
  const watch = form?.watch;
  const setValue = form?.setValue;

  useEffect(() => {
    if (!watch || !setValue || !parent || typeof options !== 'function') return;

    const subscription = watch((values, change) => {
      if (change.type !== 'change' || change.name !== parent) return;
      const current: unknown = values[name];
      if (current === undefined || current === null || current === '') return;

      const offered = new Set(options(values).map((o) => String(o.value)));
      const next = Array.isArray(current)
        ? current.filter((value) => offered.has(String(value)))
        : offered.has(String(current))
          ? current
          : null;
      const unchanged = Array.isArray(current)
        ? (next as unknown[]).length === current.length
        : next === current;
      if (unchanged) return;

      setValue(name, next, { shouldDirty: true, shouldValidate: true });
    });
    return () => subscription.unsubscribe();
  }, [watch, setValue, name, parent, options]);
}
