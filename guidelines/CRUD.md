# CRUD Operations

> **API details:** `lookup_symbol("symbolName")` via MCP for full props, return types, and examples from JSDoc.

---

## 1. Define Entity (SSOT)

The entity definition drives everything - forms, lists, validation, access, search, sort, backend.

```typescript
import { defineEntity } from '@donotdev/core';

export const productEntity = defineEntity({
  name: 'Product',
  collection: 'products',
  search: { fields: ['name', 'description'] },
  defaultSort: { field: 'createdAt', direction: 'desc' },
  fields: {
    name: { name: 'name', label: 'name', type: 'text', visibility: 'guest', validation: { required: true } },
    price: { name: 'price', label: 'price', type: 'price', visibility: 'guest', validation: { required: true } },
    image: { name: 'image', label: 'image', type: 'image', visibility: 'guest' },
  }
});
```

**Import from `@donotdev/core`, never `@donotdev/core/server`.** Entity files load in the browser (Vite, Next client) and on the Next server (`llms.txt` route). The root export resolves per platform: full root in the browser, client-free server entry under Next's `react-server` condition. Vite empties `/server` imports in client bundles, so `/server` in an entity file breaks the app.

**Auto-added fields:** `id`, `createdAt`, `updatedAt`, `createdById`, `updatedById`, `status`.

**Field help:** `hint: 'hints.slug'` (a key of the entity namespace) puts an (i) after the field's label in entity forms: hover or focus shows the translated text, a tap pins it on touch screens. Opt-in: no `hint`, no (i). Shown by the fields with a floating label (text, textarea, number, currency, password, phone, select, combobox, multiselect, reference, year, date, timestamp, multi-text, address, price); checkbox, switch, radio, rating, range and upload fields do not show it yet.

**Reference fields** (`type: 'reference'`, `validation: { reference: 'brands' }`) show labels, not ids, in `EntityList` and the form combobox with no app code. `defineEntity()` registers every entity under its collection, and the reference reads the target entity with its own schema (access, visibility, field mapping). Label: `options.fieldSpecific.labelFields` or `displayField`, else the first of `name`, `title`, `label`, `displayName`. A collection with no defined entity keeps showing the raw id (dev warning).

**Entity-carried SQL** (`sql`, Supabase/Postgres): a string of extra SQL (custom policies, `SECURITY DEFINER` functions, grants, views) that the deploy writes right after the entity's generated table and policies. It must be re-runnable (`CREATE OR REPLACE FUNCTION`, `DROP POLICY IF EXISTS` + `CREATE POLICY`, `CREATE INDEX IF NOT EXISTS`). Firestore rules and the CRUD runtime ignore it. A feature package ships an entity with its `sql`; the app adds it with one re-export file in `entities/` (`export { fooEntity } from '@donotdev/<pkg>/entities';`), then `dndev uat` / `dndev deploy`.

See `lookup_symbol("defineEntity")` for all options (scope, access, ownership, uniqueKeys, validation).

### Status Field (auto-added)

The `status` field is auto-added by `defineEntity()` with sensible defaults:

| Property | Default | Can Override? |
|----------|---------|---------------|
| `type` | `'select'` | Yes |
| `visibility` | `'admin'` | Yes |
| `editable` | `'admin'` | Yes |
| `required` | `true` | Yes |

**Default options:** `draft`, `available`, `deleted` - always present, cannot be removed.
**Default value:** `available`. A form, `add()` or a bulk insert is a draft only when you pass `status: 'draft'`; a draft skips `required` validation only: what is filled in keeps its format (`TOTO` is not a phone number, even in a draft).

**Validation rules (schemas from `createSchemas`):**
- **Required** = filled in: `null`, `undefined` and `''` are rejected (forms and grids store an emptied field as `null`).
- **create** (status other than `draft`): every required field the caller supplies filled in (rule 9), every value in format.
- **draft** (`status: 'draft'`, created or edited): required fields may be empty; values in format.
- **update** (edit of a non-draft record): only the fields that change are validated (rule 2); a field left out or unchanged is not checked, so a record with a legacy empty required field saves until that field is edited. A required field the edit empties is rejected. Leaving `draft` or `deleted` for a strict status checks the whole record (rule 5).
- **CRUD rules (SSOT: `@donotdev/core`, `core/schemas/src/common/crud/`).** Every write (forms, `useCrud`, `bulk`, child rows, server functions, entity store) goes through `prepareCreate` / `prepareUpdate` / `prepareRemove`; reads through `readFilterOf` / `assertCanRead` for a `Caller` (tenants, hidden statuses, `access.readWhen`; the Firebase and Vercel functions keep `hiddenStatusesFor` / `isReadableBy`, read conditions being refused on Firebase). No site composes a rule itself.
  **Status matrix (SSOT: `STATUS_MATRIX`, `@donotdev/types`).** One table says what each status can do: `draft` (read: admin, saveIncomplete, holdIncomplete), `available` (read: guest, isDefault), `deleted` (read: admin, holdIncomplete, isRemoved). App-added statuses behave like `available`. Code asks it (`statusCan(status, capability)`, `statusReadableBy(status, role)`, `statusesThat(capability)`), never names a status; the entity-derived types (rows, forms, inputs) read the same columns.
  1. Create validates everything. 2. Update validates what changes (a required field it sends cannot be emptied, except on a draft). 3. `delete(id)` is the hard delete; `remove(id)` the logical delete (the `isRemoved` status, nothing else validated). 4. A row is read only by roles that reach its status's `read` role. 5. A status that `saveIncomplete` saves without its required fields; leaving a status that may `holdIncomplete` for one that may not checks the whole record. 6. Apps add statuses; they are strict like `available`. 7. No status sent → the `isDefault` status; the caller overrides it (`defaultValues.status`, payload `status`). 8. Fields the entity does not have are not written and warn the user (client toast, server log). 9. Field behaviour comes from the entity (`editable`, `visibility`, `computed` / `generated`); a required field is demanded from a caller who supplies it only (`writeSchemasFor`, `fieldSupplied`: the one per-field answer `fieldWriteOf` on the created or stored row, also read by the write check and the forms): one its `editable` keeps from the caller is not demanded and is refused when sent; a locked one (`editable: false`, `technical`, `create-only` on edit) is demanded from nobody, admins included (program, database or server code fills it; an admin may still send it). The stored row still holds every required field outside draft and deleted: Supabase's CHECK, Firebase functions' `assertStoredRow`. One derivation, three callers: the server with the verified caller, forms and child-row grids with the signed-in caller (UX), the client CRUD service with the caller its adapter's session gives (`writeSchemasOf`, `ICrudAdapter.caller`: the signed-in caller on the direct Firestore adapter; the guest on server adapters, whose server and database decide the rest: see GOTCHAS).
  An update needs the stored row (its status, and the whole-record check): writers take the cache, else read it once (`bulk` resolves it per row).
- **`tel`:** international (`+` country code, 8 to 15 digits, as E.164: `+33 6 12 34 56 78`, `+33612345678`) or French national (`06 12 34 56 78`, `0612345678`, `06.12.34.56.78`); spaces, dots or dashes between digits. `validation.pattern` replaces the rule. The phone field stores `<dial code> <number>` with separators stripped and the trunk `0` dropped (`06.12.34.56.78` → `+33 612345678`); a number typed with the selected dial code (`+33 6 12…`, `+33612…`, `0033612…`) keeps one dial code, one with another `+` code is stored as typed (`+447911123456`); nothing typed, or the dial code alone (`+33`), stores `null`.
- **Error messages (entity forms):** translated, never the schemas' English or valibot's raw text (`Invalid type: Expected string but received null`). Empty value (`null`, `''`) → `crud:text.required`; a `validation.schema` message is a key of the entity namespace (`v.regex(SIRET, 'siretFormat')` → `t('siretFormat')`, a sentence or a missing key → `crud:text.invalid`); `minLength` / `maxLength` / `min` / `max` → `crud:text.minLength` / `maxLength`, `crud:number.min` / `max`; `tel` → `crud:text.phone`, `email` → `crud:text.email`, `url` → `crud:text.url`, date and time types → `crud:date.format`; anything else → `crud:text.invalid`. `createSchemas` (shared with the server) keeps its messages.

If you don't define `status` in your fields at all, the full default is added automatically. If you define it, your properties are merged on top of defaults:

```typescript
fields: {
  // Minimal: just add custom options (merged after defaults)
  status: {
    validation: {
      options: [
        { value: 'shipped', label: 'Shipped' },
        { value: 'returned', label: 'Returned' },
      ],
    },
  },
  // Result: [draft, available, deleted, shipped, returned]

  // Full override: all properties respected
  status: {
    visibility: 'super',
    editable: 'super',
    validation: { options: [...] },
  },
}
```

> `draft` and `deleted` items are hidden from non-admin users (server-side filtering).

### SEO (`seo`, since 0.2.3)

The Next entity page metadata (generated for a public single-param page declaring `entity: productEntity` in its PageMeta, see ui `SEO.md`) and llms.txt title/describe a record with the card's text (`listCardFields`, formatted like the card: same `formatFieldText` from `@donotdev/core`). Override per entity:

```typescript
seo: {
  title: (item, t) => t('seo.title', { size: item.size }),   // null → no title
  description: (item, t) => null,
  // schema.org Offer availability by status; `available` → InStock built in, unmapped → omitted.
  // Read from the guest record: needs a `status` field with visibility: 'guest' (the base one is admin-only)
  availability: { promoted: 'InStock', reserved: 'SoldOut', signed: 'SoldOut' },
},
```

Full rules: `packages/ui/guidelines/SEO.md` (Entity-derived).

---

## 2. Provider Setup (once)

```typescript
// config/providers.ts
import { configureProviders } from '@donotdev/core';
import { FirestoreAdapter } from '@donotdev/firebase'; // or SupabaseCrudAdapter

configureProviders({ crud: new FirestoreAdapter() });
```

Import in `App.tsx`: `import './config/providers';`

---

## 3. Backend Functions

**Firebase:**
```typescript
// functions/src/index.ts
import { initializeApp } from 'firebase-admin/app';
import { createCrudFunctions } from '@donotdev/functions/firebase';
import * as entities from 'entities';

initializeApp();
export const crud = createCrudFunctions(entities);
```

**Supabase:**
```typescript
// supabase/functions/crud/index.ts
import * as entities from '../_shared/entities.ts';
import { createSupabaseCrudFunctions } from '@donotdev/functions/supabase';

const { serve } = createSupabaseCrudFunctions(entities);
Deno.serve(serve);
```

See the Firebase or Supabase guideline for full function setup.

---

## 4. Use Components

Drop components on a page. Entity drives the UI - no configuration needed.

```tsx
<EntityList entity={productEntity} userRole={user?.role} />
<EntityCardList entity={productEntity} basePath="/shop" cols={[1, 2, 3, 4]} />
<EntityFormRenderer entity={productEntity} operation="create" onSubmit={handleSubmit} cancelPath="/products" />
<EntityDisplayRenderer entity={productEntity} id={id} />
```

Use `lookup_symbol("ComponentName")` for full props.

**`EntityDisplayRenderer` (detail page):** header (thumbnail, record name, status badge, Edit → `${basePath}/${id}/edit` and Delete for viewers with `access.update` / `access.delete`; `basePath` defaults to `/${collection}`, `hideActions` removes them), then the fields in a label | value grid grouped by `field.group`, references shown by label, empty fields as "—".

