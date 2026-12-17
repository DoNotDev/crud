'use client';
// packages/features/crud/src/hooks/useChildRows.ts

/**
 * @fileoverview useChildRows hook
 * @description A record's child rows (1:N, including link tables N:M with data
 * on the link): edited, added and removed, kept with the record's unsaved edits
 * and saved by the record's Save. Joins the edit form open on the parent record
 * (FormStore); without one, edits stay in memory for this instance. Rows may
 * carry 1:1 extensions (`extend`): read in one batched query, addressed as
 * `key.field`, written with the rows.
 *
 * @version 0.2.0
 * @since 0.2.5
 * @author AMBROISE PARK Consulting
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import { toast } from '@donotdev/components';
import { generateUUID, REMOVED_STATUS, useAppConfig, useTranslation } from '@donotdev/core';
import type { AnyEntity, Caller, EntityExtensions, InferEntityRow } from '@donotdev/core';

import {
  bulkSchemasOf,
  EMPTY_CHILD_EDITS,
  applyChildEdits,
  childEditsErrors,
  childRowsAccess,
  countChildEdits,
  hasChildEdits,
  parentCollectionOf,
  parseChildEdits,
  rebaseChildEdits,
  reconcileChildEdits,
  removeChildRows,
  setChildValues,
  settleChildEdits,
  writableFields,
  writeChildEdits,
} from '../forms/childRows';
import type {
  ChildRow,
  ChildRowErrorKinds,
  ChildRowsAccess,
  ChildRowsContext,
  ChildRowsWriteResult,
} from '../forms/childRows';
import {
  extensionFieldName,
  extensionFields,
  extensionWritable,
  extensionsSignature,
  resolveExtensions,
  splitExtensionField,
} from '../forms/extend';
import type { RenderableField } from '../forms/utils/getFieldsForOperation';
import { refusalMessage } from '../forms/utils/refusalMessage';
import { translateFieldLabel } from '../forms/utils/translateFieldLabel';
import { buildSchemaDefaults } from '../forms/utils/buildInitialValues';
import { childRowsKey, NEW_RECORD_ID, useFormStore } from '../stores';
import type { ChildRefusedCells, ChildRowEdits, ChildRowsWriter, OpenRecordForm } from '../stores';
import { getCrudServiceInstance } from '../useCrud';
import { useCrudList } from '../useCrudList';
import { useCallerOption } from './useCallerOption';
import { useExtensionRows } from './useExtensionRows';

/** Parent of the child rows: the child's reference field and the parent record id. */
export interface ChildRowsParent {
  /** Reference field of the child entity pointing at the parent (e.g. `'campaignId'`) */
  field: string;
  /**
   * Parent record id, or `null` while the parent is not created yet: the rows then
   * join the create form open on the parent collection (written after the record,
   * linked to the id the server assigned); without one, nothing can be added.
   */
  value: string | null;
}

/** What a standalone {@link UseChildRowsReturn.save} did (rows, an added row with its extensions counted once). */
export interface ChildRowsSaveResult {
  /** Rows written */
  saved: number;
  /** Rows the backend refused: their edits stay pending, their cells marked (`errors`) */
  refused: number;
  /** Rows not sent: a cell is invalid (`errors`); their edits stay pending */
  skipped: number;
}

/** Refused cells of the last write: the value sent and the message, by row and cell key. */

/** Options for {@link useChildRows}. */
export interface UseChildRowsOptions {
  /**
   * Who edits the rows (`useCaller()` in `@donotdev/ui`), for the entity rules (access,
   * editable fields; UX only, the server enforces them). Default: the joined form's
   * `caller`, else a guest (most restrictive).
   * @since 0.5.0
   */
  caller?: Caller;
  /**
   * 1:1 extensions of the rows (e.g. `{ offer: { entity: productOfferEntity,
   * field: 'productId' } }`): read in one batched query per loaded set, merged
   * under the key (`row.offer.priceExclVat`), edited and validated as
   * `offer.priceExclVat`, written with the rows (update, or insert of a missing
   * extension). A viewer without access to an extension entity gets none of it.
   * Use the same `extend` on every instance of the same rows; keep its keys.
   * @since 0.2.5
   */
  extend?: EntityExtensions;
}

