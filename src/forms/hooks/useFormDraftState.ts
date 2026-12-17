'use client';
// packages/features/crud/src/forms/hooks/useFormDraftState.ts

/**
 * @fileoverview useFormDraftState hook
 * @description Page state that is not a form field but is saved by the same page
 * Save (a product list, pending table edits). FormStore holds what the user changed,
 * under the form's key, and saves it in the form's draft; without a change the value
 * is the live `initial`. With leave-on-save the page unmounts before the server
 * answers; a rejected write brings the page back and this state with it.
 *
 * @version 0.1.0
 * @since 0.2.5
 * @author AMBROISE PARK Consulting
 */

import { useEffect, useMemo, useRef } from 'react';

import { useFormStore } from '../../stores';

/** One page-state slot as FormStore sees it: the value itself is in the store. */
export interface FormDraftSlot {
  /** The live value without an edit. */
  initial: () => unknown;
  /** Validate a value read back from the draft; throws to reject it. */
  parse: (draft: unknown) => unknown;
}

/** The form whose editor holds the page state (`form.draftState`, from `useEntityForm`). */
export interface FormDraftStateRegistry {
  /** Key of the form's editor in FormStore. */
  formKey: string;
}

/** Options for {@link useFormDraftState}. */
export interface UseFormDraftStateOptions<T> {
  /**
   * Validate a value read back from the draft (browser storage: untrusted, may
   * come from an older page version) and adjust it before it is applied, e.g.
   * drop table edits that already equal the loaded record. Throw to reject it;
   * the slot then shows `initial`.
   */
  parse: (draft: unknown) => T;
}

/**
 * Page state saved in the form's draft: autosaved with it, saved at submit,
 * restored with it ("Draft restored" toast), reset by its Discard, cleared when
 * the submit succeeds and kept when it fails. Like a field of the form, it follows
 * its stored value: pass the live value as `initial` (no copy, no remount) and it is
 * what shows until the user changes it. A value different from `initial` is an edit:
 * it keeps the draft like a dirty field. Values must be JSON-serializable.
 *
 * @param form - The `useEntityForm` result that owns the page Save
 * @param key - Slot name, unique within the form
 * @param initial - The live value shown while the user has not changed it (and after Discard)
 * @param options - See {@link UseFormDraftStateOptions}
 * @returns `[value, setValue]`, like `useState`
 *
 * @example
 * ```tsx
 * const form = useEntityForm(routineEntity, { formId: 'routine', operation: 'edit', defaultValues });
 * const storedIds = links.items.map((link) => link.productId); // live list
 * const [productIds, setProductIds] = useFormDraftState(form, 'productIds', storedIds, {
 *   parse: (draft) => v.parse(v.array(v.string()), draft),
 * });
 * const save = form.handleSubmit((values) => saveRoutine(values, productIds));
 * ```
 */
export function useFormDraftState<T>(
  form: { draftState: FormDraftStateRegistry },
  key: string,
  initial: T,
  options: UseFormDraftStateOptions<T>
): [T, (next: T | ((previous: T) => T)) => void] {
  const { formKey } = form.draftState;
  const edit = useFormStore((state) => state.editors[formKey]?.pageState[key]);
  // Values are JSON by contract: one reference per value, whatever the caller rebuilds each render.
  const json = JSON.stringify(initial);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- why: `json` is `initial`, compared by value
  const live = useMemo(() => initial, [json]);
  const shown = (entry: typeof edit): T =>
    entry === undefined || (entry.savedOver !== undefined && entry.savedOver !== json)
      ? live
      : // why: entries come from `set` (T) or the draft through `parse` (T)
        (entry.value as T);

  const slot = useRef({ initial: live, parse: options.parse });
  useEffect(() => {
    slot.current = { initial: live, parse: options.parse };
  });
  useEffect(
    () =>
      useFormStore.getState().registerSlot(formKey, key, {
        initial: () => slot.current.initial,
        parse: (draft) => slot.current.parse(draft),
      }),
    [formKey, key]
  );

  const set = (next: T | ((previous: T) => T)) => {
    const store = useFormStore.getState();
    // T is data (JSON), never a function: a function argument is the updater form.
    // TypeScript cannot narrow `T | updater` for a generic T (React's types use overloads).
    const resolved =
      typeof next === 'function'
        ? (next as (previous: T) => T)(shown(store.editors[formKey]?.pageState[key]))
        : next;
    store.setPageState(formKey, key, resolved);
  };

  return [shown(edit), set];
}
