// packages/features/crud/src/utils/entitySortOptions.ts

/**
 * @fileoverview Sort options of an entity (the `EntityFilters` sort select)
 * @description Pure derivation of the sorts a visitor can pick: newest first (the default),
 * the entity's name field A to Z / Z to A, and the entity's declared `sortFields`.
 *
 * @version 0.1.0
 * @since 0.3.11
 * @author AMBROISE PARK Consulting
 */

import type { AnyEntity } from '@donotdev/core';

import type { CrudSortChoice } from '../types';

/** Framework creation timestamp, newest first: the default sort of an entity without `defaultSort`. */
export const DEFAULT_CRUD_SORT: CrudSortChoice = {
  field: 'createdAt',
  direction: 'desc',
};

/**
 * The default sort of an entity: its `defaultSort` when it declares one, else newest
 * first ({@link DEFAULT_CRUD_SORT}). One value for the filters bar's select and the
 * lists, so they never disagree.
 */
export function getDefaultSort(entity?: AnyEntity): CrudSortChoice {
  const declared = entity?.defaultSort;
  return declared
    ? { field: declared.field, direction: declared.direction ?? 'asc' }
    : DEFAULT_CRUD_SORT;
}

/**
 * Whether `sort` is one the app computes itself (EntityFilters `extraSorts`): its field is not a
 * field of the entity (nor the framework's `createdAt`). The list hooks leave it to the app: they
 * neither send it to the database nor apply it to their rows.
 */
export function isAppSort(entity: AnyEntity | undefined, sort: CrudSortChoice): boolean {
  return (
    entity !== undefined &&
    sort.field !== DEFAULT_CRUD_SORT.field &&
    !entity.fields[sort.field]
  );
}

/**
 * The sort a list sends to its query: the visitor's choice, else the default sort when
 * nothing else orders the list (no `clientSort`, no `queryOptions.orderBy`).
 * `null`: the list keeps its own order (`clientSort: null`, `barSort: false`).
 */
export function getListQuerySort(args: {
  entity?: AnyEntity;
  chosen: CrudSortChoice | null;
  clientSort: unknown;
  hasQueryOrderBy: boolean;
  barSort: boolean | undefined;
}): CrudSortChoice | null {
  if (args.clientSort === null || args.barSort === false) return null;
  // An app-computed sort (EntityFilters `extraSorts`: a field the entity does not have) is the
  // app's to apply on its loaded list; the database would refuse the column.
  if (args.chosen && isAppSort(args.entity, args.chosen)) return null;
  if (args.chosen) return args.chosen;
  if (args.clientSort !== undefined || args.hasQueryOrderBy) return null;
  return getDefaultSort(args.entity);
}

/** One sort the visitor can pick. */
export interface EntitySortOption {
  /** Stable select value: `<field>:<direction>` */
  id: string;
  sort: CrudSortChoice;
  /** Which `crud:filters.sort.*` label the option takes */
  kind: 'recommended' | 'newest' | 'nameAsc' | 'nameDesc' | 'fieldAsc' | 'fieldDesc';
}

/** Select value of a sort. */
export function sortOptionId(sort: CrudSortChoice): string {
  return `${sort.field}:${sort.direction}`;
}

/**
 * The entity's name field: the first text field of its card title
 * (`listCardFields.title`, or the flat `listCardFields` list). Undefined when the
 * entity declares none, in which case no name sort is offered.
 */
export function getSortNameField(entity: AnyEntity): string | undefined {
  const card = entity.listCardFields;
  const candidates = Array.isArray(card) ? card : (card?.title ?? []);
  return candidates.find((name) => entity.fields[name]?.type === 'text');
}

/**
 * Sorts offered by the filters bar, in order: newest first, name A to Z,
 * name Z to A, then ascending and descending for each of the entity's `sortFields`,
 * with the entity's `defaultSort` first, as `recommended`, when none of those is it
 * (the name field and `createdAt` are never repeated; unknown fields throw).
 */
export function getSortOptions(entity: AnyEntity): EntitySortOption[] {
  const options: EntitySortOption[] = [
    {
      id: sortOptionId(DEFAULT_CRUD_SORT),
      sort: DEFAULT_CRUD_SORT,
      kind: 'newest',
    },
  ];
  const defaultSort = getDefaultSort(entity);
  const nameField = getSortNameField(entity);
  if (nameField) {
    options.push(
      {
        id: sortOptionId({ field: nameField, direction: 'asc' }),
        sort: { field: nameField, direction: 'asc' },
        kind: 'nameAsc',
      },
      {
        id: sortOptionId({ field: nameField, direction: 'desc' }),
        sort: { field: nameField, direction: 'desc' },
        kind: 'nameDesc',
      }
    );
  }
  for (const field of entity.sortFields ?? []) {
    if (!entity.fields[field]) {
      throw new Error(
        `Entity "${entity.name}": sortFields lists "${field}", which is not a field of the entity.`
      );
    }
    if (field === nameField || field === DEFAULT_CRUD_SORT.field) continue;
    options.push(
      {
        id: sortOptionId({ field, direction: 'asc' }),
        sort: { field, direction: 'asc' },
        kind: 'fieldAsc',
      },
      {
        id: sortOptionId({ field, direction: 'desc' }),
        sort: { field, direction: 'desc' },
        kind: 'fieldDesc',
      }
    );
  }
  // The entity's own default sort is always an option (the select starts on it)
  if (!options.some((option) => option.id === sortOptionId(defaultSort))) {
    if (!entity.fields[defaultSort.field]) {
      throw new Error(
        `Entity "${entity.name}": defaultSort uses "${defaultSort.field}", which is not a field of the entity.`
      );
    }
    options.unshift({
      id: sortOptionId(defaultSort),
      sort: defaultSort,
      // The entity's own order (a curated display order): "Recommended", never the raw field
      // ("Ordre d'affichage (croissant)" read as internal wording, owner 2026-12-01).
      kind: 'recommended',
    });
  }
  return options;
}
