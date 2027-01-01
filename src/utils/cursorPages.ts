/**
 * @fileoverview List pages: client, auto, or numbered pages over a cursor read
 * @description The one page logic of the list reads (`useCrudList` / `useBaseCrudList`,
 * `useReport`). `'auto'`: one read of up to {@link AUTO_CLIENT_LIMIT} rows paged in the
 * browser, server pages once the count shows more. `'client'`: every row, paged in the
 * browser. `'server'`: page N is read after the furthest cursor known at or before it
 * (the cursor that starts page K <= N), the pages K to N in one request, then cut to page
 * N; each read records the cursor ending every page it holds, so the next page starts
 * where this one ended.
 *
 * @version 0.1.0
 * @since 0.5.0
 * @author AMBROISE PARK Consulting
 */

import type { QueryOptions } from '@donotdev/core';

/** Max rows of an `'auto'` read paged in the browser. Beyond this, server pages. */
export const AUTO_CLIENT_LIMIT = 1000;

/** Pagination configuration */
export interface PaginationConfig {
  /**
   * Pagination mode:
   * - `'auto'` (default) — fetches up to 1000 client-side. If total > 1000, auto-switches to server pagination.
   * - `'client'` — fetches all (up to limit), paginates in browser. Best for < 1000 items.
   * - `'server'` — fetches one page at a time via cursor. Required for very large collections.
   */
  mode: 'auto' | 'client' | 'server';
  /** Page number for server-side pagination (1-indexed) */
  page: number;
  /** Page size for server-side pagination */
  pageSize: number;
}

/** Where the rows are paged: the browser (`'client'`) or the backend (`'server'`). */
export type EffectivePageMode = 'client' | 'server';

/**
 * The mode a list is paged in: `'auto'` is `'client'` until its read stopped short of the
 * matching rows ({@link outgrowsClientRead}).
 *
 * @param mode - The configured mode
 * @param switchedToServer - An `'auto'` read outgrew the browser
 * @returns `'client'` or `'server'`
 */
export function effectivePageMode(mode: PaginationConfig['mode'], switchedToServer: boolean): EffectivePageMode {
  if (mode === 'auto') return switchedToServer ? 'server' : 'client';
  return mode;
}

/**
 * Whether an `'auto'` read (still in the browser) stopped short of the matching rows
 * (`hasMore`): the list switches to server pages. The browser read asks no count.
 *
 * @param mode - The configured mode
 * @param switchedToServer - Already switched
 * @param data - The read's result
 * @returns True when the list must switch to server pages
 */
export function outgrowsClientRead(
  mode: PaginationConfig['mode'],
  switchedToServer: boolean,
  data: { hasMore?: boolean } | undefined
): boolean {
  return mode === 'auto' && !switchedToServer && data?.hasMore === true;
}

/**
 * The query options of a list read in its mode: `'auto'` in the browser asks up to
 * {@link AUTO_CLIENT_LIMIT} rows (unless the caller set a `limit`), `'client'` the caller's
 * options, `'server'` the page's read ({@link pageRead}) with the count of matching rows
 * (`count`: the pager shows the total). In the browser the total is the rows read: no count.
 *
 * @param queryOptions - The caller's where / orderBy / limit
 * @param pagination - The list's pagination
 * @param effectiveMode - {@link effectivePageMode}
 * @param cache - The cursors known (server pages)
 * @returns The read's options and the page its first row starts
 */
export function listRead(
  queryOptions: QueryOptions | undefined,
  pagination: PaginationConfig,
  effectiveMode: EffectivePageMode,
  cache: CursorCache
): { options: QueryOptions; fromPage: number } {
  if (effectiveMode === 'client') {
    const options =
      pagination.mode === 'auto' && !queryOptions?.limit
        ? { ...queryOptions, limit: AUTO_CLIENT_LIMIT }
        : (queryOptions ?? {});
    return { options, fromPage: 1 };
  }
  const { startAfter, limit, fromPage } = pageRead(cache, pagination.page, pagination.pageSize);
  return { options: { ...queryOptions, limit, startAfter, count: true }, fromPage };
}

/**
 * Page number (1-indexed) → the cursor its read starts after (null: the first page).
 * Valid for one query and one page size only.
 */
export type CursorCache = Map<number, string | null>;

/** The read of a page: where it starts and how many rows it asks for. */
export interface PageRead {
  /** The cursor the read starts after (undefined: from the first row). */
  startAfter: string | undefined;
  /** Rows asked for: every page from `fromPage` to the page shown. */
  limit: number;
  /** The page the read's first row starts. */
  fromPage: number;
}

/** A cursor cache knowing only the first page. */
export function newCursorCache(): CursorCache {
  return new Map([[1, null]]);
}

/**
 * Forgets every cursor but the first page's: the rows may have moved (refresh).
 *
 * @param cache - The cursors known (updated)
 */
export function forgetCursors(cache: CursorCache): void {
  cache.clear();
  cache.set(1, null);
}

/**
 * The read of `page`: after the furthest cursor known at or before it, the pages between
 * included (a jump from page 1 to page 3 reads pages 2 and 3 after page 1's last row).
 *
 * @param cache - The cursors known (page 1's always)
 * @param page - The page shown (1-indexed)
 * @param pageSize - Rows per page
 * @returns The read's cursor (`startAfter`), row count (`limit`) and first page
 */
export function pageRead(cache: CursorCache, page: number, pageSize: number): PageRead {
  let fromPage = 1;
  for (const known of cache.keys()) if (known <= page && known > fromPage) fromPage = known;
  return {
    startAfter: cache.get(fromPage) ?? undefined,
    limit: (page - fromPage + 1) * pageSize,
    fromPage,
  };
}

/**
 * The rows of `page` from what its read ({@link pageRead}) returned, recording in `cache`
 * the cursor ending each page the read holds (its last row's: `cursorOf`; for the page
 * shown, the read's `lastVisible` when given).
 *
 * @param items - The read's rows
 * @param lastVisible - The read's cursor after its last row
 * @param cache - The cursors known (updated)
 * @param fromPage - The page the read started ({@link PageRead.fromPage})
 * @param page - The page shown
 * @param pageSize - Rows per page
 * @param cursorOf - The cursor a row ends a page with
 * @returns The page's rows
 */
export function pageOf<T>(
  items: readonly T[],
  lastVisible: string | null | undefined,
  cache: CursorCache,
  fromPage: number,
  page: number,
  pageSize: number,
  cursorOf: (item: T) => string
): T[] {
  for (let p = fromPage; p <= page; p++) {
    const last = items[(p - fromPage + 1) * pageSize - 1];
    if (last !== undefined) cache.set(p + 1, cursorOf(last));
  }
  if (lastVisible) cache.set(page + 1, lastVisible);
  const startIndex = (page - fromPage) * pageSize;
  return items.slice(startIndex, startIndex + pageSize);
}
