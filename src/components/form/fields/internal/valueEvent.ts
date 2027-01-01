import type { ChangeEvent } from 'react';

/**
 * The change event of a field whose input shows another text than the value it
 * reports (formatted number, dial code, JSON): `target.value` is the value.
 *
 * @param value - The value to report
 * @param event - The input's own event, when there is one
 * @returns An event to hand to the field's `onChange`
 */
export function valueEvent<T extends HTMLElement = HTMLInputElement>(
  value: string | number | null | Record<string, unknown>,
  event?: ChangeEvent<T>
): ChangeEvent<T> {
  // why: the field contract reads `target.value` only; no DOM element carries the reported value
  return { ...event, target: { value } } as unknown as ChangeEvent<T>;
}
