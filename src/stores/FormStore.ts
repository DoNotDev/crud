'use client';
// packages/features/crud/src/stores/FormStore.ts

/**
 * @fileoverview Form Store - Form submission state machine + draft persistence
 * @description Zustand store for tracking form submission states with immediate feedback.
 * Provides automatic loading state management without manual props.
 * Persists form drafts via Zustand persist middleware (only drafts, not transient state).
 * Owns each mounted entity form's editor (`editors`): its draft session (open, merge,
 * autosave, restore, discard), page-state slots and submit lock; `useEntityForm` keeps
 * the React Hook Form wiring.
 *
 * **State Machine:**
 * idle → uploading → validating → submitting → success/error → idle
 *
 * @version 0.2.0
 * @since 0.0.1
 * @author AMBROISE PARK Consulting
 */

import { createDoNotDevStore, guestCaller, onQueryCacheIdentityChange } from '@donotdev/core';
import type { AnyEntity, Caller } from '@donotdev/core';

import { hasChildEdits, isRecord } from '../forms/childRows';
import type { ChildRowsWriteResult } from '../forms/childRows';
import type { FormDraftSlot } from '../forms/hooks/useFormDraftState';

/**
 * Form status states
 * Represents the current phase of form submission
 */
export type FormStatus =
  | 'idle'
  | 'uploading'
  | 'validating'
  | 'submitting'
  | 'success'
  | 'error';

/**
 * Individual form state (transient - NOT persisted)
 */
interface FormState {
  status: FormStatus;
  error: string | null;
  /**
   * What was thrown, kept in memory only (never persisted), so a page can show a
   * detailed error after an optimistic leave returned it to the record.
   */
  errorCause: unknown;
  uploadProgress: number; // 0-100
  isDirty: boolean; // Whether form has unsaved changes
}

/**
 * Draft data persisted to storage
 */
export interface DraftData {
  data: Record<string, unknown>;
  savedAt: number;
  entityName: string;
  documentId?: string;
  /** Page state kept with the form (useFormDraftState), keyed by slot name */
  extras?: Record<string, unknown>;
}

/**
 * `OpenRecordForm.recordId` of a create form: the record it writes has no id
 * until the server assigns one. Child rows with `parent.value: null` join it.
 * A key only, never written.
 */
export const NEW_RECORD_ID = '\u0001new';

/**
 * A form open on a record, registered by `useEntityForm` while mounted
 * (transient): an edit form on its record, a create form on {@link NEW_RECORD_ID}.
 * Child rows of that record (`useChildRows`) join the latest one.
 */
export interface OpenRecordForm {
  /** Unique per mounted form instance */
  formKey: string;
  /** Collection of the edited record */
  collection: string;
  /** Id of the edited record; {@link NEW_RECORD_ID} for a create form */
  recordId: string;
  /** Who fills the form (joined rows follow the same entity rules) */
  caller: Caller;
  /** True while the form's submit is in flight (joined rows are not reconciled meanwhile) */
  submitting: boolean;
  /** Schedules the form's draft autosave (joined edits live in its draft) */
  changed: () => void;
}

/**
 * A joined child list's rows, registered by `useChildRows` while mounted
 * (transient): the child rows of one of its rows (a grandchild list, e.g. the
 * contents of an offer listed on its product's page) join the same form.
 */
export interface JoinedChildList {
  /** The form the list joined */
  formKey: string;
  /** The child collection */
  collection: string;
  /** Ids of its rows shown (saved, and added under local ids) */
  rowIds: readonly string[];
  /** Local ids of its added rows (not written yet) */
  addedIds: readonly string[];
}

/**
 * Cells a write refused, by row id and cell: the value sent and the message shown
 * while the cell still holds that value.
 */
export type ChildRefusedCells = Record<string, Record<string, { sent: unknown; message: string }>>;

/**
 * Unsaved edits of one child list (`useChildRows`): JSON, kept in the form's draft.
 */
export interface ChildRowEdits {
  /** Field values by row id, over the saved row (or the added row) */
  changes: Record<string, Record<string, unknown>>;
  /** New rows, under local ids (cache keys only: the server assigns the record id) */
  added: Array<Record<string, unknown> & { id: string }>;
  /** Ids of saved rows to delete */
  removed: string[];
}

/**
 * How a joined child list validates and writes its edits, registered by
 * `useChildRows` (it knows the entity, the parent, the 1:1 extensions and their
 * existing rows). The form calls it at submit with the edits it submits.
 */
export interface ChildRowsWriter {
  /** The child entity (labels of reported fields) */
  entity: AnyEntity;
  /** Entity and unprefixed field of a reported field (`offer.price` → the extension) */
  describe: (field: string) => { entity: AnyEntity; field: string };
  /** Invalid fields of `edits` by row id (fields of extensions prefixed), translated messages */
  errors: (edits: ChildRowEdits) => Record<string, Record<string, string>>;
  /**
   * Write `edits` (rows, then extensions linked to the rows' server ids), saving
   * as much as it can; the list marks refused cells. Never rejects for a
   * refused row: see the result (`settleChildEdits` applies it). `parentId`: the
   * parent's server id, required when the rows joined a create form.
   */
  write: (edits: ChildRowEdits, parentId?: string) => Promise<ChildRowsWriteResult>;
}

/** One child list joined to a form, with edits ({@link FormStoreActions.joinedRows}). */
export interface JoinedRows {
  /** `childEdits` key */
  key: string;
  /** The child collection (from the key) */
  collection: string;
  /** The child's field pointing at its parent (from the key) */
  field: string;
  /** Its parent: the form's record, or a row of another joined list (from the key) */
  recordId: string;
  /** How it validates and writes (registered by its useChildRows) */
  writer: ChildRowsWriter;
  /** Its unsaved edits */
  edits: ChildRowEdits;
}

