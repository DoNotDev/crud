/**
 * @fileoverview Reference label
 * @description Display label of a referenced document. Lives apart from the controlled
 * reference field so data code (`useReferenceResolver`, list cells, filters) resolves
 * labels without importing a form control (and react-hook-form with it).
 *
 * @version 0.1.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

/** Auto-detect fields to use as label from an item's keys */
const AUTO_DETECT_FIELDS = ['name', 'title', 'label', 'displayName'];

/**
 * Build a display label for a referenced item.
 *
 * Resolution order:
 * 1. `labelFields` — join multiple fields (e.g. `['first_name', 'last_name']` → "John Doe")
 * 2. `displayField` — single field
 * 3. Auto-detect: first match from name/title/label/displayName
 * 4. Fallback: document `id`
 */
export function buildReferenceLabel(
  item: Record<string, unknown>,
  labelFields?: string[],
  displayField?: string
): string {
  if (labelFields?.length) {
    const parts = labelFields
      .map((f) => item[f])
      .filter((v) => v != null && v !== '');
    if (parts.length) return parts.join(' ');
  }

  if (displayField && item[displayField] != null && item[displayField] !== '') {
    return String(item[displayField]);
  }

  for (const key of AUTO_DETECT_FIELDS) {
    if (item[key] != null && item[key] !== '') return String(item[key]);
  }

  return String(item.id ?? '?');
}
