import { describe, it, expect } from 'vitest';

import { defineEntity } from '@donotdev/core';

import {
  DEFAULT_CRUD_SORT,
  getDefaultSort,
  getSortNameField,
  getListQuerySort,
  getSortOptions,
  isAppSort,
  sortOptionId,
} from '../entitySortOptions';

const field = (name: string, type: 'text' | 'number' | 'images') =>
  ({ name, label: name, type, visibility: 'guest', validation: {} }) as const;

const build = (extra: Record<string, unknown> = {}) =>
  defineEntity({
    name: 'SortProbe',
    collection: 'sort_probe',
    listCardFields: { title: ['name'] },
    fields: {
      name: field('name', 'text'),
      price: field('price', 'number'),
    },
    ...extra,
  });

describe('getSortOptions', () => {
  it('offers newest first, then the name field both ways', () => {
    const options = getSortOptions(build());
    expect(options.map((o) => o.id)).toEqual([
      'createdAt:desc',
      'name:asc',
      'name:desc',
    ]);
    expect(options[0]?.sort).toEqual(DEFAULT_CRUD_SORT);
    expect(options.map((o) => o.kind)).toEqual(['newest', 'nameAsc', 'nameDesc']);
  });

  it('adds both directions of each declared sortField, never repeating name or createdAt', () => {
    const options = getSortOptions(
      build({ sortFields: ['price', 'name', 'createdAt'] })
    );
    expect(options.map((o) => o.id)).toEqual([
      'createdAt:desc',
      'name:asc',
      'name:desc',
      'price:asc',
      'price:desc',
    ]);
  });

  it('throws on a sortField that is not a field of the entity', () => {
    expect(() => getSortOptions(build({ sortFields: ['nope'] }))).toThrow(
      /sortFields lists "nope"/
    );
  });

  it('without a text title field, only newest first', () => {
    const entity = defineEntity({
      name: 'NoTitle',
      collection: 'sort_no_title',
      listCardFields: { title: ['photo'] },
      fields: { photo: field('photo', 'images') },
    });
    expect(getSortNameField(entity)).toBeUndefined();
    expect(getSortOptions(entity).map((o) => o.id)).toEqual(['createdAt:desc']);
  });

  it('reads the name from a flat listCardFields list: its first text field', () => {
    const entity = build({ listCardFields: ['name', 'price'] });
    expect(getSortNameField(entity)).toBe('name');
    expect(sortOptionId({ field: 'name', direction: 'asc' })).toBe('name:asc');
  });

  it('the entity defaultSort is an option when no other one is it, and the default', () => {
    const entity = build({ defaultSort: { field: 'price' } });
    expect(getDefaultSort(entity)).toEqual({ field: 'price', direction: 'asc' });
    expect(getSortOptions(entity).map((o) => o.id)).toEqual([
      'price:asc',
      'createdAt:desc',
      'name:asc',
      'name:desc',
    ]);
    // Owner 2026-12-01: the entity's own order reads "Recommended", never "<field> (ascending)".
    expect(getSortOptions(entity)[0]!.kind).toBe('recommended');
    const byName = build({ defaultSort: { field: 'name', direction: 'desc' } });
    expect(getSortOptions(byName).map((o) => o.id)).toEqual([
      'createdAt:desc',
      'name:asc',
      'name:desc',
    ]);
    expect(getDefaultSort(build())).toEqual(DEFAULT_CRUD_SORT);
  });
});

// Owner 2026-12-01 (catalogue price sorts): an app-computed sort is the app's to apply; the
// database would refuse its column.
describe('app-computed sorts (EntityFilters extraSorts)', () => {
  it('a sort on a field the entity does not have is the app\'s, never the query\'s', () => {
    const entity = build();
    const offer = { field: 'offerPrice', direction: 'asc' as const };
    expect(isAppSort(entity, offer)).toBe(true);
    expect(isAppSort(entity, { field: 'price', direction: 'asc' })).toBe(false);
    expect(isAppSort(entity, DEFAULT_CRUD_SORT)).toBe(false);
    expect(getListQuerySort({ entity, chosen: offer, clientSort: undefined, hasQueryOrderBy: false, barSort: undefined })).toBeNull();
    expect(getListQuerySort({ entity, chosen: { field: 'price', direction: 'desc' }, clientSort: undefined, hasQueryOrderBy: false, barSort: undefined })).toEqual({ field: 'price', direction: 'desc' });
  });
});