/** Return type of {@link useChildRows}. */
export interface UseChildRowsReturn<T extends { id: string }> {
  /**
   * Saved rows with unsaved edits applied, then added rows; removed rows hidden.
   * Extensions are merged under their key (`row.offer`, `null` when missing)
   * and as flat `key.field` values.
   */
  items: T[];
  /** The same rows without cell changes (a DataTable's data under `edits.changes`) */
  base: T[];
  /** Unsaved edits: cell values by row id (extension fields `key.field`), added rows, removed row ids */
  edits: ChildRowEdits;
  /** Edited cells + added rows + removed rows */
  pendingCount: number;
  /** Whether anything is unsaved */
  hasEdits: boolean;
  /**
   * Cells in error: `errors[rowId][fieldKey]` = translated message, field keys as
   * cells address them (`offer.priceExclVat`). Two sources, the first wins:
   * the entity's rules on the edited rows, checked on every change (the resulting
   * row, stored row merged with its edits, against the schema of its resulting
   * status: `draft` → draft schema, otherwise the full create schema); and the
   * cells the last write refused, while their value is still the one sent
   * (`t(i18nKey)` when the backend gave one, else an app rule's code from the app's
   * errors namespace, `AppConfig.crud.errorsNamespace`, else the generic save failure;
   * never the backend's raw text). A Save skips rows with invalid cells (standalone) or
   * is blocked by them (the form's Save).
   * @since 0.2.5
   */
  errors: Record<string, Record<string, string>>;
  /**
   * Add rows (local ids: cache keys only, the server assigns the record id on
   * Save; schema defaults, the parent id set). Only fields
   * the viewer may set on create (extension fields `key.field` included).
   * Returns the new ids.
   */
  add: (values: Array<Partial<T> & Record<string, unknown>>) => string[];
  /**
   * Set field values of a row (saved or added), extension fields as
   * `key.field`. A value equal to the saved one drops the pending change.
   * Ordering: `update(id, { sortOrder })`.
   */
  update: (id: string, patch: Partial<T> & Record<string, unknown>) => void;
  /**
   * Logical delete (CRUD rule 3): added rows are dropped, saved rows get
   * `{ status: 'deleted' }` on Save. `delete` is the hard delete.
   */
  remove: (ids: readonly string[]) => void;
  /** Hard delete: added rows are dropped, saved rows are deleted on Save. */
  delete: (ids: readonly string[]) => void;
  /** Drop every unsaved edit. */
  discard: () => void;
  /**
   * Standalone only (no form open on the parent): write this instance's edits,
   * row by row, saving as much as it can: one `bulk` for the rows, then one per
   * extension (an added row's extension linked to the id the server assigned).
   * Rows with invalid cells are skipped; refused rows keep their edits and their
   * cells are marked (`errors`); what was written leaves the edits, edits made
   * during the save stay pending. One message per save (success, or the counts
   * refused / to fix). Throws when joined: the form's Save writes joined rows.
   */
  save: () => Promise<ChildRowsSaveResult>;
  /** Refetch the saved rows. */
  refresh: () => Promise<void>;
  /** True during the initial fetch (rows or extensions) */
  loading: boolean;
  /** Fetch error, or null */
  error: Error | null;
  /** True when an open form edits the parent record: its draft and Save own the edits */
  joined: boolean;
  /** What the viewer may do (entity `access`); all false = read-only */
  access: ChildRowsAccess;
  /**
   * Extension fields the viewer may see, prefixed (`offer.priceExclVat`), for
   * columns or custom displays; `editable` when the viewer may write them.
   */
  extensionFields: RenderableField[];
}