/** What a mounted `useEntityForm` hands its editor at every commit ({@link FormStoreActions.follow}). */
export interface FormEditorCommit {
  /** Draft key of the record the form is open on; null while its initial values load (closed) */
  draftKey: string | null;
  /** Its open record: the edited id, {@link NEW_RECORD_ID} on create, none on an edit without id */
  recordId: string | undefined;
  /** Collection of the edited record */
  collection: string;
  /** Who fills the form (joined rows follow the same entity rules) */
  caller: Caller;
  /** Entity name saved with the draft */
  entityName: string;
  /** Edit: the form follows its stored row (merge); create: it does not */
  follows: boolean;
  /** The form's initial values (edit: the stored row projected), undefined while loading */
  values: Record<string, unknown> | undefined;
  /** The stored rows the form reflects (the record, its extension rows): the versions a save sends */
  reflected: { record: unknown; extensions: unknown[] };
  /** The form's values as its draft keeps them */
  read: () => Record<string, unknown>;
  /** A form field differs from its base */
  dirty: () => boolean;
}

/** A page-state value the user set (`useFormDraftState`). */
export interface PageStateEdit {
  /** The value (JSON by contract) */
  value: unknown;
  /**
   * Saved by a submit: no longer an edit. The live `initial` (as JSON) it was saved over:
   * the value stays shown until that one changes, then the slot follows it again.
   */
  savedOver?: string;
}

/** A mounted entity form's editor (transient), keyed by its form key: the last commit, plus its session. */
export interface FormEditor extends FormEditorCommit {
  /** Merges in back-to-back commits (the merge loop guard) */
  merges: number;
  /** Page-state slots (useFormDraftState) mounted, by name */
  slots: Record<string, FormDraftSlot>;
  /** What the user changed in the page state, by slot name (no entry: the slot shows its live `initial`) */
  pageState: Record<string, PageStateEdit>;
  /** Extras of the restored draft not applied yet: a slot registering later gets its value */
  restored?: Record<string, unknown>;
  /** The stored row a restored draft was edited from: its base version, saved with it again */
  draftBase?: Record<string, unknown>;
  /** A restored draft waiting for its check, once the page's slots registered */
  check?: { base: Record<string, unknown>; conflict: boolean };
  /** The pending autosave, and the `draftsEpoch` it was scheduled in */
  save?: { timer: ReturnType<typeof setTimeout>; epoch: number };
  /** The submit in flight (the submit lock) */
  submit?: {
    /** Aborted by cancel and unmount */
    controller: AbortController;
    /** Joined rows it carries (snapshot) */
    rows: JoinedRows[];
    /** The values it writes (extensions included), once validated and uploaded */
    data?: Record<string, unknown>;
    /** Page-state slot values as submitted (JSON: later edits must not alias them) */
    slots: Record<string, string>;
    /** Whether `writePending()` was called during it */
    wrote: boolean;
  };
  /** Server id of the record a create wrote while the rest of its Save was refused: the retry updates it */
  createdId?: string;
  /** Unmounted with its submit in flight: dropped when that submit ends */
  closed?: boolean;
}

/**
 * Form store state interface
 */
export interface FormStoreState {
  /** Form states keyed by formId (transient) */
  forms: Record<string, FormState>;
  /** Draft data keyed by draftKey (persisted) */
  drafts: Record<string, DraftData>;
  /** Bumped by clearAllDrafts: open forms drop their pending autosave (transient) */
  draftsEpoch: number;
  /** Edit forms open on a record, in opening order: the last one wins (transient) */
  openRecords: OpenRecordForm[];
  /** Joined child rows' edits keyed by `childRowsKey()` (transient; persisted through the form's draft) */
  childEdits: Record<string, ChildRowEdits>;
  /** Writers of the joined child lists, keyed by `childRowsKey()` (transient) */
  childWriters: Record<string, ChildRowsWriter>;
  /** Rows of the joined child lists, keyed by `childRowsKey()` (transient) */
  childLists: Record<string, JoinedChildList>;
  /** Cells the last write refused, per joined child list, keyed by `childRowsKey()` (transient: every instance on the rows shows them) */
  childRefused: Record<string, ChildRefusedCells>;
  /** Joined edits read back from a draft, not parsed yet (`useChildRows` validates them), keyed by `childRowsKey()` */
  childDrafts: Record<string, unknown>;
  /** Mounted entity forms' upload targets, keyed by formId (transient) */
  uploadTargets: Record<string, FormUploadTarget>;
  /** Mounted entity forms' editors, keyed by form key (transient) */
  editors: Record<string, FormEditor>;
}

/**
 * What an entity form's upload fields store their files under (`useUploadFolder`): the form's
 * entity, its 1:1 extensions' entities by key (fields `key.field`), the form's values (the
 * owner folder is the row owner's id, the entity's first owner field) and the caller (the
 * owner when that field has no value yet, a create). Registered by `useEntityForm` under its
 * `formId`.
 */
export interface FormUploadTarget {
  /** The form's entity */
  entity: AnyEntity;
  /** Entities of the form's extensions, by extension key */
  extensions: Readonly<Record<string, AnyEntity>>;
  /** Who fills the form */
  caller: Caller;
  /** The form's current value at a field path (`createdById`, `offer.createdById`) */
  getValue: (path: string) => unknown;
}

/**
 * Form store actions interface
 */
export interface FormStoreActions {
  // State transitions
  /** Start form submission - called immediately on click (before validation) */
  startSubmit: (formId: string) => void;
  /** Set uploading state with progress */
  setUploading: (formId: string, progress: number) => void;
  /** Set validating state */
  setValidating: (formId: string) => void;
  /** Set submitting state (server call in progress) */
  setSubmitting: (formId: string) => void;
  /** Set success state */
  setSuccess: (formId: string) => void;
  /** Set error state (cause: what was thrown, in memory only) */
  setError: (formId: string, error: string, cause?: unknown) => void;
  /** Dismiss error and reset to idle */
  dismissError: (formId: string) => void;
  /** Reset form to idle state */
  reset: (formId: string) => void;
  /** Clean up form state (on unmount) */
  cleanup: (formId: string) => void;

  // Dirty state management
  /** Set form dirty state */
  setIsDirty: (formId: string, isDirty: boolean) => void;
  /** Check if any form is dirty */
  hasDirtyForms: () => boolean;
  /** Get all dirty form IDs */
  getDirtyFormIds: () => string[];

