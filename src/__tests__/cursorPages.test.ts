// packages/features/crud/src/__tests__/cursorPages.test.ts

/**
 * @fileoverview Numbered pages over a cursor read (`utils/cursorPages`)
 * @description Regression: a jump past the next page (1 → 3) read from the cursor starting
 * the last page read but cut as if it started the page after: page 2's rows shown as page 3,
 * page 1's last row kept as page 3's cursor.
 *
 * @version 0.1.0
 * @since 0.5.0
 */

import { describe, expect, it } from 'vitest';

import { newCursorCache, pageOf, pageRead } from '../utils/cursorPages';

/** Rows `r<from>` to `r<from + n - 1>`. */
const rows = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ id: `r${from + i}` }));
const cursorOf = (row: { id: string }) => row.id;

describe('cursorPages', () => {
  it('page 1: from the start, one page; records the cursor starting page 2', () => {
    const cache = newCursorCache();
    const read = pageRead(cache, 1, 2);
    expect(read).toEqual({ startAfter: undefined, limit: 2, fromPage: 1 });
    expect(pageOf(rows(1, 2), 'r2', cache, read.fromPage, 1, 2, cursorOf)).toEqual(rows(1, 2));
    expect(cache.get(2)).toBe('r2');
  });

  it('a jump 1 → 3: pages 2 and 3 after page 1, page 3 shown, both cursors right', () => {
    const cache = newCursorCache();
    pageOf(rows(1, 2), 'r2', cache, pageRead(cache, 1, 2).fromPage, 1, 2, cursorOf);
    const read = pageRead(cache, 3, 2);
    expect(read).toEqual({ startAfter: 'r2', limit: 4, fromPage: 2 });
    expect(pageOf(rows(3, 4), 'r6', cache, read.fromPage, 3, 2, cursorOf)).toEqual(rows(5, 2));
    expect(cache.get(3)).toBe('r4');
    expect(cache.get(4)).toBe('r6');
  });

  it('a page opened first (page 2): pages 1 and 2 from the start, page 2 shown', () => {
    const cache = newCursorCache();
    const read = pageRead(cache, 2, 2);
    expect(read).toEqual({ startAfter: undefined, limit: 4, fromPage: 1 });
    expect(pageOf(rows(1, 4), 'r4', cache, read.fromPage, 2, 2, cursorOf)).toEqual(rows(3, 2));
    expect(cache.get(2)).toBe('r2');
  });

  it('a page whose cursor is known: that page alone', () => {
    const cache = newCursorCache();
    cache.set(2, 'r2');
    cache.set(3, 'r4');
    const read = pageRead(cache, 2, 2);
    expect(read).toEqual({ startAfter: 'r2', limit: 2, fromPage: 2 });
    expect(pageOf(rows(3, 2), 'r4', cache, read.fromPage, 2, 2, cursorOf)).toEqual(rows(3, 2));
  });

  it('a short last page: the rows there are, no cursor past them without lastVisible', () => {
    const cache = newCursorCache();
    cache.set(2, 'r2');
    expect(pageOf(rows(3, 1), null, cache, 2, 2, 2, cursorOf)).toEqual(rows(3, 1));
    expect(cache.has(3)).toBe(false);
  });
});