/**
 * The edit form the child rows of `parent` join: the latest `useEntityForm` (edit
 * mode) opened on that parent record, or `null`. The parent collection comes
 * from the child field's `validation.reference`.
 *
 * @param entity - The child entity
 * @param parent - The child's parent field and the parent record id (`undefined`: none)
 * @returns The open form, or `null` when none edits that record
 *
 * @example
 * ```tsx
 * const joined = useJoinedForm(campaignProductEntity, { field: 'campaignId', value: campaign.id }) !== null;
 * ```
 */
/** No refused cells (stable reference). */
const NO_REFUSED: ChildRefusedCells = {};
/** No stored rows (stable reference). */
const NO_ROWS: ChildRow[] = [];

export function useJoinedForm(
  entity: AnyEntity,
  parent: ChildRowsParent | undefined
): OpenRecordForm | null {
  const collection = parent ? parentCollectionOf(entity, parent.field) : null;
  // A parent not created yet (`value: null`): the create form open on its collection.
  const recordId = parent ? (parent.value ?? NEW_RECORD_ID) : null;
  return useFormStore((state) => {
    if (collection === null || recordId === null) return null;
    for (let i = state.openRecords.length - 1; i >= 0; i--) {
      const form = state.openRecords[i]!;
      if (form.collection === collection && form.recordId === recordId) {
        return form;
      }
    }
    // A row of a joined child list (saved or added): its own rows join the same form.
    if (recordId === NEW_RECORD_ID) return null;
    for (const list of Object.values(state.childLists)) {
      if (list.collection === collection && list.rowIds.includes(recordId)) {
        return state.openRecords.find((form) => form.formKey === list.formKey) ?? null;
      }
    }
    return null;
  });
}

/**
 * A record's child rows, edited with the record and saved by its Save.
 *
 * **Joined (automatic):** when an edit form (`useEntityForm` / `EntityFormRenderer`)
 * is open on the parent record, the rows join it: unsaved edits live in that
 * form's draft (restored, discarded and kept on a failed save with it), the
 * form's Save writes them (default writer, or `form.writePending()` in the
 * app's `onValid`), they are validated with the fields before the page leaves,
 * what was written leaves the edits (refused rows keep theirs, cells marked)
 * and the written rows are patched into the cached lists (no refetch; a refusal
 * refetches). Every `useChildRows` on
 * the same form, entity and parent sees the same rows. The latest form opened
 * on the record wins. All the parent's rows are loaded (client-side list).
 * Also joined: rows of a record being created (`parent.value: null`, the create
 * form open on its collection) and rows of a row of a joined list (a grandchild
 * list), written after their parent with its server id.
 *
 * **Standalone:** no such form, or no `parent` (every record of the entity):
 * edits stay in memory for this instance; `save()` writes them.
 *
 * **1:1 extensions (`extend`):** see {@link UseChildRowsOptions.extend}.
 *
 * Entity rules: the viewer's `access` gates add / edit / remove (calls throw
 * when not allowed), only fields the viewer may write are set, drafts read back
 * from the browser are validated, edits of rows that no longer exist are dropped.
 *
 * @param entity - The child entity
 * @param parent - The child's reference field and the parent record id (`null` before the parent exists; omitted: every record)
 * @param options - See {@link UseChildRowsOptions}
 * @returns See {@link UseChildRowsReturn}
 *
 * @example
 * ```tsx
 * const rows = useChildRows(campaignProductEntity, { field: 'campaignId', value: campaign.id });
 * rows.items.map((row) => <ProductLine key={row.id} row={row} onChange={(patch) => rows.update(row.id, patch)} />);
 * <Button onClick={() => rows.add([{ productId }])}>Add</Button>
 *
 * // Products with their private offer, all records (no parent)
 * const products = useChildRows(productEntity, undefined, {
 *   extend: { offer: { entity: productOfferEntity, field: 'productId' } },
 * });
 * products.update(id, { 'offer.priceExclVat': 12 });
 * ```
 */