  // Draft persistence
  /** Save draft data (extras: page state from useFormDraftState) */
  saveDraft: (
    key: string,
    data: Record<string, unknown>,
    entityName: string,
    documentId?: string,
    extras?: Record<string, unknown>
  ) => void;
  /** Load draft data */
  loadDraft: (key: string) => DraftData | null;
  /** Clear a single draft */
  clearDraft: (key: string) => void;
  /** Check if draft exists */
  hasDraft: (key: string) => boolean;
  /** Remove drafts older than maxAgeMs (default: 7 days) */
  clearStaleDrafts: (maxAgeMs?: number) => void;
  /**
   * Remove every draft and bump `draftsEpoch`, so open forms drop their pending
   * autosave instead of writing it back. Called on sign-out.
   */
  clearAllDrafts: () => void;

  // Open records + joined child rows (transient)
  /**
   * Register an open edit form, or update the one with the same `formKey` in
   * place (keeps its opening order).
   */
  openRecord: (form: OpenRecordForm) => void;
  /** Update a registered form (no-op when it is not registered). */
  updateOpenRecord: (
    formKey: string,
    patch: Partial<Pick<OpenRecordForm, 'caller' | 'submitting'>>
  ) => void;
  /** Unregister a form and drop its joined edits (its draft keeps them). */
  closeRecord: (formKey: string) => void;
  /** Set (or clear with `null`) one joined child list's edits. */
  setChildEdits: (key: string, edits: ChildRowEdits | null) => void;
  /** Register (or clear with `null`) one joined child list's writer. */
  setChildWriter: (key: string, writer: ChildRowsWriter | null) => void;
  /** Register (or clear with `null`) one joined child list's rows. */
  setChildList: (key: string, list: JoinedChildList | null) => void;
  /** Set (or clear with `null`) the cells the last write of one joined child list refused. */
  setChildRefused: (key: string, cells: ChildRefusedCells | null) => void;
  /** Keep (or clear with `null`) one joined child list's raw draft edits. */
  setChildDraft: (key: string, raw: unknown) => void;

  // Upload targets (transient, keyed by formId)
  /**
   * Register a form's upload target, or clear it with `null`; `expected` clears it only when it
   * is still that one (another form of the same formId took it over).
   */
  setUploadTarget: (formId: string, target: FormUploadTarget | null, expected?: FormUploadTarget) => void;

  // Entity form editors (transient, keyed by the form key of useEntityForm)
  /** A form's editor (a closed one when it has none yet). */
  editor: (formKey: string) => FormEditor;
  /** Update a form's editor. */
  updateEditor: (formKey: string, patch: Partial<FormEditor>) => void;
  /**
   * A form's commit: leaving a draft key writes its pending save, the open record
   * follows `recordId`. Returns `'open'` (new draft key, or loaded again: reset, then
   * restore its draft), `'merge'` (edit, new stored values) or null. Throws when merges
   * chain over back-to-back commits (a value computed at every render).
   */
  follow: (formKey: string, commit: FormEditorCommit) => 'open' | 'merge' | null;
  /** Restore the open key's draft: its extras applied, its check queued; returns its field values. */
  restoreDraft: (formKey: string, base: Record<string, unknown>) => Record<string, unknown> | undefined;
  /** Check the restored draft: true when it holds edits, else it is cleared. */
  checkRestored: (formKey: string) => boolean;
  /** Discard the form's edits: its draft, page-state slots, joined rows, restored base. */
  discardEdits: (formKey: string) => void;
  /** Register a page-state slot (it gets its restored value); returns its unregister function. */
  registerSlot: (formKey: string, key: string, slot: FormDraftSlot) => () => void;
  /** The user set a page-state value: an edit, autosaved; the slot's `initial` again: none. */
  setPageState: (formKey: string, key: string, value: unknown) => void;
  /** Debounced draft write (nothing while the form is closed). */
  scheduleSave: (formKey: string) => void;
  /** The form's joined child lists with edits, with the writer their useChildRows registered. */
  joinedRows: (formKey: string) => JoinedRows[];
  /** Take the submit lock for a validated submit carrying `rows`; returns its controller. */
  lockSubmit: (formKey: string, rows: JoinedRows[]) => AbortController;
  /** The submit writes `data`: draft written now, slots snapshot, the open record submitting. */
  writeSubmit: (formKey: string, data: Record<string, unknown>) => void;
  /** The write succeeded: edits made since stay as a draft without base row; none: it is cleared. */
  submitSucceeded: (formKey: string) => void;
  /** End the submit of `controller` (when still the form's): lock released, record not submitting. */
  unlockSubmit: (formKey: string, controller: AbortController) => void;
  /** Abort the submit in flight and release the lock. */
  cancelSubmit: (formKey: string) => void;
  /** Unmount: write the pending save, close the record, drop the editor (after its submit). */
  closeEditor: (formKey: string) => void;

  // Getters
  /** Get form status */
  getStatus: (formId: string) => FormStatus;
  /** Check if form is in any loading state */
  isLoading: (formId: string) => boolean;
  /** Get upload progress */
  getUploadProgress: (formId: string) => number;
  /** Get error message */
  getError: (formId: string) => string | null;
  /** Check if form is dirty */
  getIsDirty: (formId: string) => boolean;
}

const initialFormState: FormState = {
  status: 'idle',
  error: null,
  errorCause: null,
  uploadProgress: 0,
  isDirty: false,
};

/** Default stale draft age: 7 days */
const STALE_DRAFT_AGE = 7 * 24 * 60 * 60 * 1000;

/** Debounce of the draft autosave */
const DRAFT_SAVE_DELAY = 3000;

/**
 * Merges of a new stored row in back-to-back commits (each caused by the previous
 * merge's re-render) at which the edit form stops: React's `NESTED_UPDATE_LIMIT`.
 */
const MERGE_LOOP_LIMIT = 50;

/** Draft extras key of the joined child rows' edits: `{ [collection]: { [field]: edits } }`. */
const CHILD_ROWS_EXTRA = '@childRows';

/**
 * Draft extras key of the edits of child rows of joined rows (a grandchild list):
 * `{ [rowId]: { [collection]: { [field]: edits } } }`.
 */
const NESTED_CHILD_ROWS_EXTRA = '@nestedChildRows';