**Value formatting (`formatValue`):** money in the UI language with the currency's standard decimals ("15,50 €" / "€15.50"); list cells (`compact`) show a price's amount only (put the VAT note in the column title with `fieldColumnTitle`), booleans as a check icon, images as a 40 px thumbnail; timestamps without seconds; translated Yes / No. A `select` value with a colour is a `Badge`: built-in statuses (draft, published, available, active, deleted, archived) have one, other options declare `variant`:

```ts
status: {
  type: 'select',
  validation: {
    options: [
      { value: 'pending', label: 'status.pending', variant: 'warning' },
      { value: 'shipped', label: 'status.shipped', variant: 'success' },
    ],
  },
}
```

**`EntityList` layout:** one `<Section>` with an admin header: the title is the count wording itself (`crud:list.count`: "64 products", the entity's `namePlural` inside it; the page's in client mode, the query total in server mode; 0 rows: "0 products", the empty row says the rest; while loading `crud:messages.loading`; a failed read `crud:errors.fetchFailed`, the table replaced by the shared load-error state, the same as the joined list and the detail view: title `crud:errors.fetchFailed`, the reason from the error code `dndev:messages.*`, Retry; never the error's own message, which goes to the console), plain heading style (normal case, text colour: `titleVariant="heading"`), the Add button at the end. No separate plural title: a page that titles itself ("Products") never shows the name twice. Under it one toolbar row: search · **Filters** (badge = active filters; opens `EntityFilters` in a side sheet; `hideFilters` removes it) … Export · Refresh · the app's `actions`. Empty states, in the table's one full-width empty row: an empty collection shows `crud:list.empty` ("No products yet") + Add; no row matching the search / filters shows `crud:list.noResultsFor` ("No results for “x”") or `crud:filters.noResults`, + Clear (search and filters). A failed read shows the error + "Try again" instead of the table. Height: a top-level list (no `parent`) is the page: from 1024px the table takes the height left under the page header, tabs and toolbar and only its rows scroll, under the sticky column header (DataTable `fillViewport`); below 1024px, and for a nested list (`parent`), every row shows and the page scrolls.

**Columns** come from the field types: image 56 px, boolean 72, date 112, timestamp 180, select / radio 120, reference 180, rating 104 (5 small stars); numbers (number, price, currency, rating, range, year) end-aligned with tabular digits; textarea / richtext on 2 lines; the first `text` field is the row's name (min 240 px, takes the free space, pinned at the inline start when the table scrolls sideways). Cells stay on one line ("…" + native tooltip with the full text). 25 rows per page by default (`useCrudPageSize`). Under 768 px the rows stack (DataTable CSS): the name on top, then "label  value" lines; with `listCardFields` only those fields (and the name) appear there.

**`EntityList` rows:** open-link icon (real `<a href>`, Ctrl/Cmd-click opens a tab; with `onClick` it is a button) · checkbox (bulk select; the header selects every filtered row across pages) · the list fields, **edited in their cells by default** (text, number, select, radio, reference, date, date-time). Date and date-time cells edit with the DatePicker / DateTimePicker: `date` as a calendar date (`YYYY-MM-DD`), `datetime-local` / `timestamp` as a wall time in the app's time zone (`i18n.timeZone`) stored as its UTC instant; paste (`2026-11-24`, `24/11/2026 14:30`) and bulk edit work as for the other types. A cell shows its formatted value as text; focusing it (click, Tab, Enter / arrows from a neighbour) opens its editor in place (Esc leaves it; typing a character, Enter or F2 reopens it). Checked rows show a selection bar in the bottom `ActionBar` ("2 selected · field · value · Apply · Delete selected · ✕"): one value per field for all of them, or deleted together (one `bulk({ deletes })`); unsaved cell edits show there too ("1 unsaved change · Discard · Save"): Save writes every cell change in one `bulk({ updates })`; rows that fail stay pending (still marked), saved rows leave the pending set; a failed row's cells are in error (DataTable `cellErrors`: only the failure's `field` when the backend names one, else every cell the row sent; message: the failure's `i18nKey` with `{{field}}` = the field label, else `crud:form.saveFailed`, never the backend's own text) until their value changes or the next save, listed with the other invalid cells behind the DataTable's "N errors" button in the same bar (`dndev:table.errors`). Rows a delete did not remove (or a save not attempted) keep the `crud:bulkEdit.failed` count text there. Nothing is inserted above the table. `editable={false}`: read-only list — read-only cells, no Add, no row selection and no delete; a row click (or the open icon) opens the record. `deletable={false}` (web): no Delete in the selection bar, for records never deleted from a list (archived from their editor); editing and row selection (bulk edit) stay. The Expo `EntityList` throws on it.

**Nested list (parent → children)**, e.g. the products of a brand on the brand page:

```tsx
<EntityList entity={productEntity} basePath="/produits" parent={{ field: 'brandId', value: brandId }} />
```

Lists only that parent's children (server-side `where`), hides the parent column and filter; the add button opens `/produits/new?brandId=…` and `EntityFormRenderer` (create) prefills `brandId` from the URL. `parent.field` must be a `reference` field (throws otherwise). URL prefill only accepts reference fields the viewer may set on create, with an id-shaped value. When an edit form is open on that parent record, the list joins it instead — see [Child rows](#child-rows-saved-with-their-record).

**Overrides (optional):** `extraColumns` — app columns after the list fields, `{ key, title, render(row), align? }`, `render` gets the row with its unsaved edits applied (computed values); `actions` — app toolbar content (it can call `useChildRows` on the same entity + parent). Web only: the Expo `EntityList` throws when given either.

---

## Child rows (saved with their record)

On a record's page, its child rows (1:N, including link tables N:M with data on the link) are edited, added and removed, kept with the record's unsaved edits, and saved by the record's Save. Opt-in by usage: nothing changes for pages that do not put an editable child list next to an open edit form of its parent.

```tsx
// Zero wiring: the form's default writer saves the campaign and its products.
<EntityFormRenderer entity={campaignEntity} defaultValues={campaign} successPath={null} />
<EntityList entity={campaignProductEntity} parent={{ field: 'campaignId', value: campaign?.id ?? null }} />
```

- **Join (automatic).** The parent collection is the child field's `validation.reference`. A mounted `useEntityForm` in edit mode (also inside `EntityFormRenderer`) registers its record in `FormStore` (in create mode, the record it is creating: see Create mode); child rows of that record join the **latest** form opened on it (when it closes, the previous one is the target again). Joined edits live in that form's draft: autosaved, restored with it ("Draft restored" toast), reset by its Discard / `resetForm`, kept when the save fails (also after an optimistic leave).
- **`EntityList` with `parent`, joined** (the list is `editable`, the default, and an edit form is open on the parent; `editable={false}` lists never join): no own Save, delete waits for the form's Save, pending count + Discard shown in the toolbar row (not the bottom bar: the form's own footer holds its Save), every line of the parent shown (no filters section, search, export or pagination). Add, never a navigation: link table (the child has exactly one reference field besides the parent's) → dialog with `EntityFilters` (for the viewer's role, with its own filter state: the lists of that collection keep theirs) + text search + selectable list of the other side's records, deleted (`status: 'deleted'`) and already-linked ones excluded, multi-select → unsaved rows (the other side's entity must be defined with `defineEntity`, throws otherwise); any other child → one blank row (schema defaults). Without an open form on the parent: exactly the standalone behaviour above (own Save, immediate delete, add opens the create page).
- **Create mode:** `parent.value: null` (record not saved yet) with a create form open on the parent collection (`useEntityForm` `operation: 'create'`, also inside `EntityFormRenderer`): the rows join it like an edit form (same list, kept in its draft, validated before the leave) and its Save writes the record first, then the rows linked to the id the server assigned (`form.writePending({ recordId })` for an app writer: `recordId` required). A create retried after rows were refused updates the record the first try wrote and writes the remaining rows. Without a create form open, the list only shows "Create the draft before adding …" (`crud:childRows.createFirst`).
- **Saving.** `form.handleSubmit()` **without** `onValid` (or `EntityFormRenderer` without `onSubmit`) is the default writer: the record first (update, or insert on create: **the server assigns the id**, never the browser) with the fields the form writes for the viewer (inputs editable for them, `editable: 'computed'` fields, `<name>I18n` companions; on create also the caller's `defaultValues.status` when the viewer may not edit status), then `form.writePending()`: the form's 1:1 extensions and the joined rows (one `bulk` per collection: inserts without id, updates, deletes; then each extension linked to the rows' server ids). It resolves `{ id }` (the record's). **With** `onValid` the app writes the record (`add` / `update`), then `await form.writePending({ recordId })` (`recordId`: needed on create, the id `add` resolved); if joined rows have edits and `writePending()` was not called during the submit, the submit fails with an explicit error (no silent loss). The form's own extensions are in `onValid`'s values (`values.offer`): the app writes them itself (e.g. one database function for the record and its extension) or lets `writePending()` write them. `EntityFormRenderer`'s `onSubmit` has no form handle: omit it when rows join, or build the page with `useEntityForm`.
- **Rows of rows (grandchild lists):** a child list of a row of a joined list (e.g. the contents of an offer listed on its product's page: `useChildRows(offerComponentEntity, { field: 'offerId', value: offerRow.id })`) joins the same form, also for a row added in this Save (its local id: nothing stored is read). The Save writes each list after its parent: the record, its lists, then their rows' lists linked to the server ids of the rows just inserted. Rows whose parent row was refused are not written and keep their edits (the Save fails with the count). Kept in the form's draft by row id.
- **Validation (reactive, the record form's rules):** a grid is a shortcut onto the same records. Every add / update is checked with the CRUD rules (extension rows the same, merged with their stored extension; a missing extension: its defaults and edits): an added row with `prepareCreate`, an edited row with `prepareUpdate` on its stored row (only the changed fields, unless it is a draft or leaves draft for a visible status). Only fields the viewer can see are checked; only rows with edits. `rows.errors[rowId][fieldKey]` holds the translated message (`crud:childRows.required` / `invalidValue`); the list marks those cells (DataTable `cellErrors`: red inset border, the message in a Tooltip on the cell and visually hidden in it, never printed in the row; an invalid typed value keeps its editor open, Esc restores it; every invalid cell is listed behind the "N errors" button of the bottom bar, see `COMPONENTS.md` DataTable). A write that refuses rows puts their cells in `rows.errors` too, while the value is still the one sent (`t(i18nKey)` when the backend gave one; else, for an app rule the database raised (`RAISE EXCEPTION 'publish_blocked:%' USING ERRCODE = 'check_violation'`: `BulkFailure.reason` = `publish_blocked`), `t('<errorsNamespace>:<code>')` when the app sets `appConfig.crud = { errorsNamespace: 'adminErrors' }` and has that key; else `crud:form.saveFailed`; **never the backend's raw text**). The form's message for a refused extension follows the same rule. The form's Save with invalid rows is blocked before the optimistic leave with **one** message, the count of rows to fix (`crud:childRows.invalidRows`): the form error (formId set), else a toast. A standalone `rows.save()` skips invalid rows and saves the others.
- **After a write:** what was written leaves the joined edits and the rows refetch, also when the save stays on the page (`successPath: null`). Edits made while the write was in flight stay.
- **Saving as much as it can (row by row):** every write is `bulk` (partial success), never a transaction. Rows the backend refuses keep their edits and their cells are marked; the others are saved; the form's Save then fails with the count (`crud:messages.bulkPartialError`). A new row whose record was written but whose extension was refused becomes a saved row (its server id) with the extension values still pending: the next Save only inserts the extension. A create retried after its extension was refused updates the record the first try wrote, never inserts it twice. When something must be all-or-nothing, write it with one database function (the backend's transaction), not from the browser.
- **Entity rules:** `entity.access` gates add / edit / remove for the caller (the form's `caller`, or `useChildRows`' `caller` option; `callerMay`: owner and tenant rules are the server's, per row); only fields the caller may write are set; drafts read back from browser storage are validated (shape, writable fields, value types, record-id shape) and edits of rows that no longer exist are dropped.

**Custom display — `useChildRows(entity, parent?, options?)`** (`@donotdev/crud`; no `parent` = every record of the entity, standalone, never joined; `options`: `caller`, `extend` — see [1:1 extension](#11-extension-extend)): the same rows for any UI. Every `useChildRows` on the same form + child entity + parent sees the same rows (the page's button and the table agree).

```tsx
const rows = useChildRows(supplyOrderLineEntity, { field: 'supplyOrderId', value: order.id });
rows.items;     // saved rows + unsaved edits applied, added rows, removed rows hidden
rows.add([{ productId, unitsOrdered: 6 }]);  // returns the new ids
rows.update(id, { unitsOrdered: 12 });       // ordering: update(id, { sortOrder })
rows.remove(ids); // logical delete on Save; rows.delete(ids): hard delete
rows.discard();
rows.hasEdits; rows.pendingCount; rows.loading; rows.error; rows.access; // { create, update, delete }
rows.joined;    // true when an open form edits the parent record
rows.save();    // standalone only (no form): row by row (one bulk, then one per extension); resolves { saved, refused, skipped }; throws when joined
rows.errors;    // { [rowId]: { [fieldKey]: message } }, updated on every change
rows.base; rows.edits; rows.extensionFields; // table data under edits.changes, the edits, visible extension fields
```

`form.writePending()` also writes the form's own 1:1 extensions (below).

App writer with joined rows:

```tsx
const form = useEntityForm(campaignEntity, { formId: 'campaign', operation: 'edit', defaultValues: campaign, caller, successPath: null });
const { update } = useCrud(campaignEntity);
const save = form.handleSubmit(async (values) => {
  await update(campaign.id, toPatch(values)); // the record first
  await form.writePending();                  // then what joins it
});
```

Standalone `useChildRows` (no form on the parent): edits stay in memory for that instance (not persisted); `save()` writes the edits it snapshots row by row: one `bulk` for the rows (inserts without id), then one per extension (an added row's extension linked to its server id); rows with invalid cells are skipped. What was written leaves the edits at once (no wait for a refetch); refused rows keep theirs, cells marked; edits made during the save stay pending; one message per save (success, or the counts refused / to fix). A call that cannot run at all (offline) rejects and everything stays. `useJoinedForm(entity, parent)` returns the open form the rows join, or `null`.

---

## 1:1 extension (`extend`)

A record split across two tables (e.g. `products` public + `product_offers` private, unique `productId`) is read, edited and saved as one.

```tsx
const extend = { offer: { entity: productOfferEntity, field: 'productId' } };
useChildRows(productEntity, { field: 'brandId', value: brand.id }, { extend });  // a brand's products
useChildRows(productEntity, undefined, { extend });                              // all products
useEntityForm(productEntity, { formId: 'product', operation: 'edit', defaultValues: product, caller, extend });
<EntityList entity={productEntity} parent={{ field: 'brandId', value: brand.id }} extend={extend} />
```

- **Spec:** `extend: { [key]: { entity, field } }` — `field` is the extension entity's `reference` to the extended collection (throws otherwise); `key` must not contain `.` nor be a field of the extended entity. Keep the same keys while mounted (throws when they change); use the same `extend` on every `useChildRows` of the same rows.
- **`required: true`** (only the records that have the extension) is for the AI entity verbs (`entityCapabilities`); lists, forms and `useChildRows` throw on it.
- **One row among several (`where`):** `extend: { offer: { entity: productOfferEntity, field: 'productId', where: { isDefault: true } } }` when the extended record has several rows in the extension table: equality on other fields of the extension entity (throws otherwise), added to the read (`field in [ids]` and each `where` field `==` its value, any adapter), set on an inserted row, never shown nor written by the viewer.
- **Read:** one batched query per loaded set (`field in [ids]`, chunked by 30 — Firestore's `in` limit), cached under the extension collection (refetched when it is invalidated, merged with its optimistic writes). Rows get the extension under the key (`row.offer.priceExclVat`, `row.offer === null` when missing) and as flat `offer.priceExclVat` values. The form reads the edited record's extension and waits for it before initializing.
- **Fields:** extension fields are addressed with the key prefix — `offer.priceExclVat` — in `form.fields` (`FormFieldRenderer`, values under `values.offer`), list cells, edits (`rows.update(id, { 'offer.priceExclVat': 12 })`), validation, drafts and uploads. No name collisions (id, status, audit fields stay apart). The extension's id, link field, `status` and backend-generated fields are never shown nor written by the viewer. Extension fields' `conditions` read the extension's values (`RenderableField.scope`).
- **Ids:** the server assigns every record id. In the browser a new row has a local id, a cache key only, never written.
- **Write:** after the record — the form's default writer and `form.writePending()`, the joined rows, `rows.save()`: update of the existing extension row, or **insert of a missing one on Save** linked to the record's id (the server's, once the record is inserted; schema defaults). An app writer passes the id `add` resolved: `form.writePending({ recordId })`. An added child row always gets its extension (when the viewer may create it); a row refused gets none.
- **Validation:** like the record's own fields (edit = the update schema, draft = the draft schema, insert = the create schema; a missing extension is inserted, so its required fields apply).
- **Entity rules:** a viewer without `access.read` on the extension entity gets no extension fields (same as a hidden field), never an error and never its data (nothing is read). Without `access.create` / `access.update` its fields are read-only (no insert / update).
- **`EntityList` with `extend`:** the list is a display of `useChildRows` — joined to an open parent form as above, or standalone: filters, search, pagination, export and its own Save (row by row: the rows, then the extensions; deletes wait for that Save). Extension columns = the extension entity's `listFields` (all its visible fields without), prefixed. Web only (Expo throws).

---

## Custom Forms: `useEntityForm` Contract

Prefer `EntityFormRenderer` from `@donotdev/ui` for a complete entity form. Use `useEntityForm` from `@donotdev/crud` when a custom layout is needed.

**Translations are automatic. Do not pass `t` for normal framework usage.** `useEntityForm` binds `[entity.namespace, 'crud']` itself, including language changes and SSR request language. Each entity form resolves its own namespace, including several entities on one page.

```tsx
import { useEntityForm } from '@donotdev/crud';
import { useCaller } from '@donotdev/ui';

const caller = useCaller();
const form = useEntityForm(productEntity, {
  formId: 'product-create',
  operation: 'create',
  caller,
});
```

**Override only when intentional:** To bypass the default entity + CRUD namespace resolution, supply your own `t`. It replaces the default translator completely; it is not merged with it.

```tsx
const { t: tCustom } = useTranslation('custom-form');
const form = useEntityForm(productEntity, {
  formId: 'product-custom',
  operation: 'create',
  caller,
  t: tCustom,
});
```

- **Each entity gets its own translator automatically.** A page editing shop settings and admin settings needs no translation wiring for either form.
- **Pass `form.t` to field renderers.** `FormFieldRenderer` takes `name`, `config`, `control` and `t`; `DisplayFieldRenderer` takes `name`, `config`, `value` and `t`. Labels, hints, select options and field-array child fields need the same entity translator. Never copy entity strings/options into page locales to hide a missing `t`.
- **Pass the real `caller`** (`useCaller()` from `@donotdev/ui`: uid, role, tier). Omission means a guest, not the signed-in user: a guest form writes only guest-visible fields. Owner rules (`visibility: 'owner'`, `editable: 'owner'`) read the stored row (`defaultValues`); tenant rules need memberships, which the client does not load (the server decides). Visibility and editability in the browser are UX only: the CRUD service and the database enforce every rule for every caller. Use the returned fields' `editable` / `written` flags and `useFieldConditions` for live visibility/required/disabled/readonly conditions in custom layouts.
- **Form state = the fields the form writes** (`FormValues<E, Op>`, from the entity descriptor): inputs editable for the caller and operation, `editable: 'computed'` fields, their `<name>I18n` companions, and `id` on edit. Generated, `editable: false` and denied fields never enter form state, the local draft or the payload; `form.getValues('<such field>')` is `undefined`. Technical fields (`visibility: 'technical'`) never enter it on create; on edit only a technical field with a role in `editable` (`editable: 'admin'`) does, for a viewer who sees technical fields (admin and above) and holds that role (an optional key in `FormValues<E, 'edit'>`); technical fields with `editable` unset / `true` / `'create-only'` never do. So the scope field (`entity.scope`: technical, `create-only`) is never in form state: the save injects it (`injectScope`). With `extend`, each 1:1 extension's values sit under its key (`values.offer`, typed `FormValues<E, Op, X>`: the extension's written fields without its link field and `status`, with `id` when its row exists; key optional). The resolver validates and outputs only these fields, so `handleSubmit(onValid)` passes `onValid` a `FormValues<E, Op, X>`; `EntityFormRenderer`'s `onSubmit` / `onSecondarySubmit` get the same projection. Form state (React Hook Form's `TFieldValues`: `control`, `watch`, `getValues`, `setValue`, `onInvalid`'s errors) is typed `EntityFormState<E, X>` = `FormValues<E, FieldOperation, X>` (both operations); `Op` keys only the submitted values (RHF's `TTransformedValues`: `onValid`'s argument). RHF's types are invariant in their field values and covariant in the submitted ones, so every form of `E`, `create` or `edit`, is an `EntityFormReturn<E>`: helpers take `<E extends AnyEntity>(form: EntityFormReturn<E>)`, components typed `control: Control<EntityFormState<E>>` take its `control`; a helper taking a form with `extend` declares `X` (`EntityFormReturn<E, FieldOperation, X>`). `useEntityField`, `useFieldConditions` and `FormFieldRenderer` take any form of `E`.
- **`form.record`** is the current stored row (`defaultValues` on edit, optimistic overlay included, 1:1 extension rows under their key; `undefined` on create). The edit form follows it: a new row of the same record (refetch, patched cache, a save's overlay applied or rolled back) is merged into the form with React Hook Form's `keepDirtyValues`: untouched fields take the stored values, the user's edits (a restored draft included) stay; another record (new id) resets the form and loads its own draft. The row a draft was edited from (its base) is saved with the draft and used only for the conflict check: a restored draft whose base row's `updatedAt` differs from the stored row's is a **conflict**: a persistent warning (`crud:draft.conflict`) with Discard. A draft saved for edits made after a successful save has no base row: on return, the stored row is the base. Display fields the form does not write from `form.record` (`EntityFormRenderer` does: `editable: false` and role-denied fields read-only from the record; computed fields read-only from form state; technical fields it does not write are not rendered).
- **`defaultValues`:** on edit the stored row as read (`InferEntityRow<E>`, accepted as-is: no `?? ''` needed); on create `Partial<CreateInput<E>>` (caller defaults, e.g. `status: 'draft'`, a parent reference).
- **`editable: 'computed'`** fields are shown read-only and written: the value a field component sets with `setValue` is saved by the default writer and passed to `onValid`.
- **Give each form a stable, unique `formId`.** This scopes drafts, upload orchestration and form status; several forms on one page must not share it.
- **Edit stored values.** Read with `useCrudDoc(entity, id, { translate: false })` before passing `defaultValues`; do not save translated record content back as the default-language value.
- **Submit through `form.handleSubmit`.** It validates/orchestrates the form; your submit callback performs the CRUD write (or omit it: `form.handleSubmit()` is the default writer, the record then its joined child rows — see [Child rows](#child-rows-saved-with-their-record); with a callback, call `await form.writePending({ recordId })` after writing the record when child rows join the form or `extend` is set; record + 1:1 extensions with `extend`, see [1:1 extension](#11-extension-extend)). Reject on a failed write so submission does not acknowledge it as saved. Success acknowledges the editor snapshot taken before async validation, with pending upload previews replaced by the submitted stored assets. Upload normalization alone stays clean; later edits (including changes to upload fields) stay visible, dirty and in the local draft. Right before your callback runs, the editor is written to the local draft (no 3s autosave wait), so a rejected write keeps every edit even if the page has unmounted; success clears it.
- **Saving leaves the page by default (optimistic).** Once validation and uploads pass, the form navigates to `successPath` before your callback runs: omitted = the previous breadcrumb (nearest existing parent route, else `/`), a path = that path. If the callback rejects, it navigates back to the page it left and the draft restores the edits. Same option on `EntityFormRenderer` (`successPath`). Router access comes from `@donotdev/ui` (`UIProviders` fills crud's `FormNavigationProvider`); without it the form stays. Pass `successPath: null` to stay: dialogs, wizards, settings pages, create flows that open the new record, pages with other unsaved state (e.g. pending table edits), and **every** form of a nested submit (leaving unmounts the inner form and cancels its save). Per submit: `form.handleSubmit(onValid, onInvalid, { successPath })` overrides the hook option for that submit (key present wins, `undefined` = previous breadcrumb) — e.g. Save on a draft passes `null`, Publish on the same form passes nothing.
- **Validation timing: `mode` (default `'onTouched'`).** A field shows its first error when the user leaves it, then re-validates on every change: the fix clears the error while typing ("reward early, punish late"; React Hook Form `onTouched`). A submit validates every field and focuses the first invalid control (DOM order, hidden / disabled skipped) and scrolls it into view. Override per form: `useEntityForm(entity, { mode: 'onBlur' | 'onChange' | 'onSubmit' | 'all' })`.
- **Field messages: one slot per field (`FieldMessage`, `@donotdev/components`).** Every built-in field renders its helper text and its error in the same slot under the control, the error in place of the helper text (icon + text); a field without helper text gets the line only when an error appears. The control gets `aria-invalid` and `aria-describedby` to the slot; the slot is a polite live region mounted from the first render, so the error is announced. A custom field type renders `<FieldMessage id error={fieldState.error?.message} />` and spreads `fieldMessageAria({ id, error })` on its control.
- **Toasts are opt-out.** A submit that fails validation toasts the fields to correct, and a restored draft toasts "Draft restored"; `useEntityForm(entity, { toasts: false })` drops both (field messages, the scroll to the first one and the draft restoring stay), e.g. a form in a sheet. Success toasts: `{ showSuccessToast: false }` per mutation, `useCrudStore.getState().setHideSuccessToasts(true)` globally.
- **Page state saved by the same Save goes in the form's draft.** `const [ids, setIds] = useFormDraftState(form, 'productIds', storedIds, { parse })` is page state held by FormStore with the form: pass the live stored value (a list's rows, the record's field), never a copy; it is what shows until the user changes it, like a field of the form. The user's change is autosaved with the form, written at submit, restored with the form ("Draft restored" toast), reset by Discard / `resetForm`, cleared on success, kept on failure (also after the page left optimistically). Use it for product lists or pending table edits a page Save writes; values must be JSON. A value different from `initial` is an edit (it keeps the draft like a dirty field). `parse` (required) validates the value read back from browser storage (untrusted, possibly from an older page version) and may adjust it (e.g. drop pending edits that already equal the loaded record); if it throws, the slot shows `initial` and a warning is logged.
- **A draft exists only while the page holds edits.** Edited = a field dirty in React Hook Form (against `defaultValues`, which always stay the base: the stored record on edit, the caller/schema defaults on create), a `useFormDraftState` value different from its live `initial`, or joined child rows with edits. Autosave and the submit-time save write the draft only then, and clear it otherwise. A restored draft is applied as dirty edits on top of the base (`isDirty` / `dirtyFields` are right at once); one with no edit against the base is cleared without a toast.
- **Create defaults do not disable drafts.** With `operation: 'create'`, caller defaults override schema defaults, then restored drafts merge onto that base (nested objects merge; arrays replace). Discard restores the schema/caller base. Draft autosaving is browser-local only, including edits made while a submission is pending; it performs no CRUD writes. Leaving the page (unmount) writes a pending 3s autosave immediately, so an accidental leave keeps the last edits; the "Draft restored" toast offers Discard on return. There is no leave-time prompt. Drafts last 7 days in this browser; signing out clears them all and drops pending autosaves (the next person never gets them back), signing in keeps them (a guest's own edits).

**GOTCHA:** Do not override `t` with the page translator merely because it is in scope. That bypasses the entity namespace. Use the returned `form.t` for entity fields; keep the page's translator for page headings and actions.

---

## 5. Visibility & Access

### Field Visibility (who sees what)

| Level | Who |
|-------|-----|
| `'guest'` | Everyone |
| `'user'` | Authenticated |
| `'admin'` | Admins |
| `'super'` | Super admins |
| `'technical'` | Admins only; `EntityFormRenderer` never shows it (unless made editable for a role: an input on edit) |
| `'owner'` | Stakeholders only (see `ownership`) |
| `'hidden'` | Never |

### Entity Access (who can CRUD)

```typescript
access: { create: 'admin', read: 'guest', update: 'admin', delete: 'admin' }
```

### Audiences: role, tier, owner, tenant role (`access.*`, `visibility`, `editable`)

Who may do an operation, see a field or write it is one type, `Audience` (`core/types/src/crud/schemas.ts`): a role (that role and above), a rule `{ role?, tier?, owner?: true, tenantRole?: string | true }` (every key it has must hold), or a list of rules (one must hold). A tier is the caller's effective subscription tier or above; `owner` is the caller owning the row (`ownership.ownerFields`); `tenantRole` is the caller being a member of the row's tenant (`scope.field`), `true` for any role.

```typescript
access: {
  read: [{ role: 'user', tier: 'pro' }, { owner: true }], // pro users, and the row's owner
  update: { tenantRole: 'editor' },                       // an editor of the row's tenant
}
```

- Rows a tier reads are an audience on `access.read`, not per-row rule fields: `access.rowAuth` (and `rowAudience` before it) is removed, `defineEntity` refuses it and names the replacement (`access: { read: { tier: 'pro' } }`).
- `defineEntity` refuses an `owner` rule without `ownership.ownerFields`, a `tenantRole` rule without `scope`, and a tier with no level. Admins and above pass every audience (rows, tenants, statuses).
- A field's `visibility` and `editable` take the same audiences (`visibility` also `'technical'`, `'hidden'`; `'owner'` is `{ owner: true }`).
- The server enforces it for every caller: generated database rules on Supabase (`packages/providers/supabase/guidelines/SUPABASE.md`), the CRUD service before the write on every backend (`assertCanWrite`, `Caller`). A provider that cannot enforce a rule reports it (`unenforceable`) and `dndev deploy` refuses the entity: Firebase enforces roles and an owner rule alone (it lists every other rule it cannot hold, `packages/providers/firebase/src/enforcement/index.ts`).
- Reference and migration steps (normalized form, evaluation, the caller, `rowAuth` to tier audiences): `docs/architecture/CRUD_AND_ENTITIES.md`, "Audiences".

### Rows readable under conditions (`access.readWhen`) and mirror fields

A row is read below admin only while every condition holds (AND). A condition compares one of the row's own fields with a literal or with the time:

```typescript
export const noticeEntity = defineEntity({
  name: 'Notice',
  collection: 'notices',
  access: {
    read: 'guest',
    readWhen: [
      { field: 'startsOn', operator: '<=', value: { now: 'date', timeZone: 'Europe/Paris' } }, // today in Paris
      { field: 'endsOn', operator: '>=', value: { now: 'date', timeZone: 'Europe/Paris' } },
      { field: 'publishedAt', operator: '<=', value: { now: 'instant' } },
    ],
  },
  fields: { /* startsOn, endsOn: type 'date'; publishedAt: 'timestamp'; all visibility 'guest' */ },
});
```

- Operators: `==`, `<`, `<=`, `>`, `>=`. Operands: a literal of the field's kind, `{ now: 'instant' }` (timestamp fields), `{ now: 'date', timeZone }` (date fields; an IANA zone, compared with that zone's calendar day). No `!=`, `in`, `OR`: an open-ended window is a far-future date.
- An empty condition field hides the row. Owners (`ownership.ownerFields`) read their own rows outside the conditions; admins read every row. Drafts / deleted rows stay hidden as usual.
- The condition field is visible to every role that reads the entity (guest read: `visibility: 'guest'`); `defineEntity` throws otherwise, on an unknown field, operator or key, on an operand of the wrong kind or zone, and on an entity only admins read (no effect).
- **A condition on another entity goes through a mirror field**: a column the database copies from the referenced row and keeps in step.

```typescript
export const productEntity = defineEntity({
  name: 'Product',
  collection: 'products',
  access: { read: 'guest', readWhen: [{ field: 'brandStatus', operator: '==', value: 'available' }] },
  fields: {
    brandId: { name: 'brandId', label: 'brandId', type: 'reference', visibility: 'guest', validation: { reference: 'brands' } },
    brandStatus: { name: 'brandStatus', label: 'brandStatus', type: 'text', visibility: 'guest', mirror: { of: 'brandId', field: 'status' } },
  },
});
```

  - `mirror: { of, field }`: `of` a reference field of the entity, `field` a field (or `status`) of the referenced entity. Nobody writes a mirror (write class `never`: refused below admin with `DN403`, overwritten for an admin); it has no `editable`. A deleted parent empties it, which hides the row.
  - Several mirrors on one entity, mirrors on entities with a tier or tenant audience (both rules apply), and a mirror as an owner field (`ownership: { ownerFields: ['orderUserId'] }` with `orderUserId: { …, mirror: { of: 'orderId', field: 'userId' } }`: the customer of an order reads its lines) all work.
  - Checked when the SQL is built (`dndev deploy`): the referenced entity and field exist, same value kind, the source is not itself a mirror, and the mirror is not shown to more callers than read the source (exception: a mirror pinned by a `readWhen` `==` literal on an entity without owners, e.g. the status of an admin-only campaign).
- **Supabase only.** The conditions go into the one generated select policy, with an index per condition column; mirrors are kept by two `SECURITY DEFINER` triggers and a reconcile run on every apply (`packages/providers/supabase/guidelines/SUPABASE.md`, "Read conditions and mirror fields"). The server CRUD functions and the public readers (sitemap, llms.txt, entity pages) apply the same rule (`readFilterOf`, `assertCanRead`). **Firebase refuses them** (`dndev deploy` fails naming audit item S4, a direct Firestore adapter throws at first access) until Firestore rules are generated from entities.
- Pages: a Next entity page, sitemap or llms.txt listing a time-conditioned entity re-renders at the next change (the next midnight of the zone, a row's instant), never later than `appConfig.revalidate`. A Vite build that would prerender record pages of such an entity fails: set `appConfig.prerenderRecords: false` or mark the page `seo: { noindex: true }`.
- Migrating a hand-written select policy (e.g. `products_select` joining `brands`): add the mirror and `readWhen` to the entity, one migration `DROP POLICY "products_select" ON "products";`, deploy (the column is added, the reconcile fills it, triggers and policy are created in the same transaction).

### Owner read (`ownership.ownerFields`)

```typescript
access: { create: 'guest', read: 'admin' },
ownership: { ownerFields: ['createdById'] },   // a signed-in caller also reads the rows they created
```

- **Supabase:** generated into the select policy (`owner_column = auth.uid()`, any of the fields), on top of `access.read`. With `access.update` / `access.delete` below admin, the owner fields also decide which rows a non-admin changes (see "Ownership"). A field the owner must read is `visibility: 'user'` (column privileges follow visibility; the policy limits the rows). Example: the chatbot's turns, read back as a signed-in visitor's history.
- Firestore: in the generated rules (Firebase guideline, "Security rules"); `generateFirestoreRuleCondition` gives the condition for rules you write by hand.

### Guest creates and create rate limit

```typescript
access: { create: 'guest', read: 'admin' },            // visitors without a session may add rows
rateLimit: { create: { max: 5, windowSeconds: 600 } }, // at most 5 rows per caller per 10 min
```

- **Supabase:** `add()` and insert-only `bulk()` work without a session; the database decides (only `access.create: 'guest'` entities accept them, only the writable fields). The row is not read back: `add()` returns the minted id and the written values. Updates and deletes still need a session.
- **Rate limit:** per signed-in user, else per client IP; over it the write fails with `code: 'rate-limit-exceeded'` (`ERROR_CODES.RATE_LIMIT_EXCEEDED`; bulk: each failed row's `code`). A refused guest write is `permission-denied`. Check the code, never the message. Needs the framework's rate-limit SQL (`dndev deploy` applies it from `@donotdev/functions`). `max` and `windowSeconds`: positive integers.
- **Firestore:** not enforced (no generated rules).

### Ownership

For marketplace patterns. See `lookup_symbol("defineEntity")` -> `ownership`.

```typescript
access: { create: 'user', read: 'user', update: 'user', delete: 'user' },
ownership: { ownerFields: ['createdById'] },   // a user updates / deletes only the rows they own
```

- `access.update` / `access.delete` below admin need `ownership.ownerFields`: `defineEntity` throws otherwise. A non-admin changes a row only when one owner field holds their id; admins change every row.
- A non-admin creates rows for themself only: each owner field they send is empty or their own id (`createdById` is stamped with the caller anyway). Creating a row owned by another user (assigning it) is for admins or server code.
- **Supabase:** generated update / delete policies (`((role) AND owner) OR admin`, `USING` and `WITH CHECK`); the Edge CRUD functions check it too (`assertCanWrite`).
- **Firebase:** the CRUD functions check it (`assertCanWrite`, server-side); `FirestoreAdapter` checks it on update when the CRUD service passes the stored row.

### Write access: what is enforced where

One rule (`assertCanWrite`: role per operation, `editable`, owners) runs at each layer below:

| Backend | Database | Client adapter (before sending) | CRUD functions |
|---|---|---|---|
| **Supabase** | yes: generated row-level security policies, editable guard trigger, CHECK constraints | yes (`SupabaseCrudAdapter`) | yes (Edge CRUD functions) |
| **Firebase** | yes when `firestore.rules` is generated from the entities (a new app's); with hand-written rules, a direct SDK write passes whatever they allow. Values are not checked by the rules | yes (`FirestoreAdapter`) | yes (Firebase CRUD functions) |

The client check is a fast refusal, not a boundary: a caller can skip it. On Firebase, keep writes that must be enforced behind the CRUD functions (`FunctionsAdapter`) or in the security rules.

### Field editability (`editable`) is enforced

Every write runs one rule, read from the entity (`describeEntity(entity).fields[f].editRule`): a role field (`editable: 'user' | 'admin' | 'super'`) is written by that role and above; `editable: 'create-only'` on create only; `editable: 'computed'` (derived: the app computes it and the form writes it) by whoever writes the row (the entity's create / update role, its owner rule applying); `editable: false` (program), `'generated'`, `visibility: 'technical'` / `'hidden'` only by admins and server code. Base fields (`id`, timestamps, author ids, `status`) follow the CRUD rules. `status` follows its `editable` too when the entity declares one on its own `fields.status` (e.g. `status: { editable: 'admin' }`: only admins set a status; Supabase also gets a CHECK of the allowed statuses, the framework's and the entity's options); the default status of a create and a removal are not writes of that rule. Whatever the entity declares, setting `status: 'deleted'` (what `remove(id)` writes) on a row not deleted yet is a delete: it needs `access.delete` (with `access.delete` above `access.update`, the database guard checks it too).

- The Supabase and Firestore adapters check before sending; the CRUD functions (Supabase Edge, Firebase) check with the stored row; on Supabase the database checks every direct write (generated trigger `<table>_editable_guard`).
- A refusal is `permission-denied` (`ERROR_CODES.PERMISSION_DENIED`) with `details.field` and `details.rule`; bulk: the row's `code` and `field`. Check the code, never the message.

### Migrating to enforced write access (@donotdev/core 0.3.16)

Five changes. For each: what changes, how the app finds out, the fix.

**1. `dndev deploy` applies the entity SQL with the migrations.** Every deploy that includes `migrations` (picked in the menu, `--scope migrations` or `all`, on the app that holds `supabase/migrations`) pushes the pending migrations, then applies the SQL built from the entities (policies, grants, CHECKs, triggers, guards, indexes) in one transaction. It never drops a table, a column or a row. It locks every entity table (`ACCESS EXCLUSIVE`, and `storage.objects` with upload fields) until it commits, and waits at most 5 s for those locks (`lock_timeout`), so production queries never queue behind a deploy. *Finding out:* the deploy log shows `Entity SQL applied`; a refusal stops the deploy: `The database refused the entity SQL (rolled back, deploy stopped): …`; an entity file that does not load stops it: `Entity SQL generation failed: Failed to import entity file …`. A table busy with a long query or transaction stops it too: `… canceling statement due to lock timeout A table was busy: …` (nothing applied; deploy again). *Fix:* a migrations deploy needs `SUPABASE_ACCESS_TOKEN` in `.dndev.secrets` (migrations and entity SQL go through the Management API; no database password); a deploy without `migrations` never applies the entity SQL. Rehearse with `dndev deploy --dry-run` (builds the SQL, logs the POST).

**2. Framework policies carry the `dndev:policy` marker; a hand-written policy with a generated name stops the apply.** Generated policy names are `<table>_select`, `_insert`, `_update`, `_delete`. A same-name policy without the marker that is not one the framework generated (now, before the marker, or while the operation had another role) fails the apply (nothing applied). *Finding out:* the deploy (or the migration) fails with `dndev: table public.<table> has a policy <table>_<op> that the framework did not write (no dndev: marker); the generated SQL would replace it. Keep it as a restriction on top of the generated policy, under its own name (a permissive policy beside the generated one would widen it; ALTER POLICY cannot make it restrictive), in a migration, then apply again: DROP POLICY <table>_<op> ON public.<table>; CREATE POLICY <table>_<op>_custom ON public.<table> AS RESTRICTIVE FOR <command> TO <roles> USING (…) WITH CHECK (…);` (the statement is written from the live policy: its command, roles and expressions). *Fix:* a new migration with that statement. Permissive policies are OR-ed: a hand-written policy kept permissive (or only renamed: `ALTER POLICY … RENAME` keeps it permissive, and `ALTER POLICY` cannot change that) next to the generated one lets through everything either allows. A restrictive policy is AND-ed: it only narrows the entity's access, e.g.:

```sql
-- was: CREATE POLICY "publicNotices_select" ON "publicNotices" FOR SELECT USING (<window rule>);
DROP POLICY IF EXISTS "publicNotices_select" ON "publicNotices";
CREATE POLICY "publicNotices_select_window" ON "publicNotices" AS RESTRICTIVE FOR SELECT USING (<window rule>);
```

A rule wider than the entity's access belongs in the entity (`access`, `ownership`), not in a policy. Policies equal to what the framework generated earlier (before the marker, or for another role of the operation) are adopted silently (marked on the next apply).

**3. Update and delete below admin check row ownership.** *Finding out:* build / start fails at `defineEntity`: `Entity '<Name>': access.update is 'user' but nothing says which rows a non-admin may update. Declare ownership: { ownerFields: ['createdById'] } (each user changes the rows they own), or set access.update to 'admin'.` At run time a non-owner's write is `permission-denied` (client and CRUD service: `<Name>: update needs access.update <audience>; the caller (role …, tier …) does not pass it on this row.`; direct PostgREST: no row changed). *Fix:* add `ownership: { ownerFields: [...] }`, or raise `access.update` / `access.delete` to `'admin'`. A removal by update (`remove(id)`, or any update setting `status: 'deleted'`) needs `access.delete`: with `access.delete: 'admin'` and `access.update: 'user'`, a user's `remove()` is now `permission-denied` (`<Name>: setting status 'deleted' deletes the row: it needs access.delete admin; the caller (role …) does not pass it.`; direct PostgREST: `DN403` `<table>_status_not_editable: … it deletes the row (rule: admin)`). *Fix:* lower `access.delete` to the role that removes rows (owners still apply), or remove them from server code. Creates check owners too: below admin each owner field of a new row is empty or the caller's id (`<Name>: a row is created for its creator only: below admin, <field> must be empty or the caller's id.`; direct PostgREST: `new row violates row-level security policy`). *Fix:* let the creator be the owner, or create rows for others from server code. Handing a row to another owner (an update that sets its owner fields so that none names the caller) is refused the same way everywhere: client (when the CRUD service holds the row), functions and database (`WITH CHECK`); admins and server code do it.

**4. The database enforces `editable`.** *Finding out:* a client write of a field the role may not write fails before sending: `permission-denied`, message `<Name>.<field> needs editable admin; the caller (role 'user', tier …) may not write it on update. …` or `<Name>.<field> is locked (create-only): only admins and server code write it; …`, `details: { field, rule }`. A direct database write fails with SQLSTATE `DN403`: `<table>_<column>_not_editable: role user may not write <column> on update (rule: create-only)` (the adapter maps it to `permission-denied` with `details.field` / `details.rule`). An update that sends a locked field with its stored value is not a write of it: the database and the CRUD functions compare with the stored row, and the client check does too when the update goes through the CRUD service (`useCrud`, forms: it passes the row it holds, `CrudOperationOptions.stored`); a direct `adapter.update()` without `stored` counts every sent locked field. *Fix:* declare the field for the role that writes it (`editable: 'user'`, `'create-only'` for values set once at creation), or move the write to server code (Edge function, RPC, trigger: service role and `SECURITY DEFINER` code are not checked). Typical cases: a guest-create entity whose fields are `editable: 'admin'` (a contact form: set them `'create-only'` or leave `editable` out); a create-only field the owner fills once later (e.g. a company number): an Edge function or RPC writes it. Not affected: `editable: 'computed'` fields, written by whoever writes the row (forms keep saving them). Not refused either: a value the caller did not send. On insert a restricted column may hold its own default (a `DEFAULT` your migration set, a sequence or identity value); on update a generated column (`GENERATED ALWAYS … STORED`) is skipped. A restricted column whose default changes at each evaluation (`random()`, `gen_random_uuid()`, `clock_timestamp()`) cannot be told from a sent value: an insert below its role is refused, so set it from server code.

**5. Supabase CRUD function factories take the entity.** `createSupabaseCreateEntity`, `createSupabaseUpdateEntity`, `createSupabaseDeleteEntity`, `createSupabaseBulkEntity`, `createSupabaseGetEntity`, `createSupabaseListEntities` and `createSupabaseAggregateEntities` are `(entity, options?)` (list: `(entity, card?, options?)`): the entity is the only argument that says what the function serves (collection, schemas, access and `editable` rules all come from it), `options` the app's security context (`security`: PII encryption, audit; required for an entity with `security.piiFields`). The old `(collection, createSchema, draftSchema, requiredRole, …, entity?)` shape is gone: no role argument, the function lets every caller in and runs as the caller (database role, minted token); who may do what is the database's. Firebase's factories (`createEntity`, `updateEntity`, `deleteEntity`, `bulkEntity` and their `*LogicFactory`) keep their signatures and check every write against the entity passed as their last argument, else the one `defineEntity` registered for the collection. *Finding out:* a call with the old arguments fails the app's typecheck; a Firebase factory with no entity throws at creation: `No entity registered for collection '<collection>': pass the entity to the CRUD function factory (createSchemas(entity) needs defineEntity) so its access and editable rules are checked` (`DoNotDevError`, code `internal`). *Fix:* Supabase: `createSupabaseCreateEntity(contactEntity, { security })`; Firebase: pass the entity as the last argument or import the entity file in the function's module. `createSupabaseCrudFunctions(entities, options)` (the framework's `crud` Edge function template) already passes each entity it is given.

---

## 6. Multi-Tenancy (Scope)

```typescript
registerScopeProvider('company', () => companyStore.getState().currentCompanyId);

export const clientEntity = defineEntity({
  scope: { field: 'companyId', provider: 'company' },
  // ... (companyId auto-added, all CRUD ops auto-scoped)
});
```

See `lookup_symbol("registerScopeProvider")`.

---

## 7. Data Fetching & Pagination

### Default: Auto Mode (zero config)

```tsx
<EntityList entity={productEntity} />
```

That's it. The framework handles pagination automatically:

1. **First fetch** - loads up to 1000 items client-side (instant search, sort, filter in the browser)
2. **If total > 1000** - auto-switches to server pagination (fetches one page at a time via cursor)

You never need to configure pagination mode. It just works.

### Forcing a Mode (rare)

| Mode | Behavior | When to force |
|------|----------|---------------|
| `pagination='auto'` (default) | Client-side up to 1000, auto-switches to server if more | Never - this is the default |
| `pagination='client'` | Always client-side, fetches all | You know the dataset is small and want instant filters |
| `pagination='server'` | Always server-side, cursor pagination | You know the dataset is huge and want minimal fetch |

```tsx
// Force server pagination with custom page size
<EntityList entity={productEntity} pagination="server" pageSize={50} />
```

### Rows per Page

`pageSize` is the page size the table starts with (default 25). `pageSize={0}` shows every
row on one page, the same as "all" in the rows-per-page selector. The visitor's pick in the
selector wins until reload. Server pagination needs a size above 0.

```tsx
// Every row on one page (client mode: the whole list is already fetched)
<EntityList entity={productEntity} pageSize={0} />
```

### What Changes When Auto-Switches to Server

| Feature | Client mode (< 1000) | Server mode (> 1000) |
|---------|----------------------|----------------------|
| Search | Instant (in-memory) | Re-fetches per query |
| Sort | Instant | Re-fetches |
| Filters | Instant | Re-fetches |
| Page navigation | Instant | Fetches next page |

Server mode fetches only `pageSize` items per request - not the whole collection.

### Reading Data to Render (CSR + SSR)

Data a page **renders** comes from the read hooks, never from `useCrud` actions in a `useEffect`.
The hooks read through the CRUD cache, which the server fills during the render (Next.js SSR):
the first HTML carries the content (SEO, AI search). Effects never run on the server, so
`get(id)` / `query()` in a `useEffect` ships a loader instead of the page.

| Render | Hook |
|--------|------|
| One record (detail / edit page) | `useCrudDoc(entity, id)` - pass `null` to wait (e.g. `id === 'new'`) |
| A list (admin, filters, search) | `useCrudList(entity, options)` |
| A public list (cards) | `useCrudCardList(entity, options)` |
| A database view (report) | `useReport(view, { schema, queryOptions })`, `schema` = `viewSchema(view, { column: { type, validation } })` (`@donotdev/core`: typed, strict rows) |

```tsx
// Correct: server-rendered, reactive to every edit
const { data: product, loading, notFound } = useCrudDoc(productEntity, id);

// WRONG: client-only, the server HTML is a spinner
const { get } = useCrud(productEntity);
useEffect(() => { get(id).then(setProduct); }, [id, get]);
```

**Missing record on Vite.** While `notFound` is true for the record the URL names, `useCrudDoc` adds `<meta name="robots" content="noindex">` to the document head (removed when the record shows up or the component unmounts): a client-rendered app answers every URL with HTTP 200, so crawlers must not index the not-found state. The record the URL names: the current route (route manifest, the URL as is: Vite URLs carry no language, matched by `matchRoute` from `@donotdev/core`, the AutoMetaTags matcher: a static route of the same path wins) declares the entity in its PageMeta (`entity: productEntity` → `meta.entity`, the collection read) and one of its `:param` values is the `id` read (`/produits/:id`, `useCrudDoc(productEntity, id)`). A secondary read on the page (a missing brand on a valid product page, any read on a route without `entity`) never adds it. Next adds nothing: its entity pages answer a missing record with a real 404 (`notFound()`, see ui `SEO.md`).

**Next: who the server read is for.** The generated per-request layout (visitors with an auth cookie) passes the request's cookies to
`NextJsAppProviders` (CLI template), so server reads run as the visitor (their access token) and
the first paint is final. Nothing to do in pages.

`get` / `query` stay for imperative reads in event handlers (button click, submit, export).

---

## 8. Bulk CRUD (partial success)

For multi-row saves (editable lists, "apply to selected", reorder lists). One call, one toast. Update 100 rows: if 90 work and 10 fail, the 90 stay written and `failed` says which 10 and why.

```tsx
const { bulk } = useCrud<Event>(eventEntity);

await bulk({
  inserts: newEvents,
  updates: editedEvents.map(e => ({ id: e.id, patch: e })),
  deletes: removedEventIds,
});
// { insertedIds, updatedIds, deletedIds, failed } — written ids in input order per bucket;
// failed: [{ op: 'update', id: 'e7', error: 'Update affected 0 rows: … access denied' }]
```

**Non-negotiable semantics:**

| # | Guarantee |
|---|-----------|
| 1 | **Partial success, no rollback.** Each row succeeds or fails on its own; written rows stay written; `failed` lists the others with the reason. Supabase writes directly under RLS (no edge function): deletes `.in(id)`, inserts as one array insert, updates grouped by identical patch ("one value on N rows" = one request); rows RLS skips are reported failed. Firestore `writeBatch`, GraphQL and REST endpoints commit their batch as one unit (`failed` is empty, or the call throws). |
| 2 | **Few round-trips.** One adapter call; Supabase chunks ids (100) and runs requests 6 at a time. |
| 3 | **One toast.** Error toast with the failed count when rows failed, else success once if any op succeeded. `{ showSuccessToast: false }` suppresses the success toast. |
| 4 | **One audit entry.** `crud.bulk` with `{ inserts, updates, deletes }` counts. Anomaly detection on `bulk.deletes` fires on the bulk count, not the row count. |
| 5 | **One rate-limit hit.** Checked at entry, not per op. |
| 6 | **Validation up-front.** Inserts against `create` schema before the adapter call. |
| 7 | **Collision rejection.** Same id in `updates` + `deletes`, or `inserts` + `updates`, throws `BulkCollisionError` before any write. |
| 8 | **Empty bulk is a no-op.** `bulk({})` returns zeroed result without hitting the wire. |
| 9 | **Optimistic.** Store applies all 3 buckets; confirms the rows written, reverts only the rows in `failed`. If the call throws (batch not attempted: no session, collision), everything is reverted. |

Catch the specific error for collision handling:

```tsx
import { BulkCollisionError } from '@donotdev/core';

try {
  await bulk(ops);
} catch (err) {
  if (err instanceof BulkCollisionError) {
    // Show the user which ids conflict (err.collidingIds).
    return;
  }
  throw err;
}
```

**Concurrency**: bulk does NOT acquire per-id locks. A single-row op racing with a bulk on the same id resolves last-write-wins at the adapter. Route everything through bulk or coordinate at a higher layer if strict ordering matters.

See `lookup_symbol("BulkOperations")`, `lookup_symbol("BulkResult")`, `lookup_symbol("BulkCollisionError")`.

### Writing a record and its related records

There is no cross-collection write call: write the record first (`add` / `update`: the server assigns a new record's id), then each related collection with `bulk`, the link field set to the id the server returned (`form.writePending()` does it for a form's extensions and joined rows). Each call saves as much as it can. When several writes must be all-or-nothing, make them one database function (the backend's transaction) and call it.

## 9. Filters (`EntityFilters`, `useCrudFilters`, `applyFilters`)

`EntityFilters` (`@donotdev/crud`) builds one filter per filterable field of `fieldsToFilter` (default: `listFields`, else all fields) visible to `caller` (role and tier rules; default a guest), and reads/writes the filter state of `useCrudFilters({ collection: filterKey ?? entity.collection })`. `useCrudList` / `useCrudCardList` (and `EntityList` / `EntityCardList`) apply the state of their collection with `applyFilters`: every field filter must match (AND across fields).

The row of "Clear all filters" and the active filter tags is always in the layout: the first active filter does not move the fields or the results. Tags that do not fit wrap onto another row.

**Sort (default on, `hideSort` opts out).** The bar ends with a sort select; its default is `entity.defaultSort`, else newest first (`createdAt`), and the same value orders `useCrudList` / `useCrudCardList` from the first render (query `orderBy`). Options: newest, name A to Z / Z to A, each `entity.sortFields` field ascending / descending; an `entity.defaultSort` that is none of these comes first as "Recommended" (`crud:filters.sort.recommended`). `extraSorts` (`CrudExtraSort[]`: `{ field, direction, label }` on a field the entity does not have, e.g. a price from another table) adds the app's own sorts after them: the list hooks never send those to the database nor apply them (`isAppSort`); the app reads the choice (`useCrudSort`) and orders its loaded list. A list with its own order (table column sort, picker) pairs `hideSort` on its bar with `barSort: false` on its list. Own fetch: `useCrudSort({ collection, entity })`. Details and examples: `guidelines/COMPONENTS.md` (EntityFilters).

**Read as a visitor (`asGuest`, `useCrudList` / `useCrudCardList`).** An admin's read skips the entity's hidden statuses and `access.readWhen`. Public UI that must show what visitors see whoever is signed in (a shop's current notices) passes `asGuest: true`: the visitor filter (`readFilterOf` for `guestCaller()`) is added to the query, its time operands resolved when the list mounts. Entity form only. The database still applies the caller's own access.

**Matching per filter type** (`getFilterType(field.type)`, `matchesFilter`):

| Filter type | Field types | UI | Match |
|---|---|---|---|
| `select` | `select`, `combobox`, `radio`, `boolean`, `checkbox`, `switch` | Multi-select of `validation.options` (translated labels; else the values in the data) | Exact, case-sensitive value; several selected values = OR (`['serum', 'essence']`) |
| `multiselect` | `multiselect` | Multi-select of `validation.options` | Any of the row's items is selected (`['dry','oily']` matches `['oily']`) |
| `reference` | `reference` (custom types with `validation.reference`: register `filterType: 'reference'`) | Multi-select of the ids in the data, labelled like list cells (`useReferenceResolver`: `labelFields` / `displayField`; raw id until resolved or when the document is unknown) | Exact id; several = OR |
| `text`, `address` | text-like types, `address` | "Contains" text input (applies 250ms after typing stops; emptied = no filter) | Case-insensitive substring (`address`: of `formatted_address`) |
| `range` | number, price (`amount`), date, year, time... | Min/max | Inclusive (the max day to its end; a month or week by its first day); min-only excludes empty values, max-only keeps them |
| `rating` | `rating` | Stars, under the same floating label as the other filters | At least the value |

Every filter takes one cell of the grid (a range shows min and max side by side; no filter spans two columns). With active filters, a small link-style "Clear all filters" (`crud:filter.clearAll`) shows above the grid, followed by their chips ("Field: option", `crud:filters.chip`: the separator is the locale's, `Usage : Lèvres` in French); there is no Clear button otherwise.

`collapseOnPhone` (inline variant, default `false`): below tablet (768px) the fields fold into one "Filters" button (`crud:filters.button`, the number of active filters as its badge) that opens them in a Sheet, with a "Sort" dropdown beside it (`crud:filters.sort.button`, the choices checked as in a select), so the results start right under them; the count stays inline under the button. CSS picks the view (utilities `dndev-phone-only` / `dndev-hide-phone`): the server HTML is already final. With a single filter field nothing folds.

Under the grid, `EntityFilters` always shows how many items match the active filters (`crud:filters.count`, pluralised, muted small text, start-aligned): `applyFilters` over the `data` prop (or the auto-fetched items) with the current state. Inline, by design (owner, 2026-11-26: not a layout bug), the count takes no height of its own: it sits in the gap between the filters and what follows them (the page's Section gap, `--gap-lg`), so the results start where they would without it; give the results that gap (consecutive Sections already do). In the sidebar variant it ends the panel, in the flow. `hideCount` turns it off (default `false`), e.g. when the page already shows a count of its own.

Options are counted per stored value from the rows matching the other filters (array values: per item) and disabled at 0. Chips show the option's translated label / the reference's resolved label. A multi-select shows its selection: the label of one value, `filters.selected` (`{{count}} selected`, pluralised) for several. A filter state value may be a string or an array for option fields (`setFilters({ type: 'toner' })` still works); `EntityFilters` writes arrays.

**Wildcard value** (`field.filter.wildcard`, since 0.3.0): a stored value meaning "every option".

```typescript
skinTypes: { name: 'skinTypes', type: 'multiselect', filter: { wildcard: 'all' }, validation: { options: [...] }, ... }
```

`all` is not offered as a filter choice; a row holding it (value or array item) matches any selection of that field and counts for every option. So does a row with no value in it (since 0.5.0): a field left empty restricts nothing. Without a `wildcard`, an empty value matches no selection. Applies to `select`, `multiselect` and `reference` filters (`applyFilters`, `EntityFilters`; direct `matchesFilter` callers pass `field.filter` as 4th argument).

**URL sync** (since 0.3.0): a filter state syncs with the URL when its key is the collection of an entity defined with `defineEntity` (the page list's state). Pickers and dialogs with a custom `filterKey` never touch the URL.

| | |
|---|---|
| Write | `setFilters` → `history.replaceState` after 500ms (router state and hash kept), dropped if the page changed meanwhile. Only the entity's own `f_*` params are rewritten. |
| Read | Page mount (`useCrudFilters` effect: render never writes the store; the first client render already shows the URL's filters), and every URL change: back/forward, router navigations, links (Navigation API `currententrychange`; without it, `popstate` + mount). A URL without the entity's `f_*` params keeps the stored state: filters stay until the user clears them (a list reached by a link, a form's leave, the breadcrumb). Server render and hydration: no filters (no hydration mismatch), the URL's apply right after. |
| Format | `f_<field>=<value>` percent-encoded (commas safe). Option fields (`select`, `multiselect`, `reference`): one param per value, always read back as an array (`?f_type=serum&f_type=essence`). Ranges: `f_<field>_min` / `f_<field>_max`. Text: one param, a string. Field types decide, not the value. |
| Opt-out / in | `useCrudFilters({ collection: 'products', urlSync: false })` (or `<EntityFilters urlSync={false} />`); a custom key: `<EntityFilters filterKey="products#dialog" urlSync />` (`useCrudFilters` needs `entity` then). Store level: `useCrudStore.getState().setFilterUrlSync(key, entity \| null)`. |

One URL-synced state per page: another collection's list on the same page reads the same `f_<field>` params when field names coincide (e.g. `f_status`); set `urlSync: false` on it.

### Where operators (`queryOptions.where`, server-side)

`{ field, operator, value }`, `operator` a `CrudOperator` (`CRUD_OPERATORS`, `@donotdev/core`): `==`, `!=`, `<`, `<=`, `>`, `>=`, `in`, `not-in`, `array-contains`, `array-contains-any`, `contains`.

`contains` (since 0.5.0): the text column holds the value, any case (SQL `ILIKE '%value%'`; the value's `%`, `_` and `\` match as typed). It runs in the database, so it pages right (`limit`, cursor) and needs no client scan. Only on an adapter declaring `supportsContains` (`ICrudAdapter`): Supabase. Firestore has no substring query (nor the Firebase functions, GraphQL, REST and demo adapters): there a search UI offers no server text search (`getCrudService().supportsContains()` false; the bot console's Review tab hides its search). `EntityList` / `useCrudList` search stays client-side (`searchQuery`) everywhere. On Supabase PostgREST reads `*` in the value as `%` (a wildcard).

```tsx
const { rows } = useReport<Row>('ai_conversations', {
  schema: aiConversationView,
  queryOptions: { where: [{ field: 'texts', operator: 'contains', value: search }] },
});
```

A view column used only to filter is declared `visibility: 'hidden'` in its `viewSchema`: filtered on, never read.

---

## What's Available

### Components (`@donotdev/ui`)

| Component | One-liner |
|-----------|-----------|
| `EntityList` | Table list with search, filters, pagination, routing |
| `EntityCardList` | Card grid with search, filters, favorites, routing |
| `EntityFormRenderer` | Auto-generated form from entity (create/edit) |
| `EntityDisplayRenderer` | Read-only detail view, auto-fetches by ID |
| `EntityRecommendations` | "You may also like" related items |

### Templates (`@donotdev/templates`)

| Template | One-liner |
|----------|-----------|
| `ProductCardListTemplate` | Shop card grid with price, image, sale badges |
| `CarCardListTemplate` | Automotive listing with mileage, year |
| `CarDetailTemplate` | Car detail with gallery, specs, price |
| `InquiryFormTemplate` | Contact form (Customer + Inquiry, GDPR) |
| `InquiryAdminTemplate` | Admin dashboard for inquiries |
| `HomeTemplate` | Landing page |
| `LoginTemplate` | Auth login page |
| `OAuthConsentTemplate` | OAuth consent page: an agent (MCP client) asks to act for the signed-in user, who connects it or cancels (Supabase Auth OAuth 2.1 server; page `auth: true`). Its wording is overridden per app: `namespace` prop, `templates.oauthConsent.*` keys, only those that differ |
| `ConnectedAgents` / `ConnectedAgentsCard` | « Connected agents »: the agents the user allowed, each with [Disconnect]; only when the app has an MCP server (Next build, `NEXT_PUBLIC_DNDEV_MCP_PATH`). `ProfileTemplate` shows it; an own account page places the card (card grid) or the list (own section) |
| `ProfileTemplate` | Account page: header + status, sections edited in place (`ProfileSection`, `ProfileEntitySection`), danger zone (templates guideline PROFILE.md) |
| `DashboardTemplate` | Admin dashboard |
| `CheckoutTemplate` | Stripe checkout |
| `BillingSuccessTemplate` | Post-checkout success |
| `UserSubscriptionTemplate` | Manage subscription |

### Hooks (`@donotdev/crud`)

> **Always destructure `useCrud`.** The returned object is a new reference every render.
> Individual methods (`get`, `query`, `add`, `update`) are `useCallback`-stable.
> Put destructured methods in dependency arrays, never the whole object.
>
> ```tsx
> const { query, add } = useCrud<Car>(carEntity);                 // Correct
> const onExport = useCallback(() => query({...}).then(download), [query]); // Stable dep
>
> const crud = useCrud(carEntity);                                 // WRONG
> const onExport = useCallback(() => crud.query({...}), [crud]);   // New callback every render
> ```
>
> Rendering data? Use `useCrudDoc` / `useCrudList` / `useCrudCardList`, not `get`/`query`
> in a `useEffect` (see [Reading Data to Render](#reading-data-to-render-csr--ssr)).

| Hook | One-liner |
|------|-----------|
| `useCrud` | To do something, loads nothing by itself: `add`, `update`, `delete`, `set`, `bulk`, and one-off `get` / `query` in a handler |
| `useCrudDoc` | One document, reactive to every edit/delete (detail pages) |
| `useCrudList` | Real-time list with search, filters, sort applied |
| `useCrudCardList` | Same as `useCrudList`, optimized for public card views |
| `useReport` | A database view as a read-only report: loads on every mount, reloads after a confirmed save, never cached across visits (`useReport(view, { schema, queryOptions, pagination?, page?, pageSize? })` → `{ rows, total, effectiveMode, loading, fetching, error, refresh }`). Report read: exactly the schema's visible columns (no `id` / `status` added), the database's order unless `orderBy`, rows without an `id` (key items by a view column), a cursor needs an `orderBy`. Pages: `useCrudList`'s modes and code (`utils/cursorPages`): `'auto'` (default, as the lists: one counted read of up to `AUTO_CLIENT_LIMIT` rows, server pages beyond; no `orderBy` needed under that count), `'client'` (the whole view, no count), `'server'` (by cursor on the first `orderBy` field, required); wire the DataTable as EntityList does (`currentPage` / `total` / `onPageChange` only when `effectiveMode === 'server'`) |
| `useCrudFilters` | Filter state per collection (URL-synced for entity collections, see [Filters](#9-filters-entityfilters-usecrudfilters-applyfilters)), auto-consumed by list hooks |
| `useEntityForm` | Form state for custom form layouts |
| `useChildRows` | A record's child rows, joined to the form open on it and saved by its Save |
| `useEntityField` | Single-field control for custom form layouts |
| `useEntityFavorites` | Local favorites (localStorage) |
| `useRelatedItems` | Fetch related items by reference field |
| `useFileUpload` | File upload with progress tracking |
| `useUnsavedChangesWarning` | Warn before leaving with unsaved changes |

### Utilities (`@donotdev/crud`)

| Utility | One-liner |
|---------|-----------|
| `formatValue` | Format any field value for display (UI-language money, status badges, compact list-cell forms) |
| `applyFilters` / `applySearch` / `applySort` | Processing pipeline (what `useCrudList` does internally); `matchesFilter` one value ([Filters](#9-filters-entityfilters-usecrudfilters-applyfilters)) |
| `registerFieldType` | Register custom field type |
| `validateEntity` | Validate entity data against schemas |
| `isFieldEditable(entity, field, caller, op, row?)` / `getFieldsForOperation` | Field editability / form fields, from the entity descriptor (`vector` fields never in a form) |
| `callerMay(entity, op, caller, row?)` | Whether the UI offers an entity operation (`access.<op>` audience; UX only) |

### Routing (`@donotdev/ui`)

| Symbol | One-liner |
|--------|-----------|
| `useNavigate` | Programmatic navigation (Vite/Next.js auto-detected) |
| `useParams` | Read route params |
| `Link` | Declarative navigation |
| `AuthGuard` | Protect routes by auth + role |

**Convention:** `/${collection}` (list) - `/${collection}/new` (create) - `/${collection}/:id` (detail/edit)

---

## Built-in Field Types

| Category | Types |
|----------|-------|
| **Text** | `text`, `email`, `tel`, `url`, `color`, `password`, `textarea`, `richtext` |
| **Number** | `number`, `currency`, `price`, `range`, `year` |
| **Boolean** | `checkbox`, `boolean`, `switch` |
| **Date/Time** | `date`, `datetime-local`, `time`, `week`, `month`, `timestamp` |
| **Selection** | `select`, `combobox`, `multiselect`, `radio` |
| **Files** | `file`, `files`, `document`, `documents`, `image`, `images` |
| **Complex** | `geopoint`, `address`, `map`, `array` |
| **Special** | `avatar`, `badge`, `hidden`, `submit`, `reset` |

**Browser autofill** (HTML `autocomplete`, set by the field type, nothing to declare): `email` → `email`, `url` → `url`, `tel` → `tel-national` (the dial code has its own picker), `password` → `new-password` (an entity form sets a password; sign-in forms are `@donotdev/auth`'s). A `text` field sends no token: the browser guesses from its name and label (address lines, postal code, city). Filters and search inputs keep `one-time-code`, so the browser offers nothing there.

**Field options placement** (as typed by `UIFieldOptions`):
- Upload types (`file`, `files`, `document`, `documents`, `image`, `images`): `options.fieldSpecific.maxSize` (bytes; files and documents: default 50 MiB / 25 MiB, `UPLOAD_MAX_SIZE_DEFAULTS`; images: the picked original, 10 MB), `options.fieldSpecific.storagePath` (a sub-folder under the entity's folder: files are stored at `<collection>/[<tenant>/][<owner>/][<storagePath>/]<file>`, `<tenant>` for a scoped entity (the current tenant), `<owner>` the row owner's id when owners write the entity (the form's value of the entity's first owner field, the stored row's on edit, else the caller: an admin filling a user's row stores in that user's folder; several owner fields: only the first keys the folder, so owners through another field cannot read or write the row's files); every segment is known before the insert, so create and edit forms upload alike. The fields build it inside an entity form: `EntityFormRenderer`, or a custom form whose `useEntityForm` has a `formId` (and `caller: useCaller()` for an owner folder) and whose fields sit in `<UploadProvider formId={formId}>` (`useUploadFolder`). No tenant selected, or no owner id: the upload fails. Supabase guideline, "Storage Rules (generated)"), `options.fieldSpecific.bucket` (public files; default `'uploads'`, `DEFAULT_UPLOAD_BUCKET`). Images also take `options.fieldSpecific.storedMaxSize` (largest stored WebP; default 1.2 bytes per pixel of the `image.maxWidth` x `maxHeight` box). Top-level `options.maxSize` / `options.storagePath` are ignored.
- Storage rules (Supabase): the bucket, its size limit and types, and who may write each collection's folder come from these fields and their entity's rules: the deploy writes them (`uploadStorageOf`, `@donotdev/core`; Supabase guideline, "Storage Rules (generated)"). The uploads go to the field's `bucket`, so the app configures no bucket. A hard delete removes the row's files (Supabase and Firebase CRUD services) unless another row of the collection still holds the same stored value (two rows saved with one proof keep it); a soft delete keeps them. Firebase Storage has one bucket per project: `bucket` there throws, and its storage.rules stay hand-written (write them for the same `<collection>/[<tenant>/][<owner>/]` folders).
- Accepted types (`file`, `files`, `document`, `documents`): `options.fieldSpecific.accept`, HTML `accept` syntax (comma-separated MIME types, `type/*` families, `.ext` extensions; a file matching any token is taken), used by the picker and the validation. Default: `file` / `files` any type; `document` / `documents` the document types (PDF, Word, Excel, PowerPoint, text, Markdown, HTML, CSV), replaced (not extended) by `accept`, e.g. `'image/*,application/pdf'` for a photo or PDF proof. Image fields take images only.
- Private files (`file`, `files`, `document`, `documents` only): `options.fieldSpecific.private: true` stores the upload in a private bucket (`fieldSpecific.bucket`, default `'private'`). The stored value is `{ private: true, path, filename, size, mimeType, uploadedAt }` (no URL, no bucket: `path` is the object path within the field's bucket); display, preview and download request a signed URL valid 60 s, in the field's bucket, when the user opens the file. Supabase: `dndev deploy` creates the bucket (`public = false`) with SELECT for the field's `visibility` readers in the file's scope folder (the reader signs) and writes for its writers; a bucket shared by public and private fields fails generation. `FirebaseStorageAdapter` rejects private files.
- **Any upload field not visible to guests must be `private: true`.** A public bucket serves a file to anyone holding its URL, and `visibility` only hides the field in the UI and the API: a public file of an admin-only or member-only field is still public. `dndev deploy` fails on such a field, naming it (Supabase). The cost of private: no permanent URL; every display, preview or download first asks for a signed URL (valid 60 s: one request per open, the file shows once it returns), checked by the bucket's read policy. Only `file` / `files` / `document` / `documents` can be private: an image field must be visible to guests (no private image support).
- Image processing (`image`, `images`): the browser resizes on a canvas and encodes WebP with the WASM encoder `@jsquash/webp` on every browser (Safari's canvas cannot encode WebP and returns PNG), then uploads `<name>_full.webp` + `<name>_thumb.webp`; an encoder output without the `RIFF....WEBP` signature throws, nothing is uploaded. Settings: `options.fieldSpecific.image` (`maxWidth` / `maxHeight` default 1920 / 1440, `thumbWidth` / `thumbHeight` 300 / 225, `aspectRatio` `'original'` or a number, `quality` 0.85, `thumbQuality` 0.65, `background` `'#FFFFFF'` or `'transparent'`; invalid values throw). The encoder (about 350 KB of wasm) loads on the first upload only, never for visitors. Vite: the framework config keeps `@jsquash/webp` out of the dev optimizer (`BUNDLING.wasmPackages`); Next.js (Turbopack or webpack) emits the wasm as a static asset; nothing to configure. The framework CSP adds `'wasm-unsafe-eval'` to `script-src` only for apps that upload images: they depend on `@donotdev/crud` and `@donotdev/auth` and their entities have an `image` / `images` field (without it browsers refuse to compile the encoder); a visitor site sharing the entities without sign-in does not get it. A Vite or static-export app regenerates its committed vercel.json by running dev or build once (APP_CONFIG guideline, headers). The defaults above are `IMAGE_PROCESSING_DEFAULTS` (`@donotdev/core`); the storage rules size the bucket limit from the same box.
- `range`: `options.showValue` (top level, not under `fieldSpecific`).

**Form row** (`field.row`, top level like `group`): consecutive fields with the same `row.name` share one line in `EntityFormRenderer` (postal code + city), each `row.grow` shares wide (CSS `fr`, default 1), stacked on phones. `defineEntity` throws when the fields of a row are not declared one after the other or `grow` is not a positive number.

```typescript
billingPostalCode: { name: 'billingPostalCode', label: 'fields.postalCode', type: 'text', visibility: 'user', row: { name: 'billingCity', grow: 1 } },
billingCity: { name: 'billingCity', label: 'fields.city', type: 'text', visibility: 'user', row: { name: 'billingCity', grow: 2 } },
```

---

## Custom Field Types (escape hatch)

When built-in types don't fit, register your own with `registerFieldType`. One call wires form component + display formatter + filter.

```typescript
import { registerFieldType, useController } from '@donotdev/crud';
import type { ControlledFieldProps } from '@donotdev/crud';

function StatusTierField({ fieldConfig, control, t }: ControlledFieldProps) {
  const { field, fieldState } = useController({ name: fieldConfig.name, control });
  return (
    <select value={field.value ?? ''} onChange={(e) => field.onChange(e.target.value)}>
      <option value="basic">Basic</option>
      <option value="premium">Premium</option>
    </select>
  );
}

registerFieldType({
  type: 'statusTier',
  controlledComponent: StatusTierField,
  displayFormatter: (value) => value ? String(value).charAt(0).toUpperCase() + String(value).slice(1) : '-',
  filterable: true,
  filterType: 'select',
});
```

Then use in entity, with its value shape: `tier: { name: 'tier', label: 'tier', type: 'statusTier', visibility: 'guest', validation: { schema: v.picklist(['basic', 'premium']) } }`

`registerFieldType` is UI-only (client code, invisible to server functions and generators): the entity says the stored value. A custom type needs `validation.schema` (Valibot schema of the stored value) or `validation.reference` (referenced collection: the value is an id). Without either, `defineEntity` throws, naming `entity.field`. Value order, everywhere: `validation.schema` > `validation.reference` > built-in type (`BUILTIN_VALUES`, `@donotdev/core`).

Custom display formatters render cards/lists only: entity SEO (`deriveEntitySeo`, also on the Next server) shows a custom type's raw value. For a translated label in both, use the field's `options.displayValue` (or the entity `seo.title`).

See `lookup_symbol("registerFieldType")`, `lookup_symbol("ControlledFieldProps")`.

---

## i18n

**Namespace:** `entity-${entity.name.toLowerCase()}` (customizable via `namespace`).

```json
{ "fields": { "name": "Product Name", "price": "Price" }, "name": "Product" }
```

Status labels: entity namespace -> `crud` namespace fallback.

### Translated content (`i18n: true`, since 0.2.3)

Labels above are UI strings. **Record values** (a product description) are translated per field:

```typescript
description: { name: 'description', label: 'fields.description', type: 'textarea', visibility: 'guest', i18n: true },
```

- Types: `text`, `textarea`, `richtext`, `field-array`. Any other type throws when schemas are built.
- Storage: the field keeps the **default language** (`i18n.fallbackLanguage`). The other languages live in the companion `descriptionI18n` (`{ en: '…', de: '…' }`); Supabase column `description_i18n jsonb NOT NULL DEFAULT '{}'` (the SQL generator emits it; existing tables need the `ADD COLUMN`), Firestore nested map. Same visibility as the field.
- Reads: `useCrudDoc`, `useCrudList`, `useCrudCardList` (and reference labels) return the field in the **current language**. Missing or empty translation → the stored default-language value. The cache keeps stored rows, so a language switch re-renders without a request. Client sort/filter/search see the current language.
- **Edit forms: `translate: false`** (`useCrudDoc(entity, id, { translate: false })`), or the form would load a translation and save it as the default-language value.
- **Editing shows every language.** `EntityFormRenderer`: one input per app language, default first, each labelled "Label (Language)" (`crud:form.translatedLabel`); the others are bound to `descriptionI18n.<lang>` and never required (empty = the page shows the default language). Read-only fields show every language the same way. An editable `EntityList` reads stored rows and shows one column per language (the field, then `descriptionI18n.<lang>` cells); Save merges the edited languages into the stored map. A read-only list (`editable={false}`) shows one column in the current language. The child-rows grid edits the default language only.
- Writes: send `descriptionI18n` with the other fields (validated per language like the field, never required). The default language is never stored in the map.
- Column not migrated yet (Supabase): the read gets Postgres 42703, the adapter leaves that `_i18n` column out for the table, retries, and warns once. The page serves the default language, no error. Other missing columns still throw. Firestore: a document without the map is valid. GraphQL adapter: not covered (selects every schema field).
- Not translated: `useCrud().get/query` (stored rows), server sort/where (default language only), slugs.

---

**Define entity -> register provider -> register functions -> drop components. Entity is the SSOT - everything flows from it.**
