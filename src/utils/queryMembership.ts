/**
 * @fileoverview Query membership of a cached row
 * @description Pure functions that tell, from a query's own options, whether a row
 * belongs to that query's result (`where`) and where it sits in it (`orderBy`), the
 * way the database would answer. A write patches a confirmed row into each cached
 * query of its collection with them (`updateListCaches`), without a refetch.
 *
 * Exact or nothing: every answer the backends could give differently is `undefined`
 * ("cannot tell"), and the caller then refetches that one query instead of guessing.
 * - Comparable values: strings, numbers, booleans, each against its own type. Databases
 *   order text differently (Firestore by UTF-8 bytes, SQL by the column's collation), so
 *   two strings compare only where those orders agree: equal, one the start of the other,
 *   or first differing on ASCII digits / letters in the same order with and without case
 *   (ids and ISO dates do). Any other pair: cannot tell.
 * - A missing field (`undefined`) is absent: it matches no filter but `==` / `in`
 *   comparisons fail on it, as in Firestore and SQL (`NULL`). A `null` field is a value
 *   the backends treat differently under `!=` / `not-in` and in sort order: cannot tell.
 * - Nested field paths (`a.b`), object / date values, mixed types: cannot tell.
 * - `contains` (any case): exact when the text holds the value as is, or when both are
 *   ASCII (lower-cased alike everywhere); other letters fold by the database's collation:
 *   cannot tell.
 *
 * @version 0.1.0
 * @since 0.3.12
 * @author AMBROISE PARK Consulting
 */

import type { QueryOrderBy, QueryWhereClause } from '@donotdev/core';

type Scalar = string | number | boolean;

function isScalar(value: unknown): value is Scalar {
  return (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  );
}

/** `expected` as a list of scalars, or null when it is not one. */
function scalarList(expected: unknown): Scalar[] | null {
  return Array.isArray(expected) && expected.every(isScalar) ? expected : null;
}

/**
 * Whether `value` is one of `list`: true / false when exact, undefined when a
 * type mismatch leaves it to the backend (a numeric string against a number).
 */
function inList(value: Scalar, list: readonly Scalar[]): boolean | undefined {
  if (list.includes(value)) return true;
  return list.every((item) => typeof item === typeof value) ? false : undefined;
}

/** Printable ASCII and controls only: lower-cased the same by JS and every SQL collation. */
const ASCII = /^[\x00-\x7f]*$/;

/**
 * Whether `text` holds `part`, any case (SQL `ILIKE '%part%'`): true / false when exact,
 * undefined when other letters leave the case folding to the database's collation.
 */
function containsAnyCase(text: string, part: string): boolean | undefined {
  if (text.includes(part)) return true;
  if (!ASCII.test(text) || !ASCII.test(part)) return undefined;
  return text.toLowerCase().includes(part.toLowerCase());
}

const ASCII_ALNUM = /^[0-9A-Za-z]$/;

/** Order of two strings, or undefined when a collation could order them otherwise. */
function compareText(a: string, b: string): number | undefined {
  if (a === b) return 0;
  let at = 0;
  while (at < a.length && a[at] === b[at]) at++;
  const x = a[at];
  const y = b[at];
  if (x === undefined) return -1;
  if (y === undefined) return 1;
  if (!ASCII_ALNUM.test(x) || !ASCII_ALNUM.test(y)) return undefined;
  const byCode = x < y ? -1 : 1;
  const lowerX = x.toLowerCase();
  const lowerY = y.toLowerCase();
  if (lowerX === lowerY) return undefined;
  return (lowerX < lowerY ? -1 : 1) === byCode ? byCode : undefined;
}

/**
 * Order of two field values, or undefined when the backends could order them
 * differently (null, mixed types, objects, some texts).
 */
function compareValues(a: unknown, b: unknown): number | undefined {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'string' && typeof b === 'string') return compareText(a, b);
  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return Number(a) - Number(b);
  }
  return undefined;
}

/**
 * Whether one field value passes one where clause.
 *
 * @param value - The row's value of the clause's field (`undefined` = absent)
 * @param operator - The clause's operator (`CrudOperator`)
 * @param expected - The clause's value
 * @returns true / false when exact, undefined when it cannot tell
 */