/** Draft extras key of the stored row the edit started from (the draft's base version). */
const RECORD_EXTRA = '@record';

/** The editor of a form before its first commit. */
const CLOSED_EDITOR: FormEditor = {
  draftKey: null,
  recordId: undefined,
  collection: '',
  caller: guestCaller(),
  entityName: '',
  follows: false,
  values: undefined,
  reflected: { record: undefined, extensions: [] },
  read: () => ({}),
  dirty: () => false,
  merges: 0,
  slots: {},
  pageState: {},
};

/** An object, or undefined when it is empty. */
const orNone = <T extends object>(value: T): T | undefined =>
  Object.keys(value).length > 0 ? value : undefined;

/** Page-state values are JSON by contract: compared as JSON. */
const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** A stored row's version: its `updatedAt` (technical field of every entity). */
export function baseVersion(row: unknown): unknown {
  return isRecord(row) ? row.updatedAt : undefined;
}

/**
 * The merge loop error: the entity's collection, the record id, the fields whose value
 * differs between the last two stored rows (the value computed during render), the fix.
 */
function mergeLoopMessage(
  collection: string,
  previous: Record<string, unknown> | undefined,
  current: Record<string, unknown>
): string {
  const keys = new Set([...Object.keys(previous ?? {}), ...Object.keys(current)]);
  const changed = [...keys].filter(
    (key) => JSON.stringify(previous?.[key]) !== JSON.stringify(current[key])
  );
  return (
    `[dndev] useEntityForm "${collection}" (record ${(current.id as string | undefined) ?? 'without id'}): the stored row ` +
    `changes at every render (fields: ${changed.join(', ')}), so the form merges it ` +
    `without end. A value computed during render in defaultValues (e.g. new Date()): ` +
    `compute it once (useState) or keep it out of defaultValues.`
  );
}

/**
 * Form store for managing form submission states and draft persistence
 *
 * @example
 * ```tsx
 * const formId = useId();
 * const isLoading = useFormStore((s) => s.isLoading(formId));
 * const status = useFormStore((s) => s.getStatus(formId));
 * ```
 */
export const useFormStore = createDoNotDevStore<
  FormStoreState & FormStoreActions