export function useChildRows<E extends AnyEntity>(
  entity: E,
  parent?: ChildRowsParent,
  options?: UseChildRowsOptions
): UseChildRowsReturn<InferEntityRow<E>>;
export function useChildRows(
  entity: AnyEntity,
  parent?: ChildRowsParent,
  options: UseChildRowsOptions = {}
): UseChildRowsReturn<ChildRow> {
  const target = useJoinedForm(entity, parent);
  const caller = useCallerOption(options.caller ?? target?.caller);
  const access = childRowsAccess(entity, caller);
  // No parent: every record. A parent not created yet: nothing stored to list (rows added to its create form only).
  const parentId = parent ? parent.value : undefined;
  const hasRows = parentId !== null;
  const savedParent =
    parent && parent.value !== null
      ? { field: parent.field, value: parent.value }
      : undefined;
  // The parent the rows belong to: the saved record, or the one the joined create
  // form writes (NEW_RECORD_ID, replaced by the server's id when the rows are written).
  const rowsParent =
    savedParent ?? (parent && target ? { field: parent.field, value: NEW_RECORD_ID } : undefined);

  const signature = extensionsSignature(options.extend);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- why: `extend` is usually an object literal; its signature identifies it
  const extensions = useMemo(
    () => resolveExtensions(entity, options.extend, caller),
    [entity, signature, caller]
  );

  // The app's own database errors (`publish_blocked`) on refused cells.
  const errorsNamespace = useAppConfig().crud?.errorsNamespace;
  const { t } = useTranslation([
    'crud',
    entity.namespace,
    ...extensions.map((ext) => ext.entity.namespace),
    ...(errorsNamespace ? [errorsNamespace] : []),
  ]);

  // The parent is a row added to a joined list (local id): nothing stored yet.
  const parentAdded = useFormStore((state) =>
    parent?.value
      ? Object.values(state.childLists).some((rows) => rows.addedIds.includes(parent.value as string))
      : false
  );
  const list = useCrudList<ChildRow>(entity.collection, {
    entity,
    enabled: hasRows && !parentAdded,
    pagination: 'client',
    // Stored rows: a translated field's cell edits its default-language value
    translate: false,
    ...(parent && {
      queryOptions: {
        where: [{ field: parent.field, operator: '==', value: parentId }],
      },
    }),
  });
  const listLoaded =
    hasRows && list.data !== null && !list.loading && !list.error;
  // Nothing stored for a parent not written yet (created by the form, or an added row).
  const stored = hasRows && !parentAdded ? list.items : NO_ROWS;
  const extensionRows = useExtensionRows(
    extensions,
    stored.map((row) => row.id),
    listLoaded
  );
  const extensionsLoading = Object.values(extensionRows).some((rows) => rows.loading);
  const extensionsError =
    Object.values(extensionRows).find((rows) => rows.error)?.error ?? null;

  const key =
    target && rowsParent
      ? childRowsKey(target.formKey, rowsParent.value, entity.collection, rowsParent.field)
      : null;
  const shared = useFormStore((state) =>
    key === null ? undefined : state.childEdits[key]
  );
  const [local, setLocal] = useState<ChildRowEdits>(EMPTY_CHILD_EDITS);
  const [saving, setSaving] = useState(false);
  const edits = key === null ? local : (shared ?? EMPTY_CHILD_EDITS);

  /** Apply a change to the current edits (FormStore when joined, else local). */
  const write = (change: (current: ChildRowEdits) => ChildRowEdits) => {
    if (key === null || !target) {
      setLocal(change);
      return;
    }
    const current = useFormStore.getState().childEdits[key] ?? EMPTY_CHILD_EDITS;
    const next = change(current);
    if (next === current) return;
    useFormStore
      .getState()
      .setChildEdits(key, hasChildEdits(next) ? next : null);
    target.changed();
  };

  // Saved rows with their extensions: nested under the key, and flat `key.field`
  // values (what cells, edits and validation address).
  const extensionIds: Record<string, Record<string, string>> = {};
  const saved: ChildRow[] =
    extensions.length === 0
      ? stored
      : stored.map((row) => {
          const merged: ChildRow = { ...row };
          for (const ext of extensions) {
            if (!ext.readable) continue;
            const extRow = extensionRows[ext.key]?.byRecord.get(row.id) ?? null;
            merged[ext.key] = extRow;
            if (!extRow) continue;
            (extensionIds[row.id] ??= {})[ext.key] = extRow.id;
            for (const [field, value] of Object.entries(extRow)) {
              merged[extensionFieldName(ext.key, field)] = value;
            }
          }
          return merged;
        });
  const applied = applyChildEdits(saved, edits);
  const base = applied.base;
  const items =
    extensions.length === 0
      ? applied.items
      : applied.items.map((row) => {
          const patch = edits.changes[row.id];
          if (!patch) return row;
          const nested: ChildRow = { ...row };
          for (const [name, value] of Object.entries(patch)) {
            const split = splitExtensionField(name);
            if (!split) continue;
            const [extKey, field] = split;
            const current = nested[extKey];
            nested[extKey] = {
              ...(typeof current === 'object' && current !== null ? current : {}),
              [field]: value,
            };
          }
          return nested;
        });

  // The form validates and writes joined edits through this writer (it knows the
  // extensions and their existing rows). Stable object, latest values via a ref.
  const context: ChildRowsContext = {
    entity,
    ...(rowsParent && { parent: rowsParent }),
    extensions,
    extensionIds,
    // Edits are checked merged with their stored row (the resulting row).
    savedRows: new Map(saved.map((row) => [row.id, row])),
  };

  /** Owner entity and unprefixed name of a field key (`offer.price` → the extension). */
  const describe = (field: string) => {
    const split = splitExtensionField(field);
    const ext = split
      ? extensions.find((candidate) => candidate.key === split[0])
      : undefined;
    return ext && split
      ? { entity: ext.entity, field: split[1] }
      : { entity, field };
  };
  /** Translated messages of error kinds. */
  const messagesOf = (kinds: ChildRowErrorKinds) => {
    const messages: Record<string, Record<string, string>> = {};
    for (const [rowId, fields] of Object.entries(kinds)) {
      messages[rowId] = {};
      for (const [name, kind] of Object.entries(fields)) {
        const owner = describe(name);
        const ownerT = (key: string, options?: Record<string, unknown>) =>
          t(key, { ns: owner.entity.namespace, ...options });
        messages[rowId][name] = t(
          kind === 'required' ? 'crud:childRows.required' : 'crud:childRows.invalidValue',
          { field: translateFieldLabel(owner.field, owner.entity.fields[owner.field], ownerT) }
        );
      }
    }
    return messages;
  };
  const invalid = messagesOf(childEditsErrors(context, edits, caller));

  // Cells the last write refused, shown while their value is still the one sent.
  // Joined: in FormStore, so every instance on these rows (the table, a page button) shows them.
  const sharedRefused = useFormStore((state) =>
    key === null ? undefined : state.childRefused[key]
  );
  const [localRefused, setLocalRefused] = useState<ChildRefusedCells>({});
  const refusedCells = key === null ? localRefused : (sharedRefused ?? NO_REFUSED);
  const setRefusedCells = (cells: ChildRefusedCells) => {
    if (key === null) setLocalRefused(cells);
    else useFormStore.getState().setChildRefused(key, Object.keys(cells).length > 0 ? cells : null);
  };
  const itemsById = new Map(items.map((row) => [row.id, row]));
  const errors: Record<string, Record<string, string>> = {};
  for (const [id, cells] of Object.entries(refusedCells)) {
    for (const [cell, { sent, message }] of Object.entries(cells)) {
      if (Object.is(itemsById.get(id)?.[cell], sent)) (errors[id] ??= {})[cell] = message;
    }
  }
  for (const [id, fields] of Object.entries(invalid)) {
    errors[id] = { ...errors[id], ...fields };
  }

  /**
   * Write `submitted` (rows, then extensions linked to the rows' server ids) and
   * mark the refused cells (`refusalMessage`: the backend's i18n key, else the app
   * rule's code in the app's errors namespace, else the generic save failure; never
   * its raw text).
   */
  const writeEdits = async (
    current: { context: ChildRowsContext; caller: Caller; describe: typeof describe },
    submitted: ChildRowEdits,
    parentId?: string
  ): Promise<ChildRowsWriteResult> => {
    const service = getCrudServiceInstance();
    if (!service) throw new Error(t('crud:form.saveFailed'));
    const { parent: rowsOf } = current.context;
    if (rowsOf?.value === NEW_RECORD_ID && !parentId) {
      throw new Error(
        `useChildRows(${entity.name}): rows of a record being created need its server id (writer.write(edits, parentId)).`
      );
    }
    // The parent's server id when it was written in the same Save (a create form's
    // record, an added row of the list above): the rows are linked to it.
    const context =
      rowsOf && parentId && rowsOf.value !== parentId
        ? { ...current.context, parent: { field: rowsOf.field, value: parentId } }
        : current.context;
    const result = await writeChildEdits(
      context,
      submitted,
      current.caller,
      (collection, ops, schemas) =>
        service.bulk(collection, ops, bulkSchemasOf(schemas), { showSuccessToast: false, showErrorToast: false })
    );
    // The value each refused cell was sent with (an added row under its local id,
    // a written row whose extension was refused under its server id).
    const sentValues = (rowId: string): Record<string, unknown> => {
      const row = submitted.added.find((candidate) => candidate.id === rowId);
      return row
        ? { ...row, ...submitted.changes[rowId] }
        : { ...submitted.changes[rowId], ...result.promoted[rowId] };
    };
    const cells: ChildRefusedCells = {};
    for (const [rowId, refused] of Object.entries(result.refused)) {
      const values = sentValues(rowId);
      for (const [cell, refusal] of Object.entries(refused)) {
        const owner = current.describe(cell);
        const ownerT = (key: string, options?: Record<string, unknown>) =>
          t(key, { ns: owner.entity.namespace, ...options });
        (cells[rowId] ??= {})[cell] = {
          sent: values[cell],
          message: refusalMessage(t, refusal, errorsNamespace, {
            field: translateFieldLabel(owner.field, owner.entity.fields[owner.field], ownerT),
          }),
        };
      }
    }
    setRefusedCells(cells);
    return result;
  };

  const latest = useRef({ context, caller, messagesOf, describe, writeEdits });
  latest.current = { context, caller, messagesOf, describe, writeEdits };
  const [writer] = useState<ChildRowsWriter>(() => ({
    entity,
    describe: (field) => latest.current.describe(field),
    errors: (submitted) =>
      latest.current.messagesOf(
        childEditsErrors(latest.current.context, submitted, latest.current.caller)
      ),
    write: (submitted, parentId) => latest.current.writeEdits(latest.current, submitted, parentId),
  }));
  useEffect(() => {
    if (key === null) return;
    const store = useFormStore.getState();
    store.setChildWriter(key, writer);
    // Edits read back from the form's draft: validated here, where the entity,
    // the parent and the extensions are known.
    const raw = store.childDrafts[key];
    if (raw === undefined) return;
    store.setChildDraft(key, null);
    try {
      const restored = parseChildEdits(latest.current.context, raw, latest.current.caller);
      store.setChildEdits(key, hasChildEdits(restored) ? restored : null);
    } catch (error) {
      // Not this page's shape (older version, edited storage): keep the saved rows.
      console.warn(`[useChildRows] ${entity.collection}: draft rows rejected`, error);
    }
  }, [key, writer, entity.collection]);

  // Its rows, for the lists of their own child rows (they join the same form).
  const rowIds = items.map((row) => row.id).join('\u0000');
  const addedIds = edits.added.map((row) => row.id).join('\u0000');
  const formKey = target?.formKey ?? null;
  useEffect(() => {
    if (key === null || formKey === null) return;
    useFormStore.getState().setChildList(key, {
      formKey,
      collection: entity.collection,
      rowIds: rowIds === '' ? [] : rowIds.split('\u0000'),
      addedIds: addedIds === '' ? [] : addedIds.split('\u0000'),
    });
    return () => useFormStore.getState().setChildList(key, null);
  }, [key, formKey, entity.collection, rowIds, addedIds]);

  // Settle edits against the saved rows once loaded, and after every refetch
  // (a partly failed write leaves only what was not written). Not while a write
  // is in flight: its optimistic cache would look written before the server answers.
  const loaded = listLoaded && !extensionsLoading;
  const submitting = target ? target.submitting : saving;
  useEffect(() => {
    if (!loaded || submitting) return;
    write((current) => reconcileChildEdits(current, saved));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- why: `write` / `saved` are rebuilt each render; their sources are listed
  }, [loaded, submitting, stored, extensionRows, key, target]);

  const requireParent = (): void => {
    if (parentId === null && key === null) {
      throw new Error(
        `useChildRows(${entity.name}): the parent record is not created yet (parent.value is null).`
      );
    }
  };

  /** Extension fields the viewer may write on a row (create: the extension is missing). */
  const extensionAllowed = (rowId: string | null): Set<string> =>
    new Set(
      extensions.flatMap((ext) => [
        ...extensionWritable(
          ext,
          caller,
          rowId !== null && extensionIds[rowId]?.[ext.key] ? 'edit' : 'create'
        ),
      ])
    );

  const add = (values: Array<Record<string, unknown>>): string[] => {
    requireParent();
    if (!access.create) {
      throw new Error(`useChildRows(${entity.name}): the viewer may not add rows.`);
    }
    const own = writableFields(entity, caller, 'create');
    const allowed = new Set([...own, ...extensionAllowed(null)]);
    for (const row of values) {
      const denied = Object.keys(row).filter(
        (name) => name !== parent?.field && !allowed.has(name)
      );
      if (denied.length > 0) {
        throw new Error(
          `useChildRows(${entity.name}): fields not writable on create: ${denied.join(', ')}.`
        );
      }
    }
    const defaults = buildSchemaDefaults(entity, own);
    const rows = values.map((row) => ({
      ...defaults,
      ...row,
      id: generateUUID(),
      ...(rowsParent && { [rowsParent.field]: rowsParent.value }),
    }));
    write((current) => ({ ...current, added: [...current.added, ...rows] }));
    return rows.map((row) => row.id);
  };

  const update = (id: string, patch: Record<string, unknown>) => {
    requireParent();
    const row = base.find((candidate) => candidate.id === id);
    if (!row) {
      throw new Error(`useChildRows(${entity.name}): no row "${id}".`);
    }
    const isAdded = edits.added.some((candidate) => candidate.id === id);
    const ownPatch = Object.keys(patch).some((name) => !splitExtensionField(name));
    if (ownPatch && !(isAdded ? access.create : access.update)) {
      throw new Error(`useChildRows(${entity.name}): the viewer may not edit rows.`);
    }
    const allowed = new Set([
      ...writableFields(entity, caller, isAdded ? 'create' : 'edit', row),
      ...extensionAllowed(isAdded ? null : id),
    ]);
    const denied = Object.keys(patch).filter((name) => !allowed.has(name));
    if (denied.length > 0) {
      throw new Error(
        `useChildRows(${entity.name}): fields not writable: ${denied.join(', ')}.`
      );
    }
    write((current) => setChildValues(current, row, patch));
  };

  const deleteRows = (ids: readonly string[]) => {
    const addedIds = new Set(edits.added.map((row) => row.id));
    if (!access.delete && ids.some((id) => !addedIds.has(id))) {
      throw new Error(`useChildRows(${entity.name}): the viewer may not delete rows.`);
    }
    write((current) => removeChildRows(current, ids));
  };

  // CRUD rule 3: a saved row gets `{ status: 'deleted' }` on Save (no other field is
  // validated); an added row is dropped.
  const remove = (ids: readonly string[]) => {
    const addedIds = new Set(edits.added.map((row) => row.id));
    const saved = ids.filter((id) => !addedIds.has(id));
    if (saved.length > 0 && !access.update) {
      throw new Error(`useChildRows(${entity.name}): the viewer may not remove rows.`);
    }
    const rows = saved.map((id) => {
      const row = base.find((candidate) => candidate.id === id);
      if (!row) throw new Error(`useChildRows(${entity.name}): no row "${id}".`);
      return row;
    });
    write((current) =>
      rows.reduce(
        (next, row) => setChildValues(next, row, { status: REMOVED_STATUS }),
        removeChildRows(current, ids.filter((id) => addedIds.has(id)))
      )
    );
  };

  const discard = () => {
    setRefusedCells({});
    write(() => EMPTY_CHILD_EDITS);
  };

  const save = async (): Promise<ChildRowsSaveResult> => {
    if (target) {
      throw new Error(
        `useChildRows(${entity.name}).save(): the rows are joined to the form open on the parent; its Save writes them.`
      );
    }
    requireParent();
    // Exactly what this save sends: rows with invalid cells stay (the cells show why).
    const skip = new Set(Object.keys(invalid));
    const submitted: ChildRowEdits = {
      changes: Object.fromEntries(Object.entries(local.changes).filter(([id]) => !skip.has(id))),
      added: local.added.filter((row) => !skip.has(row.id)),
      removed: local.removed,
    };
    let saved = 0;
    let refused = 0;
    if (hasChildEdits(submitted)) {
      setSaving(true);
      try {
        const result = await writeEdits(latest.current, submitted);
        setLocal((current) => settleChildEdits(current, result));
        refused = Object.keys(result.refused).length;
        const rows = new Set([
          ...submitted.added.map((row) => row.id),
          ...Object.keys(submitted.changes),
          ...submitted.removed,
        ]);
        saved = rows.size - refused;
      } finally {
        setSaving(false);
      }
    }
    // One message per save.
    const reasons = [
      ...(refused > 0 ? [t('crud:messages.bulkPartialError', { count: refused })] : []),
      ...(skip.size > 0 ? [t('crud:childRows.invalidRows', { count: skip.size })] : []),
    ];
    if (reasons.length > 0) toast(refused > 0 ? 'error' : 'warning', reasons.join(' '));
    else if (saved > 0) {
      toast(
        'success',
        t('crud:messages.updateSuccess', {
          entity: t('name', { ns: entity.namespace, defaultValue: entity.name }),
        })
      );
    }
    return { saved, refused, skipped: skip.size };
  };

  return {
    items,
    base,
    edits,
    pendingCount: countChildEdits(edits),
    hasEdits: hasChildEdits(edits),
    errors,
    add,
    update,
    remove,
    delete: deleteRows,
    discard,
    save,
    refresh: list.refresh,
    loading: hasRows && (list.loading || extensionsLoading),
    error: list.error ?? extensionsError,
    joined: key !== null,
    access,
    extensionFields: extensions.flatMap((ext) =>
      extensionFields(ext, caller, 'edit')
    ),
  };
}