function matchesClause(
  value: unknown,
  operator: string,
  expected: unknown
): boolean | undefined {
  switch (operator) {
    case '==':
    case '!=': {
      if (!isScalar(expected)) return undefined;
      if (value === undefined) return false;
      if (!isScalar(value) || typeof value !== typeof expected) {
        return operator === '==' && value === null ? false : undefined;
      }
      return operator === '==' ? value === expected : value !== expected;
    }
    case '<':
    case '<=':
    case '>':
    case '>=': {
      if (!isScalar(expected)) return undefined;
      if (value === undefined || value === null) return false;
      const order = compareValues(value, expected);
      if (order === undefined) return undefined;
      if (operator === '<') return order < 0;
      if (operator === '<=') return order <= 0;
      if (operator === '>') return order > 0;
      return order >= 0;
    }
    case 'in':
    case 'not-in': {
      const list = scalarList(expected);
      if (!list) return undefined;
      if (value === undefined) return false;
      if (value === null) return operator === 'in' ? false : undefined;
      if (!isScalar(value)) return undefined;
      const found = inList(value, list);
      if (found === undefined) return undefined;
      return operator === 'in' ? found : !found;
    }
    case 'array-contains':
    case 'array-contains-any': {
      const wanted =
        operator === 'array-contains'
          ? isScalar(expected)
            ? [expected]
            : null
          : scalarList(expected);
      if (!wanted) return undefined;
      if (value === undefined || value === null) return false;
      if (!Array.isArray(value)) return undefined;
      return value.some((item) => isScalar(item) && wanted.includes(item));
    }
    case 'contains': {
      if (typeof expected !== 'string') return undefined;
      if (value === undefined || value === null) return false;
      if (typeof value !== 'string') return undefined;
      return containsAnyCase(value, expected);
    }
    default:
      return undefined;
  }
}

/**
 * Whether a row belongs to a query's result by its where clauses (all must pass).
 * One clause that fails settles it (false); otherwise one it cannot tell makes the
 * answer undefined.
 *
 * @param row - The full row (every field it has; an absent field is absent)
 * @param where - The query's where clauses (none = every row)
 * @returns true / false when exact, undefined when it cannot tell
 *
 * @example
 * ```ts
 * matchesWhere({ id: 'o1', productId: 'A' }, [{ field: 'productId', operator: '==', value: 'B' }]); // false
 * ```
 */
export function matchesWhere(
  row: Readonly<Record<string, unknown>>,
  where: readonly QueryWhereClause[] | undefined
): boolean | undefined {
  let unknown = false;
  for (const clause of where ?? []) {
    const result = clause.field.includes('.')
      ? undefined
      : matchesClause(row[clause.field], clause.operator, clause.value);
    if (result === false) return false;
    if (result === undefined) unknown = true;
  }
  return unknown ? undefined : true;
}

/**
 * Order of two rows by a query's orderBy (direction `desc` reverses a field).
 *
 * @returns Negative when `a` comes first, 0 for equal sort values, undefined when
 *   it cannot tell (see the file overview)
 */
export function compareRows(
  a: Readonly<Record<string, unknown>>,
  b: Readonly<Record<string, unknown>>,
  orderBy: readonly QueryOrderBy[]
): number | undefined {
  for (const { field, direction } of orderBy) {
    if (field.includes('.')) return undefined;
    const order = compareValues(a[field], b[field]);
    if (order === undefined) return undefined;
    if (order !== 0) return direction === 'desc' ? -order : order;
  }
  return 0;
}

/**
 * Index at which `row` goes in `rows` already sorted by `orderBy`: after every row
 * that sorts before it or equal to it (a tie keeps the rows already there first).
 *
 * @returns The index, or undefined when some comparison cannot tell
 */
export function sortedIndex(
  rows: readonly Readonly<Record<string, unknown>>[],
  row: Readonly<Record<string, unknown>>,
  orderBy: readonly QueryOrderBy[]
): number | undefined {
  for (let index = 0; index < rows.length; index++) {
    const other = rows[index];
    if (other == null) return undefined;
    const order = compareRows(row, other, orderBy);
    if (order === undefined) return undefined;
    if (order < 0) return index;
  }
  return rows.length;
}