>({
  name: 'form-store',
  lifecycle: false,

  createStore: (set, get) => {
    // Per-formId timers — cleared in cleanup() to prevent post-unmount side effects
    const successTimers = new Map<string, ReturnType<typeof setTimeout>>();
    const watchdogTimers = new Map<string, ReturnType<typeof setTimeout>>();

    /** Default watchdog timeout: 45 seconds */
    const WATCHDOG_TIMEOUT = 45_000;

    /** Clear all timers for a given formId */
    const clearAllTimers = (formId: string) => {
      for (const map of [successTimers, watchdogTimers]) {
        const handle = map.get(formId);
        if (handle !== undefined) {
          clearTimeout(handle);
          map.delete(formId);
        }
      }
    };

    // ===================================================================
    // Entity form editors: internals
    // ===================================================================

    /** Set an editor's fields (created closed when missing). */
    const patch = (formKey: string, fields: Partial<FormEditor>) =>
      set((state) => ({
        editors: {
          ...state.editors,
          [formKey]: { ...(state.editors[formKey] ?? CLOSED_EDITOR), ...fields },
        },
      }));

    /**
     * Keys of the lists joined to a form in an entries map (`[key, collection, field,
     * recordId]`): its record's child lists, and the lists of their rows' own rows
     * (closing the record drops them).
     */
    const ownKeys = (
      formKey: string,
      entries: Record<string, unknown>
    ): Array<[string, string, string, string]> =>
      Object.keys(entries).flatMap((key) => {
        const [owner, recordId, collection, field] = key.split('\u0000');
        return owner === formKey && recordId && collection && field
          ? [[key, collection, field, recordId] as [string, string, string, string]]
          : [];
      });

    /**
     * Joined edits as the draft keeps them (parsed ones, and ones read back but not
     * parsed yet: no list mounted), or undefined when there are none.
     */
    const childRowsExtras = (formKey: string): Record<string, unknown> | undefined => {
      const { childEdits, childDrafts } = get();
      const openRecordId = get().editor(formKey).recordId;
      // The record's lists by collection and field; the lists of its rows' rows by row first.
      const own: Record<string, Record<string, unknown>> = {};
      const nested: Record<string, Record<string, Record<string, unknown>>> = {};
      const put = (recordId: string, collection: string, field: string, value: unknown) => {
        const byCollection = recordId === openRecordId ? own : (nested[recordId] ??= {});
        byCollection[collection] = { ...byCollection[collection], [field]: value };
      };
      for (const [key, collection, field, recordId] of ownKeys(formKey, childDrafts)) {
        put(recordId, collection, field, childDrafts[key]);
      }
      for (const [key, collection, field, recordId] of ownKeys(formKey, childEdits)) {
        const edits = childEdits[key]!;
        if (hasChildEdits(edits)) put(recordId, collection, field, edits);
      }
      return orNone({
        ...(orNone(own) && { [CHILD_ROWS_EXTRA]: own }),
        ...(orNone(nested) && { [NESTED_CHILD_ROWS_EXTRA]: nested }),
      });
    };

    /**
     * Joined edits read back from a draft (untrusted): the record's lists, and the lists
     * of its rows' rows by row id (ids without the key separator only). Kept raw until
     * the list's useChildRows validates them with the child entity's rules and extensions.
     */
    const restoreChildRows = (formKey: string, extras: Record<string, unknown>) => {
      const { recordId } = get().editor(formKey);
      const own = extras[CHILD_ROWS_EXTRA];
      const nested = extras[NESTED_CHILD_ROWS_EXTRA];
      if ((own !== undefined && !isRecord(own)) || (nested !== undefined && !isRecord(nested))) {
        console.warn('[useEntityForm] draft child rows rejected: not an object');
      }
      const lists = [
        ...(recordId && isRecord(own) ? [[recordId, own] as const] : []),
        ...Object.entries(isRecord(nested) ? nested : {}).filter(
          ([rowId]) => rowId !== '' && !rowId.includes('\u0000')
        ),
      ];
      for (const [parentId, byCollection] of lists) {
        for (const [collection, byField] of Object.entries(isRecord(byCollection) ? byCollection : {})) {
          if (!isRecord(byField)) continue;
          for (const [field, value] of Object.entries(byField)) {
            get().setChildDraft(childRowsKey(formKey, parentId, collection, field), value);
          }
        }
      }
    };

    /** The page-state values that are edits: set by the user, not saved, not the live `initial`. */
    const pageEdits = (e: FormEditor): Record<string, unknown> =>
      Object.fromEntries(
        Object.entries(e.pageState).flatMap(([key, { value, savedOver }]) => {
          const slot = e.slots[key];
          const edited = savedOver === undefined && !(slot && sameJson(value, slot.initial()));
          return edited ? [[key, value]] : [];
        })
      );

    /** Apply the restored draft's value to a mounted slot, once (untrusted: parsed by the page). */
    const restoreSlot = (formKey: string, key: string, slot: FormDraftSlot) => {
      const e = get().editor(formKey);
      if (!e.restored || !(key in e.restored)) return;
      const { [key]: raw, ...restored } = e.restored;
      patch(formKey, { restored });
      let value: unknown;
      try {
        value = slot.parse(raw);
      } catch (error) {
        // Not this page's shape (older version, edited storage): keep initial.
        console.warn(`[useFormDraftState] ${key}: draft value rejected`, error);
        return;
      }
      patch(formKey, { pageState: { ...e.pageState, [key]: { value } } });
    };

    /**
     * The one draft rule: the page holds an edit when a field is dirty, a page-state slot
     * is edited or a joined child list has edits. Only then does a draft exist.
     */
    const hasEdits = (formKey: string): boolean => {
      const e = get().editor(formKey);
      return (
        e.dirty() ||
        orNone(pageEdits(e)) !== undefined ||
        childRowsExtras(formKey) !== undefined
      );
    };

    /** Write the form's draft: values, page-state edits, joined rows and (`withBase`, edit) the base row. */
    const writeDraft = (formKey: string, withBase: boolean) => {
      const e = get().editor(formKey);
      if (!e.draftKey) return;
      const base = withBase && e.follows ? (e.draftBase ?? e.reflected.record) : undefined;
      const extras = { ...pageEdits(e), ...childRowsExtras(formKey), ...(base ? { [RECORD_EXTRA]: base } : {}) };
      get().saveDraft(e.draftKey, e.read(), e.entityName, e.follows ? e.recordId : undefined, orNone(extras));
    };

    /** Keep the form's draft while it holds edits; clear it once it holds none. */
    const persist = (formKey: string) => {
      const { draftKey } = get().editor(formKey);
      if (!draftKey) return;
      if (hasEdits(formKey)) writeDraft(formKey, true);
      else get().clearDraft(draftKey);
    };

    /** Cancel the pending autosave; returns it. */
    const cancelSave = (formKey: string) => {
      const save = get().editors[formKey]?.save;
      if (save) {
        clearTimeout(save.timer);
        patch(formKey, { save: undefined });
      }
      return save;
    };

    /**
     * Write the pending autosave now. Sign-out clears every draft (clearAllDrafts bumps
     * the epoch): an autosave scheduled before it is dropped, never written back for the
     * next person.
     */
    const flush = (formKey: string) => {
      const save = cancelSave(formKey);
      if (save?.epoch === get().draftsEpoch) persist(formKey);
    };

    /** Drop a form's editor. */
    const drop = (formKey: string) =>
      set((state) => {
        const { [formKey]: _, ...editors } = state.editors;
        return { editors };
      });

    return {
      forms: {},
      drafts: {},
      draftsEpoch: 0,
      openRecords: [],
      childEdits: {},
      childWriters: {},
      childLists: {},
      childRefused: {},
      childDrafts: {},
      uploadTargets: {},
      editors: {},

      // ===================================================================
      // State Transitions
      // ===================================================================

      startSubmit: (formId: string) => {
        clearAllTimers(formId);
        set((state) => {
          const form = state.forms[formId] || initialFormState;
          return {
            forms: {
              ...state.forms,
              [formId]: {
                ...form,
                status: 'uploading',
                error: null,
                errorCause: null,
                uploadProgress: 0,
              },
            },
          };
        });

        // Start watchdog timer — auto-error if stuck in loading state
        const handle = setTimeout(() => {
          watchdogTimers.delete(formId);
          const current = get().forms[formId];
          if (
            current &&
            (current.status === 'uploading' ||
              current.status === 'validating' ||
              current.status === 'submitting')
          ) {
            get().setError(formId, 'Operation timed out. Please try again.');
          }
        }, WATCHDOG_TIMEOUT);
        watchdogTimers.set(formId, handle);
      },

      setUploading: (formId: string, progress: number) => {
        set((state) => {
          const form = state.forms[formId] || initialFormState;
          return {
            forms: {
              ...state.forms,
              [formId]: {
                ...form,
                status: 'uploading',
                uploadProgress: Math.min(100, Math.max(0, progress)),
              },
            },
          };
        });
      },

      setValidating: (formId: string) => {
        set((state) => {
          const form = state.forms[formId] || initialFormState;
          return {
            forms: {
              ...state.forms,
              [formId]: {
                ...form,
                status: 'validating',
                uploadProgress: 100,
              },
            },
          };
        });
      },

      setSubmitting: (formId: string) => {
        set((state) => {
          const form = state.forms[formId] || initialFormState;
          return {
            forms: {
              ...state.forms,
              [formId]: {
                ...form,
                status: 'submitting',
              },
            },
          };
        });
      },

      setSuccess: (formId: string) => {
        // Clear watchdog — submission completed
        const existingWatchdog = watchdogTimers.get(formId);
        if (existingWatchdog !== undefined) {
          clearTimeout(existingWatchdog);
          watchdogTimers.delete(formId);
        }

        set((state) => {
          const form = state.forms[formId] || initialFormState;
          return {
            forms: {
              ...state.forms,
              [formId]: {
                ...form,
                status: 'success',
                error: null,
                errorCause: null,
              },
            },
          };
        });

        // Auto-reset to idle after brief success indication.
        // Cancel any previous timer for this formId (e.g. rapid double-submit).
        const existing = successTimers.get(formId);
        if (existing !== undefined) clearTimeout(existing);
        const handle = setTimeout(() => {
          successTimers.delete(formId);
          // Only reset if still in success state (error may have fired since)
          if (get().forms[formId]?.status === 'success') {
            get().reset(formId);
          }
        }, 1500);
        successTimers.set(formId, handle);
      },

      setError: (formId: string, error: string, cause?: unknown) => {
        // Clear watchdog — submission completed (with error)
        const existingWatchdog = watchdogTimers.get(formId);
        if (existingWatchdog !== undefined) {
          clearTimeout(existingWatchdog);
          watchdogTimers.delete(formId);
        }

        // Cancel any pending success timer (prevents clobbering error with reset)
        const existingSuccess = successTimers.get(formId);
        if (existingSuccess !== undefined) {
          clearTimeout(existingSuccess);
          successTimers.delete(formId);
        }

        console.warn(`[FormStore] ${formId}: ${error}`);

        set((state) => ({
          forms: {
            ...state.forms,
            [formId]: {
              ...(state.forms[formId] || initialFormState),
              status: 'error',
              error,
              errorCause: cause ?? null,
            },
          },
        }));
      },

      dismissError: (formId: string) => {
        if (get().forms[formId]?.status === 'error') {
          get().reset(formId);
        }
      },

      reset: (formId: string) => {
        clearAllTimers(formId);
        set((state) => ({
          forms: {
            ...state.forms,
            [formId]: { ...initialFormState },
          },
        }));
      },

      // ===================================================================
      // Dirty State Management
      // ===================================================================

      setIsDirty: (formId: string, isDirty: boolean) => {
        set((state) => {
          const form = state.forms[formId] || initialFormState;
          return {
            forms: {
              ...state.forms,
              [formId]: {
                ...form,
                isDirty,
              },
            },
          };
        });
      },

      hasDirtyForms: () => {
        const forms = get().forms;
        return Object.values(forms).some((form) => form.isDirty);
      },

      getDirtyFormIds: () => {
        const forms = get().forms;
        return Object.entries(forms)
          .filter(([_, form]) => form.isDirty)
          .map(([formId]) => formId);
      },

      cleanup: (formId: string) => {
        // Cancel ALL pending timers so they cannot fire after unmount
        clearAllTimers(formId);
        set((state) => {
          const { [formId]: _, ...remainingForms } = state.forms;
          return { forms: remainingForms };
        });
      },

      // ===================================================================
      // Draft Persistence
      // ===================================================================

      saveDraft: (
        key: string,
        data: Record<string, unknown>,
        entityName: string,
        documentId?: string,
        extras?: Record<string, unknown>
      ) => {
        set((state) => ({
          drafts: {
            ...state.drafts,
            [key]: {
              data,
              savedAt: Date.now(),
              entityName,
              documentId,
              ...(extras ? { extras } : {}),
            },
          },
        }));
      },

      loadDraft: (key: string) => {
        return get().drafts[key] ?? null;
      },

      clearDraft: (key: string) => {
        set((state) => {
          const { [key]: _, ...remainingDrafts } = state.drafts;
          return { drafts: remainingDrafts };
        });
      },

      hasDraft: (key: string) => {
        return key in get().drafts;
      },

      clearStaleDrafts: (maxAgeMs: number = STALE_DRAFT_AGE) => {
        const now = Date.now();
        set((state) => {
          const freshDrafts: Record<string, DraftData> = {};
          for (const [key, draft] of Object.entries(state.drafts)) {
            if (now - draft.savedAt < maxAgeMs) {
              freshDrafts[key] = draft;
            }
          }
          return { drafts: freshDrafts };
        });
      },

      clearAllDrafts: () => {
        set((state) => ({ drafts: {}, draftsEpoch: state.draftsEpoch + 1 }));
      },

      // ===================================================================
      // Open records + joined child rows (transient)
      // ===================================================================

      openRecord: (form: OpenRecordForm) => {
        set((state) => {
          const index = state.openRecords.findIndex(
            (entry) => entry.formKey === form.formKey
          );
          if (index === -1) {
            return { openRecords: [...state.openRecords, form] };
          }
          const openRecords = [...state.openRecords];
          openRecords[index] = form;
          return { openRecords };
        });
      },

      updateOpenRecord: (formKey, patch) => {
        set((state) => {
          const index = state.openRecords.findIndex(
            (entry) => entry.formKey === formKey
          );
          const current = state.openRecords[index];
          if (!current) return state;
          const next = { ...current, ...patch };
          if (
            next.caller === current.caller &&
            next.submitting === current.submitting
          ) {
            return state;
          }
          const openRecords = [...state.openRecords];
          openRecords[index] = next;
          return { openRecords };
        });
      },

      closeRecord: (formKey: string) => {
        set((state) => {
          const prefix = `${formKey}\u0000`;
          const keep = <V,>(entries: Record<string, V>) =>
            Object.fromEntries(
              Object.entries(entries).filter(([key]) => !key.startsWith(prefix))
            );
          return {
            openRecords: state.openRecords.filter(
              (entry) => entry.formKey !== formKey
            ),
            childEdits: keep(state.childEdits),
            childWriters: keep(state.childWriters),
            childLists: keep(state.childLists),
            childRefused: keep(state.childRefused),
            childDrafts: keep(state.childDrafts),
          };
        });
      },

      setChildEdits: (key: string, edits: ChildRowEdits | null) => {
        set((state) => {
          if (edits) {
            return { childEdits: { ...state.childEdits, [key]: edits } };
          }
          if (!(key in state.childEdits)) return state;
          const { [key]: _, ...childEdits } = state.childEdits;
          return { childEdits };
        });
      },

      setUploadTarget: (formId: string, target: FormUploadTarget | null, expected?: FormUploadTarget) => {
        set((state) => {
          if (target) return { uploadTargets: { ...state.uploadTargets, [formId]: target } };
          const current = state.uploadTargets[formId];
          if (!current || (expected !== undefined && current !== expected)) return state;
          const { [formId]: _, ...uploadTargets } = state.uploadTargets;
          return { uploadTargets };
        });
      },

      setChildWriter: (key: string, writer: ChildRowsWriter | null) => {
        set((state) => {
          if (writer) {
            return { childWriters: { ...state.childWriters, [key]: writer } };
          }
          if (!(key in state.childWriters)) return state;
          const { [key]: _, ...childWriters } = state.childWriters;
          return { childWriters };
        });
      },

      setChildList: (key: string, list: JoinedChildList | null) => {
        set((state) => {
          if (list) {
            return { childLists: { ...state.childLists, [key]: list } };
          }
          if (!(key in state.childLists)) return state;
          const { [key]: _, ...childLists } = state.childLists;
          return { childLists };
        });
      },

      setChildRefused: (key: string, cells: ChildRefusedCells | null) => {
        set((state) => {
          if (cells) {
            return { childRefused: { ...state.childRefused, [key]: cells } };
          }
          if (!(key in state.childRefused)) return state;
          const { [key]: _, ...childRefused } = state.childRefused;
          return { childRefused };
        });
      },

      setChildDraft: (key: string, raw: unknown) => {
        set((state) => {
          if (raw !== null) {
            return { childDrafts: { ...state.childDrafts, [key]: raw } };
          }
          if (!(key in state.childDrafts)) return state;
          const { [key]: _, ...childDrafts } = state.childDrafts;
          return { childDrafts };
        });
      },

      // ===================================================================
      // Entity form editors
      // ===================================================================

      editor: (formKey) => get().editors[formKey] ?? CLOSED_EDITOR,

      updateEditor: patch,

      follow: (formKey, commit) => {
        const e = get().editor(formKey);
        if (commit.draftKey !== e.draftKey) flush(formKey);
        if (commit.recordId !== e.recordId || commit.collection !== e.collection) {
          get().closeRecord(formKey);
          if (commit.recordId) {
            get().openRecord({
              formKey,
              collection: commit.collection,
              recordId: commit.recordId,
              caller: commit.caller,
              submitting: false,
              changed: () => get().scheduleSave(formKey),
            });
          }
        } else {
          get().updateOpenRecord(formKey, { caller: commit.caller });
        }
        // A merge is a change of the stored values (a new object with the same values is none).
        const changed =
          commit.values !== e.values && JSON.stringify(commit.values) !== JSON.stringify(e.values);
        const decision =
          commit.draftKey === null
            ? null
            : commit.draftKey !== e.draftKey
              ? 'open'
              : commit.follows && changed
                ? 'merge'
                : null;
        // A commit without a merge ends the merge chain.
        const merges = decision === 'merge' ? e.merges + 1 : 0;
        if (merges >= MERGE_LOOP_LIMIT) {
          throw new Error(mergeLoopMessage(commit.collection, e.values, commit.values!));
        }
        patch(formKey, {
          ...commit,
          merges,
          ...(decision === 'open' && { pageState: {}, restored: undefined, draftBase: undefined, check: undefined }),
        });
        return decision;
      },

      restoreDraft: (formKey, base) => {
        const e = get().editor(formKey);
        const draft = e.draftKey ? get().loadDraft(e.draftKey) : null;
        if (!draft) return;
        const { extras } = draft;
        // The stored row the draft was saved with (untrusted): its base only when it is this record.
        const raw = extras?.[RECORD_EXTRA];
        const sameRecord = isRecord(raw) && e.follows && !!e.recordId && raw.id === e.recordId;
        if (raw !== undefined && !sameRecord) {
          console.warn('[useEntityForm] draft record rejected: not the edited record');
        }
        patch(formKey, {
          restored: extras,
          draftBase: sameRecord ? raw : undefined,
          check: {
            base,
            conflict:
              e.follows && raw !== undefined && baseVersion(raw) !== baseVersion(e.reflected.record),
          },
        });
        for (const [key, slot] of Object.entries(e.slots)) restoreSlot(formKey, key, slot);
        if (extras) restoreChildRows(formKey, extras);
        return draft.data;
      },

      checkRestored: (formKey) => {
        const edited = hasEdits(formKey);
        // No edit against the base: nothing to restore, and its saved row is not the edit base.
        if (!edited) get().discardEdits(formKey);
        patch(formKey, { check: undefined });
        return edited;
      },

      discardEdits: (formKey) => {
        const e = get().editor(formKey);
        if (e.draftKey) get().clearDraft(e.draftKey);
        patch(formKey, { pageState: {}, restored: undefined, draftBase: undefined });
        for (const [key] of ownKeys(formKey, get().childEdits)) get().setChildEdits(key, null);
        for (const [key] of ownKeys(formKey, get().childDrafts)) get().setChildDraft(key, null);
      },

      registerSlot: (formKey, key, slot) => {
        const e = get().editor(formKey);
        patch(formKey, { slots: { ...e.slots, [key]: slot } });
        restoreSlot(formKey, key, slot);
        return () => {
          const current = get().editors[formKey];
          if (current?.slots[key] !== slot) return;
          const { [key]: _, ...slots } = current.slots;
          patch(formKey, { slots });
        };
      },

      setPageState: (formKey, key, value) => {
        const e = get().editors[formKey];
        if (!e) return;
        const { [key]: _, ...others } = e.pageState;
        const slot = e.slots[key];
        // While a submit writes another value, the stored one is an edit again: kept.
        const none = !e.submit && slot !== undefined && sameJson(value, slot.initial());
        patch(formKey, { pageState: none ? others : { ...others, [key]: { value } } });
        get().scheduleSave(formKey);
      },

      scheduleSave: (formKey) => {
        const e = get().editors[formKey];
        if (!e?.draftKey) return;
        if (e.save) clearTimeout(e.save.timer);
        patch(formKey, {
          save: { timer: setTimeout(() => flush(formKey), DRAFT_SAVE_DELAY), epoch: get().draftsEpoch },
        });
      },

      joinedRows: (formKey) => {
        const { childEdits, childWriters } = get();
        return ownKeys(formKey, childEdits).flatMap(([key, collection, field, recordId]) => {
          const edits = childEdits[key]!;
          if (!hasChildEdits(edits)) return [];
          const writer = childWriters[key];
          if (!writer) {
            throw new Error(
              `useEntityForm(${get().editor(formKey).entityName}): joined rows ${collection}.${field} have edits but no useChildRows registered how to write them.`
            );
          }
          return [{ key, collection, field, recordId, writer, edits }];
        });
      },

      lockSubmit: (formKey, rows) => {
        const controller = new AbortController();
        patch(formKey, { submit: { controller, rows, slots: {}, wrote: false } });
        return controller;
      },

      writeSubmit: (formKey, data) => {
        cancelSave(formKey);
        persist(formKey);
        const e = get().editor(formKey);
        const slots = Object.fromEntries(
          Object.entries(e.pageState).map(([key, { value }]) => [key, JSON.stringify(value)])
        );
        patch(formKey, { submit: e.submit && { ...e.submit, data, slots } });
        get().updateOpenRecord(formKey, { submitting: true });
      },

      submitSucceeded: (formKey) => {
        // Pending autosaves cannot resurrect a completed draft.
        cancelSave(formKey);
        const e = get().editor(formKey);
        const submitted = e.submit?.slots ?? {};
        // Page state as submitted is saved; changed since: still an edit.
        const pageState = Object.fromEntries(
          Object.entries(e.pageState).map(([key, edit]) => [
            key,
            submitted[key] === JSON.stringify(edit.value)
              ? { ...edit, savedOver: JSON.stringify(e.slots[key]?.initial()) ?? '' }
              : edit,
          ])
        );
        patch(formKey, { pageState });
        const later =
          e.dirty() ||
          Object.values(pageState).some(({ savedOver }) => savedOver === undefined) ||
          // Joined edits were settled by writePending (edits made meanwhile stay).
          (e.submit?.rows ?? []).some(({ key }) => {
            const current = get().childEdits[key];
            return !!current && hasChildEdits(current);
          });
        if (later) writeDraft(formKey, false);
        else if (e.draftKey) get().clearDraft(e.draftKey);
      },

      unlockSubmit: (formKey, controller) => {
        get().updateOpenRecord(formKey, { submitting: false });
        const e = get().editors[formKey];
        if (e?.submit?.controller !== controller) return;
        if (e.closed) drop(formKey);
        else patch(formKey, { submit: undefined });
      },

      cancelSubmit: (formKey) => {
        get().editors[formKey]?.submit?.controller.abort();
        patch(formKey, { submit: undefined });
      },

      closeEditor: (formKey) => {
        flush(formKey);
        get().closeRecord(formKey);
        if (get().editors[formKey]?.submit) patch(formKey, { closed: true });
        else drop(formKey);
      },

      // ===================================================================
      // Getters
      // ===================================================================

      getStatus: (formId: string) => {
        return get().forms[formId]?.status ?? 'idle';
      },

      isLoading: (formId: string) => {
        const status = get().forms[formId]?.status ?? 'idle';
        return (
          status === 'uploading' ||
          status === 'validating' ||
          status === 'submitting'
        );
      },

      getUploadProgress: (formId: string) => {
        return get().forms[formId]?.uploadProgress ?? 0;
      },

      getError: (formId: string) => {
        return get().forms[formId]?.error ?? null;
      },

      getIsDirty: (formId: string) => {
        return get().forms[formId]?.isDirty ?? false;
      },
    }; // end return
  }, // end createStore

  persistOptions: {
    name: 'dndev-form-drafts',
    partialize: (state) => ({
      drafts: state.drafts,
    }),
    onRehydrateStorage: () => (state) => {
      // Purge stale drafts on app start
      state?.clearStaleDrafts();
    },
  },
});

// Sign-out ends the signed-out user's drafts (owner 2026-11-26): the next person on this
// browser never gets them back. Sign-in keeps them: they are the guest's own edits.
// Browser only (the identity never changes on the server); no auth provider: never fires.
onQueryCacheIdentityChange((userId) => {
  if (userId === null) useFormStore.getState().clearAllDrafts();
});

// ===================================================================
// Selector Hooks (for convenience)
// ===================================================================

/**
 * Hook to get form status
 */
export const useFormStatus = (formId: string): FormStatus =>
  useFormStore((state) => state.forms[formId]?.status ?? 'idle');

/**
 * Hook to check if form is loading
 */
export const useFormLoading = (formId: string): boolean =>
  useFormStore((state) => {
    const status = state.forms[formId]?.status ?? 'idle';
    return (
      status === 'uploading' ||
      status === 'validating' ||
      status === 'submitting'
    );
  });

/**
 * Hook to get upload progress
 */
export const useUploadProgress = (formId: string): number =>
  useFormStore((state) => state.forms[formId]?.uploadProgress ?? 0);

/**
 * Hook to get form error
 */
export const useFormError = (formId: string): string | null =>
  useFormStore((state) => state.forms[formId]?.error ?? null);

/**
 * Hook to check if form is dirty
 */
export const useFormIsDirty = (formId: string): boolean =>
  useFormStore((state) => state.forms[formId]?.isDirty ?? false);

/**
 * Hook to check if any form is dirty
 */
export const useHasDirtyForms = (): boolean =>
  useFormStore((state) => Object.values(state.forms).some((f) => f.isDirty));

/**
 * What the last submission threw (in memory only), or null.
 * Lets a page show a detailed error, e.g. after an optimistic leave returned to it.
 */
export const useFormErrorCause = (formId: string): unknown =>
  useFormStore((state) => state.forms[formId]?.errorCause ?? null);

/**
 * Key of one joined child list's edits in {@link FormStoreState.childEdits}.
 *
 * @param formKey - The open form's key
 * @param recordId - The parent record id
 * @param collection - The child collection
 * @param field - The child's reference field pointing at the parent
 */
export const childRowsKey = (
  formKey: string,
  recordId: string,
  collection: string,
  field: string
): string => [formKey, recordId, collection, field].join('\u0000');

/**
 * Hook to get draft data for a key
 */
export const useFormDraft = (key: string): DraftData | null =>
  useFormStore((state) => state.drafts[key] ?? null);

/**
 * Hook to check if a draft exists
 */
export const useFormHasDraft = (key: string): boolean =>
  useFormStore((state) => key in state.drafts);
