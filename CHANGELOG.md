# @donotdev/crud

## 0.5.3

### Breaking Changes

- **Field `value` is `unknown` and `t` options are `Record<string, unknown>`, no longer `any`**, on the field display components, `DisplayFieldRenderer`, `DisplayFormatter`, `MapFieldComponent` and `AddressFieldComponent`. Nothing changes at runtime. Migration: a custom field type's formatter narrows its value.

### Patch Changes

- **Phone field:** the country list holds each country once, named in the app's language and sorted by that name.

- **Map field:** the JSON text follows a record loaded or a form reset (it kept the text of the first render and could write it back), and a map with a `target` key is stored as it is. `MapFieldComponent`'s `onChange` receives the object only. Migration: none.

- **Dependent dropdown, combobox, radio and multiselect (`dependsOn`):** when the user changes the parent, a child value that is no longer offered is emptied (a multiselect keeps the others). Loading a record never empties a stored value; the combobox no longer puts the stored one back. Migration: none.

- **Reference fields** offer every record one read allows (1,000; past that they offered 10) and always show the stored one; reference labels in lists cover the same rows. Migration: none.

- **Currency field:** `1,000` and `1.000` are one thousand, not one. `1,50` and `1.50` are read as before. Migration: none.

- **Forms:** a radio group is named by its label; the duration field shows its slider for a loaded custom value; new rows of a field array start `false` for checkbox and switch sub-fields. Migration: none.

- **Badge and avatar inputs, image and avatar alt texts, text display labels** are translated (raw keys showed). Migration: none.

- **Rich text** lists and quotes indent from the reading side (right-to-left languages). Migration: none.

- **Cached lists sorted or filtered by a text range** are read again after a write when databases could order the two texts differently (capitals, accents, punctuation), instead of placing the row by guess. Migration: none.

- **`EntityWorkflow` (`@donotdev/ui`): each step has its own form.** The next step kept the values of the previous one and ignored its prefilled values; `step.fields` now limits what the step shows, as documented; a step its `validation` refuses, or a failed `onComplete`, shows its message instead of « Saved ». A completed `persist` workflow no longer saves its progress again. New `submitStep` in `useEntityWorkflow`: `goNext` that throws the reason. Migration: a step whose `fields` lists only some of its entity's fields now shows only those.

- **`TextFieldDisplay`, `LinkFieldDisplay`:** an email shows its address (it showed « [object Object] »), a stored week (`2025-W03`) no longer throws, and a `javascript:` URL is shown as text instead of a link. **Uploads:** « File upload failed » is in the user's language. Migration: none.

- **Server pages of `useCrudList` start again when the sort, the filters or the page size change.** The cursors of the previous order were kept, so a jump to another page could show the wrong rows; `useReport` had the same fault on a page size change. Migration: none.

- **`refresh` / `mutate` of a list reads it once**, no longer twice. Migration: none.

- **`FormLayout`:** two forms on one page no longer share the id of their title. **`formatValue`** no longer changes the options object it is given. Migration: none.

- **A long upload no longer ends in « Operation timed out ».** The 45 seconds count from the last progress, not from the start of the submit. Migration: none.

- **Uploads: the form's progress bar moves, cancel stops the upload, and a slow upload is not started twice.** The progress of a file did not reach its form (0 then 100%). An upload is tried again after 30 s without progress, no longer 30 s after its start, and the stalled one is cancelled first. `useFileUpload`'s `uploadFn` gets a third argument, `signal`: pass it to `uploadFile` / `uploadImage`. Supabase reports no progress and cannot cancel a transfer that has started: there, 30 s still count from the start. Migration: none.

- **File, document and image fields share one dropzone and one upload list.** A refused file says why in the user's language (type, size or number of files; the English text named the wrong limit for images). An image is removed and opened from the keyboard, with a name for screen readers. Migration: none.

- **The link of a single `file` / `document` value is sanitized**, as the links of a list already were: a `javascript:` URL no longer reaches the page. An unnamed file reads « File » in the user's language, and sizes read the same everywhere (KB, MB). Migration: none.

- **Number and amount fields show what is typed until the field is left.** With the `currency` or `mileage` mask the text was reformatted at each key (« 12 » became « 1.002 »); in Spanish, Polish and Portuguese a decimal comma was dropped (« 12,5 » read 125); a pasted « 1,234.56 » was read 1.23 by the currency field. Migration: none.

- **`geopoint` field:** a negative coordinate can be typed. **`duration` field:** « Custom » keeps the current duration instead of jumping to 30 minutes. **`phone` field:** the country picked stays when another one has the same dial code (Canada went back to the United States). Migration: none.

- **`address` field with Google Maps:** no request to Google for the address already stored, or for the one just picked; an older answer never replaces a newer one; suggestions come back after a failed request. Migration: none.

- **`textarea` field:** `autoResize` works in forms. **`richtext` field:** a plain text area shows while the editor loads and when Tiptap is absent (the field disappeared); an emptied editor stores `''`, not `<p></p>`, so `required` refuses it. Migration: none.

- **Texts of the phone, price, rating, geopoint and rich text fields are translated** (`crud:phone.*`, `price.options`, `rating.value`, `geopoint.*`, `richtext.placeholder`), and these fields follow the reading direction.

- **`EntityFilters`, number and year filters:** the inputs show what is typed as it is typed, and empty when their chip is removed; the last year can be typed once the first is set; a filter chosen while another is being typed is no longer lost. A `time` field filters between two times. Migration: none.

- **`matchesFilter` / `applyFilters`, date ranges:** the « to » day is included up to its end (a timestamp of that day was left out), and `month`, `week` and `time` fields match (they never did). Migration: none.

- **`addOptimistic` / `updateOptimistic` encrypt private fields and check access.** Fields listed in `security.piiFields` were sent and stored unencrypted by these two, and a direct adapter could write a collection with restricted fields through them. They now run the same steps as `add` / `update`. Rows already written this way stay unencrypted until written again. Migration: none.

- **`add` caches private fields readable**, no longer their encrypted value.

- **Three writes or more to one row at once run one after the other, in call order.** From the third on, a write could run together with the one before it. Migration: none.

- **A refused write leaves the cache as it is.** The row as it was before the write was put back, over a newer value received meanwhile. Migration: none.

- **A draft is no longer refused in the browser for a unique key with `skipForDrafts`**, as the server already did. Migration: none.

- **Crop and rotation in the image editor are applied.** « Apply » closed the editor and the original was uploaded. The edited image now takes its place, rotation included, for images already uploaded too (downloaded first: the bucket must allow the site's origin), with the field's size limit and background. A failure is shown. Migration: none.

- **Dates and numbers of a list, and the order of filter options, use core's shared formatters.** Same text; a value that is not a date shows `-` in `DateFieldDisplay` and `TimestampFieldDisplay`, no longer « Invalid Date ». Migration: none.

## 0.5.2

### Minor Changes

- **`useCrudList` / `useCrudCardList` `asGuest`**: read the rows a signed-out visitor reads whatever the caller's role. The entity's visitor filter (hidden statuses, `access.readWhen`, time operands resolved when the list mounts) is added to the query, so an admin signed in on a public page sees what visitors see. Entity form only.

## 0.5.0

### Breaking Changes

- **Forms, child rows and filters take a `Caller`, not a role** (core audiences; SSOT `docs/architecture/CRUD_AND_ENTITIES.md` « Audiences »). `useEntityForm({ caller })`, `useChildRows(…, { caller })`, `<EntityFilters caller>` replace `viewerRole` (default: a guest); the form returns `form.caller`. `getFieldsForOperation(entity, { operation, caller, row? })`, `isFieldEditable(entity, field, caller, op, row?)`, `writableFields(entity, caller, op, row?)`: owner and tenant rules of `visibility` / `editable` read the row (the stored row on edit), fail closed without it. `ViewerRole` removed. New `callerMay(entity, op, caller, row?)`: whether the UI offers an entity operation (`access.<op>` audience; owner / tenant rules left to the server). All of it is UX only: the CRUD service and the database enforce every rule. Migration: `const caller = useCaller()` (`@donotdev/ui`) and pass `caller` where `viewerRole` was.

- **`vector` fields** are registered (no filter, no display) and never in a form (`getFieldsForOperation` leaves them out).

- **Lists count only where a total is shown**: server pages read with `count: true` (the pager's total); `'auto'` switches to server pages when the browser read has more rows (`hasMore`), no count asked (`outgrowsClientRead`).

- **`useFormDraftState` follows its live value.** FormStore holds only what the user changed; without a change the hook shows the `initial` of the current render (it copied the first one, so pages took snapshots and remounted to see new data). A saved value stays shown until the live one changes. The call is unchanged. `FormDraftSlot` is now `{ initial, parse }` and `form.draftState` `{ formKey }`.

### Minor Changes

- **A required field is demanded only from a caller who may write it, in the browser too** (CRUD rule 9, `writeSchemasFor` of `@donotdev/core`; decision `2026-12-15-owner-rows-required` D1; SSOT `docs/architecture/CRUD_AND_ENTITIES.md` « Write access »). Forms validate with their signed-in caller (`useEntityForm`'s resolver, on the current values on create and the stored row on edit; child-row grids, `childEditsErrors`): an admin is still asked for an admin-only required field, a user is not. The client CRUD service (`add` / `set` / `update`, optimistic writes, `bulk`) validates for the caller its adapter's session gives (new `writeCallerOf` / `writeSchemasOf` / `callerSchemasOf`, `CrudService.writeRules.ts`; new optional `ICrudAdapter.caller()` of `@donotdev/core`, UX only): on the direct Firestore adapter the signed-in caller (an admin omitting an admin-only required field is refused before sending); on adapters writing through a server (Supabase, Firebase functions, GraphQL, REST) the guest, demanding only the required fields every caller may write, while the server (verified caller) and the database decide the rest. A bulk reads its caller once for all its rows. It passes the same schema to the adapter. The hand-written Firestore rules still do not check required fields. A required locked field (`editable: false`, `technical`, `create-only` on edit) is demanded from nobody, admins included: admin forms no longer ask for a field they never show. Guidelines: `CRUD.md` rule 9 and « create »; the `GOTCHAS.md` entry on required fields a form does not render is gone. Not breaking for working apps: it only accepts writes refused before; a required field only some callers write is now refused by the server, not the browser, when missing.

- **`useReport` pages, as the CRUD lists**: `pagination` (`'auto'` default, as the lists: one counted read of up to `AUTO_CLIENT_LIMIT` rows, server pages beyond; `'client'`: the whole view, the previous behaviour; `'server'`), `page`, `pageSize` (default `DEFAULT_TABLE_PAGE_SIZE`), the same modes and code as `useCrudList` (`utils/cursorPages`: `AUTO_CLIENT_LIMIT`, `PaginationConfig`, `listRead`, `pageRead`, `pageOf`, now shared by `useBaseCrudList`); returns `total`, `effectiveMode`, `fetching`. Server pages need `queryOptions.orderBy` (a view's cursor is its first field): throws without it. Behaviour change: a caller reading every row of a view over 1000 rows now gets one page; pass `pagination: 'client'` for the whole view.

- **Fix: a server-paged list jumping ahead showed the wrong page** (`useCrudList` server mode, page 1 → 3 showed page 2's rows and kept wrong cursors): a jump read from the cursor starting the last page read, counted as the one after it. A page is now read after the furthest cursor known at or before it, cut from where that read starts, and one read per page shown (`utils/cursorPages`).

- **`CrudService.supportsContains()`**: whether the configured adapter runs the `contains` where operator (`ICrudAdapter.supportsContains`, `@donotdev/core` CHANGELOG); search UIs offer a server text search only when true. A cached query with `contains` keeps a written row by the same rule (`matchesWhere`: exact when the text holds the value as is or both are ASCII, else the query is read again).

- **Displaying values no longer ships the form editors or react-hook-form** (decision `2026-12-13-bundle-next-steps`, round 2). Every built-in edit component (the light ones too: text, number, select, checkbox, switch, radio, reference…) and every uncontrolled adapter is a lazy chunk (`preloadableLazy`, one table: `LAZY_FIELD_EDITORS`, each type with its reserved placeholder height, computed from the field's config where the editor's height depends on it). `registerBuiltinFieldTypes` registers them from the table and imports no editor; display formatters, filter metadata and the registry stay eager. `FormFieldRenderer` holds each field's slot in Suspense, uncontrolled mode and submit / reset included. Forms preload their editors at mount and the app's field types at idle: no flash, no shift. `registerFieldType` is unchanged.

- **Field editors load on demand, without shift** (owner 2026-12-13, decision `2026-12-13-bundle-next-steps` D4). `lazyFieldEditors.ts` holds, per field type, the lazy editor and the height `FormFieldRenderer` reserves while it loads (was one 2.5rem row for all: tall editors shifted the form). Editors load when a form mounts (`useEntityForm`: all its fields), when the browser is idle (the app entities' field types, from the build: `routes.fieldTypes`) and on pointer, focus or touch of EntityList's Add buttons. New exports `preloadFieldEditors`, `preloadFieldEditorsOnIntent`, `useIdleAppFieldEditors`. With `@donotdev/ui` reading crud by name, the editors, `@dnd-kit` and `react-easy-crop` leave every page's first load (about 120 KB raw on shopkb).

### Patch Changes

- `useEntityForm`'s `isDirty` is true only when a field differs from its stored value, the rule the draft already used. Displaying an empty nested field (a translation) no longer counts as an edit.
- **A field with a `filter.wildcard` left empty matches every option** (`matchesFilter`, `applyFilters`, `EntityFilters` counts), as a row holding the wildcard, and as the assistant's search already read it: an unfilled row disappeared under every choice. Fields without a `wildcard` are unchanged: an empty value matches no selection.

- **Fix: a form on a page whose first registry reader was list processing threw "has no registered component" on every built-in field** (the shop's company step: `tel`; unreleased regression). Root cause: the registry storage (`fieldTypeRegistry.store.ts`) got its built-in types through a callback another module wired, so a read before that module loaded found them missing. The storage module is gone: `fieldTypeRegistry.ts` owns the registry and registers the built-ins on its first read; every reader imports it (`fieldTypeRegistry.test.ts`). The split it replaced existed for an import cycle the lazy editors removed.

- **Entity files are stored by their entity and scope, not their row** (decision 2026-12-14 entity rules in database, A3): the upload fields (image, file, document) of an entity form upload to `<collection>/[<tenant>/][<owner>/][<storagePath>/]<file>` (`uploadFolder` of `@donotdev/core`: the tenant folder for a scoped entity, the row owner's id when owners write it: the form's value of the first owner field, else the caller), the path `upload_<bucket>` and the bucket policies check. Every segment is known before the insert: create forms upload like edit forms and rows keep their database-generated ids. `useEntityForm` registers its entity, extensions, values and caller under its `formId` (`FormStore.uploadTargets`); fields inside `<UploadProvider formId>` read them at upload time (new `useUploadFolder(name, storagePath)`), in `EntityFormRenderer` and custom forms alike: no app change. `fieldSpecific.storagePath` is a sub-folder after the scope folders. No tenant selected, or no owner id: the upload fails. Files of an unscoped entity at `<collection>/<file>` fit unchanged.

- `resolveExtensions` checks `extend` with core's `checkEntityExtensions` and leaves out the fields core's `isExtensionOwnedField` names (shared with the AI entity verbs' `extend`); `ResolvedExtension` extends core's `CheckedExtension`. Same rules and messages.

- `buildReferenceLabel` lives in `utils/referenceLabel` (public export unchanged): `useReferenceResolver` imported it from `ControlledReferenceField`, a form control, so every list with reference columns or filters shipped `react-hook-form` in its first load. A static-import test guards `useReferenceResolver` and `EntityFilters` against reaching `react-hook-form`.

## 0.2.0 – 0.4.2

Shipped across 0.2.0 to 0.4.2; not split by release at the time.

### Breaking Changes

- **A direct adapter refuses entities with read conditions or mirror fields**: `assertCanAccess` throws on an adapter that is neither `serverSideOnly` nor `dbLevelSecurity` (Firestore direct) when the entity registered for the collection declares `access.readWhen` or a `mirror` field (only row security enforces them; Firebase waits for generated rules, audit item S4).

- **`bulkAcross` removed** (owner decision 2026-11-28): there is no cross-collection write call any more, nor the adapter `atomicBulkAcross` capability (Firestore implementation removed), `BulkAcrossBatch` / `BulkAcrossOptions` / `BulkAcrossResult` / `PreparedAtomicBatch` / `AtomicBulkExecutionPlan`, `AtomicBulkError` and `BulkAcrossCycleError`. A record and its related records: write the record (`add` / `update`: the server assigns a new record's id), then each related collection with `bulk`, linked to the id the server returned. All-or-nothing writes belong in a database function.

- **The browser never decides a record id.** New rows (`useChildRows.add`, forms on create) have local ids, cache keys only; inserts are sent without `id`. `FormStore.mintedIds` / `mintId` / `releaseMintedIds` and `extensionMintKey` removed.

- **`form.pendingWrites()` → `await form.writePending({ recordId? })`**: writes the form's 1:1 extensions and its joined child rows (each with `bulk`) after the app wrote the record; throws the form's message (the count) when rows were refused. The submit fails when joined rows have edits and it was not called; the form's own extensions are in `onValid`'s values, so an app that writes them itself (one database function) need not call it. The default writer resolves `EntityFormWriteResult` (`{ id }`, the record's) instead of `BulkAcrossResult`. A create retried after its extension was refused updates the record the first try wrote.

- **`useChildRows(...).save()` saves row by row** and resolves `ChildRowsSaveResult` (`{ saved, refused, skipped }`): one `bulk` for the rows, then one per extension; rows with invalid cells are skipped (it no longer rejects); refused rows keep their edits and their cells are marked in `rows.errors` (`t(i18nKey)`, else `crud:form.saveFailed`, never the backend's raw text) while their value is the one sent; one message per save. A new row written whose extension was refused becomes a saved row with the extension values pending. Joined rows: `ChildRowsWriter.write(edits)` replaces `batches`; `writeChildEdits` / `settleChildEdits` replace `childEditsBatches` / `mergeBatches`.

- `MutationOptions.showErrorToast` (`bulk`): `false` drops the toast for refused rows (the caller reports them once).

### Minor Changes

- **A stale save is refused, never written** (owner decision 2026-12-04 K5, `docs/decisions/2026-12-04-crud-known-risks.html`): `useEntityForm` sends with the record update and each extension update the `updatedAt` of the stored row the form reflects now (after a F3b merge, the merged row's); `useChildRows` saves send each row's (and its extension rows') loaded version. A row the backend refuses with `code: 'conflict'` is reverted as any refused row, then `CrudService.bulk` refetches it wherever it is cached (new `refetchRows` in `CrudService.cache`: its document cache and the queries holding it, never the whole collection): the form merges the current values into its untouched fields, the user's edits stay dirty, and the save fails with `crud:form.conflict` ("This record was changed since you opened it. …"). Saved again, it carries the new version. Before: the second tab's whole form overwrote the first tab's save silently.

- **`useReport(view, { schema, queryOptions, enabled })`** (owner decision 2026-12-04 F4b, `docs/decisions/2026-12-04-crud-cache-ssot.html`): a database view read as a read-only report. It loads on every mount, reloads after every confirmed save while mounted (new `CrudStore.confirmedWrites` counter, bumped by `confirmOptimistic` / `confirmUpdate` / `confirmDelete`), is never cached across visits (`gcTime: 0`, own `['report', …]` key that CRUD cache patching never touches) and is never written. Returns `{ rows, loading, error, refresh }`. Tables stay records (cached, patched in place); views are reports. The read is a report read (`report: true` down to `adapter.query`, `QueryOperationOptions`): it selects exactly the schema's fields visible to the viewer's role (a view has no `id` / `status`: none is added), keeps the database's order unless `queryOptions.orderBy` is given, returns the rows as the view gives them (no `id`: key list items by a column of the view), and a cursor (`startAfter`) needs an `orderBy`. Supabase reads the view; adapters without views (Firestore, functions, demo, REST, GraphQL) read the collection as an ordinary query. New `CrudService.getReportQueryOptions(view, queryOptions, schema)` (`CrudReportQuery`, key `['report', …]`). Before: `useReport` read through the list path, so Supabase selected `id,status` and ordered by `id`, and every view without those columns failed with 42703.

- Report cache key includes the columns read (owner decision 2026-12-04 K3, `docs/decisions/2026-12-04-crud-known-risks.html`): new `reportQueryKey(view, queryOptions, schema)` = `['report', view, <the schema's field names, sorted, joined by ','>, JSON.stringify(queryOptions)]`, used by `useReport` and `CrudService.getReportQueryOptions` (`CrudReportQuery.queryKey` has 4 parts). Two reports of the same view and filters with different schemas are separate entries (before: they shared one entry, so one could show the other's columns). Built from field names, never the schema object, so a schema rebuilt per render keeps its key; `['report', view]` still prefixes every key of the view. A schema that is not an object schema throws.

- **`EntityFilters` `extraSorts`** (owner 2026-12-01, catalogue price sorts): the app's own sorts (`CrudExtraSort`: `{ field, direction, label }`, a field the entity does not have) join the sort select and the phone dropdown; `useCrudList` / `useCrudCardList` never send them to the database nor apply them (`isAppSort`, exported): the app orders its loaded list. Migration: none.

- **Read-only form labels use the locale's colon** (owner 2026-12-01, S29c). `DisplayFieldRenderer` ends its label with the new `crud:form.labelColon` (all 13 `crud_*` locales: "SIRET :" with a no-break space in French, a full-width colon in Chinese and Japanese) instead of a hardcoded ":".

- **Sort in the filters bar, on by default** (owner 2026-12-01, S19b): `EntityFilters` ends with a sort select (newest, name A–Z / Z–A, `entity.sortFields`); `hideSort` opts out. With `collapseOnPhone`, phones get a "Sort" dropdown beside the "Filters" button. An entity's own `defaultSort` (not one of the standard sorts) is labelled "Recommended" (`crud:filters.sort.recommended`), never "<field> (ascending)". One default for the select and the lists: `entity.defaultSort`, else `createdAt` newest first, sent as the query `orderBy` by `useCrudList` / `useCrudCardList` from the first render; `barSort: false` (or `clientSort: null`) keeps a list's own order. New exports: `useCrudSort`, `getDefaultSort`, `DEFAULT_CRUD_SORT`, `getSortOptions`, `CrudSortChoice`. Labels `crud:filters.sort.*` in every language.

- **App database errors on refused cells** (owner decision D9, 2026-12-01): a row the database refused with an app rule (`BulkFailure.reason`) shows `t('<errorsNamespace>:<code>')` on its cells (`useChildRows`) and in the form's message for a refused extension (`useEntityForm`) when the app sets `appConfig.crud.errorsNamespace` and has the key; else `crud:form.saveFailed` as before. Never the raw text.

- `EntityFilters`: chips use `crud:filters.chip` ("{{label}}: {{value}}", French "{{label}} : {{value}}"); was a hard-coded ": " in every language. `collapseOnPhone` (inline, default `false`): below 768px the fields fold into one "Filters" button (active count badge) opening them in a Sheet; CSS-driven, no hydration swap. **@donotdev/auth:** password strength / requirements captions localise their colon (`auth:labelColon`); `EmailSignUpFlow` `accountTitle` (optional title of the account step).

- `MutationOptions.showErrorToast: false` also applies to `add`: no error toast and no log (the failure is thrown with its code and the backend's message in `details.originalMessage`; the caller logs it once). For background writes the visitor never asked for (the chatbot's turn saves).

- **Refused cells on every instance**: the cells a joined list's write refused are kept in FormStore (`childRefused`), so every `useChildRows` on the same rows (the table, a page's own) marks them; before, only the instance that registered the writer did.

- **Rows of rows**: a child list of a row of a joined list (`useChildRows(componentEntity, { field: 'offerId', value: offerRow.id })`) joins the same form, also for a row added in this Save; the Save writes each list after its parent, linked to the server ids of the rows just inserted (`FormStore.childLists`, draft extra `@nestedChildRows`).

- **Child rows on a create form**: `useChildRows` / `EntityList` with `parent.value: null` join the create form open on the parent collection (`NEW_RECORD_ID`); its Save writes the record, then the rows linked to the server's id (`ChildRowsWriter.write(edits, parentId)`). Before: "create the draft first".

- **`extend.where`**: the extension row of a record that has several (`where: { isDefault: true }`): read with that equality filter (any adapter), inserted with those values, never shown nor written by the viewer.

- `EntityList` (ui) `deletable?: boolean` (default `true`, `EntityListProps`, owner decision 2026-11-25 F7): `deletable={false}` keeps in-place editing and row selection (bulk edit) and removes the selection bar's Delete, standalone and joined to a parent form alike. For records a list must never delete (shopkb `/routines`: the database refuses deletes, routines are archived from their editor; every delete there failed). Web only: the Expo `EntityList` throws when given, as for `extraColumns` / `actions` / `extend`.

- `EntityList` (ui): `date`, `datetime-local` and `timestamp` fields are edited in their cells (owner decision 2026-11-25 C1): `cellEditFor` maps `date` to the DataTable `date` editor and `datetime-local` / `timestamp` to `datetime`, both with the app's time zone (`getAppTimeZone()`). On `/campagnes` (shopkb) the start, end and delivery dates become editable in the list. Read-only fields (generated, computed, `editable: false`, create-only, role-denied, technical) stay read-only. `cellEditFor(entity, name, viewerRole, referenceData, t, language)` takes the UI language (6th argument).

- Price VAT basis follows the field (owner decision 2026-11-25 V2): a price field declares VAT-inclusive prices with `options.fieldSpecific.vatIncluded: true`; `false` or absent = no VAT claim. The column title adds "VAT incl." (`crud:price.columnTitle`) only for a VAT-inclusive field (`fieldColumnTitle`; was every price column); a value's VAT note (detail view, text form) follows the value's own `vatIncluded`, else the field's (`priceVatIncluded`, `fieldVatIncluded`, new in `@donotdev/core`; was `true` by default, legacy bare numbers included); the form's VAT toggle starts at the field's declaration (`PriceFieldComponent` `defaultVatIncluded`, was checked).

- Option lists sort in the UI language (owner decision 2026-11-25 I3): `EntityFilters` options (declared and data values) and `cellEditFor` reference options use `localeCompare(b, language, { sensitivity: 'base' })`, like the menu (`useNavigationItems`): "Écran" sorts the French way on French pages, the same on the server and the client.

- `EntityList` (ui), admin layout (decisions 2026-11-25 P4-P6, P9, P14b): one `<Section>` with an admin header — the count wording as the title, a plain heading (`titleVariant="heading"`, start-aligned): `crud:list.count`, "64 products" (the query total in server mode); 0 rows "0 products" (an empty collection says `crud:list.empty`, "No products yet", once, in the empty row), loading `crud:messages.loading`, a failed read `crud:errors.fetchFailed`; no separate plural title, so a page that already titles itself ("Products") never shows the name twice; `crud:list.count` in ja / ko / zh now carries the entity name (`{{names}} {{count}}件`); the Add button (primary) at the end — replacing the centred uppercase "BROWSE PRODUCT - FILTERS" / "FOUND 64 OCCURRENCES" Section titles. One toolbar row: search · **Filters** button (badge = active filters, opens `EntityFilters` in a narrow side sheet, one column (`cols={1}`), scrolled by the sheet body; was a collapsible section above the results) … Export · Refresh (labelled) · app `actions`. Checked rows (bulk edit, Delete selected, clear) and unsaved edits ("N unsaved changes · Discard · Save", save failures) show in the DataTable bottom `ActionBar`: nothing is inserted above the table any more. Joined to a parent form: the pending count + Discard sit in the toolbar row (a bottom bar would cover the form's own Save). Empty states: an empty collection shows `crud:list.empty` ("No products yet") + Add; no row for the search / filters shows `crud:list.noResultsFor` ("No results for “x”") or `crud:filters.noResults`, + Clear (search and filters). Columns are sized by field type: image 56px, boolean 72, date 112, timestamp 180 (fits "Nov 19, 2026, 11:46 AM"), select / radio 120, reference 180, rating 104 (5 small stars; they were squeezed to 6px in a 50px column); numbers end-aligned with tabular digits; textarea / richtext on 2 lines; the first `text` field is the row name (min 240px, flexible, pinned at the inline start); price titles carry "VAT incl." (`fieldColumnTitle`). Under 640px rows stack (CSS) and, when the entity declares `listCardFields`, only those fields and the name are shown there (`hideOnPhone`). Editable cells read as text until focused (DataTable). No prop change; `editable` default unchanged.

- `EntityFilters`: text and address fields filter with a "contains" text input (debounced 250ms, `crud:filter.contains` placeholder; was a dropdown of the values in the data); the rating filter has the same visible floating label as the others (was `aria-label` only); every filter takes one grid cell (ranges, dates and years no longer span two columns: no holes); "Clear all filters" is a small link-style button after the active-filter chips, shown only with active filters (was a full-width Clear button). The "any" option of text filters is gone.

- `useCrudPageSize`: default page size `DEFAULT_TABLE_PAGE_SIZE` (25, was 12), the DataTable / Pagination constant of `@donotdev/components` (was a copy).

- Display formatters (`formatValue`): list cells (`compact`) show a price's effective amount only, a discount as a small "-15%" badge (was bold green text with "VAT incl." on up to 4 lines; the VAT note moves to the column title, `fieldColumnTitle` in `@donotdev/core`); the detail view shows the struck-through former price, the amount and its VAT note. Booleans: a check icon in list cells (nothing visible for false, "No" for screen readers), translated Yes / No elsewhere. `select` values with a colour (option `variant`, else built-in statuses) render as a `Badge`; other values stay text. Money in the UI language with standard decimals.

- `image` display accepts the documented `Picture` shape `{ fullUrl, thumbUrl }` (showed "—"): a 40 px thumbnail (`ResponsiveImg`) in list cells, the full image pair on the detail view, a neutral 40 px tile (`ImagePlaceholder`) for an empty image in list cells; `images` uses the same thumbnail and tile. `ImageFieldDisplay` shows "—" for an empty value (was "-").

- `ReferenceFieldComponent`: placeholder `crud:reference.placeholder` ("Select {{label}}"), now present in the crud locales (the raw key "reference.placeholder" showed), and empty text `crud:messages.noResults` (the key Combobox and MultiDropdown fields use); the hard-coded English fallbacks are removed.

- `DateFieldComponent`, `DateFilter`: the date pickers take the UI language and their labels (calendar button, load error) from the component locale `@donotdev/ui` provides (`dndev:datePicker.*`); the fields no longer pass `locale` / `calendarErrorLabel` / `openCalendarLabel` (one source). `NumberFieldComponent` / `CurrencyFieldComponent` format in the i18n `language` (set during the server render and hydration pass); they fell back to `navigator.language` (a different text on the server and the client: hydration mismatch).

- `EntityFilters`: one pending timer per typed filter ("contains" text and range min / max share it): "Clear all filters" cancels them all and resets the range drafts and slider positions, a range field's clear cancels its own (a min typed less than 250 ms before Clear all set its filter again after the clear; the range inputs kept showing the cleared values).

- `CrudCard` footer: formatted values that are elements (status badge, check icon, discounted price) render between separators (a string join printed "[object Object]").

- `useEntityForm` (so `EntityFormRenderer`) validates `onTouched` by default (was `onBlur`; the option's JSDoc said `onSubmit`): a field's first error shows when the user leaves it, then the field re-validates on every change, so the fix clears the error while typing. With `onBlur` a corrected field stayed red until it was left again. "Reward early, punish late" (Smashing Magazine, inline validation; NN/g error guidelines; React Hook Form `mode`). `mode` stays overridable. The invalid submit still focuses the first invalid control in DOM order and scrolls it into view (`shouldFocusError: false` stays: the form's own focus skips hidden / disabled controls and reaches composite fields, React Hook Form's follows registration order and needs a focusable ref).

- `cacheStored(collection, row)` on a row no cache of the collection knows is an insert: the document cache is set, the row is appended to every cached list and `total` is bumped, as `add` does. It did nothing for unknown rows (a row from an RPC that created it never showed up). A row already cached (document cache non-null, or in a cached list) is replaced as before.

- `useCrudDoc(entity, id)`: one document, reactive to the shared cache. Every edit, delete (optimistic or confirmed) or subscription write re-renders it. `EntityDisplayRenderer` (ui, expo) uses it: detail views no longer go stale after an edit.

- Removed `useCrud().data` (always `null` since 0.1.x). Read documents with `useCrudDoc` or `get()`.

- Filters: `select` / `radio` / `multiselect` / `reference` filters match exactly (was substring: `toner` matched `toner_pad`), any-of on arrays (OR within a field, AND across fields). `EntityFilters` offers them as multi-selects (state: arrays; a string state still matches). Reference fields (`filterType: 'reference'`, was `'text'`) filter by id with the referenced documents' labels. Option counts/availability are per array item; chips show option / reference labels.

- `field.filter.wildcard` (`FieldFilterConfig`, `@donotdev/core`): a stored value meaning "every option" (e.g. `skinTypes: ['all']`), never offered as a choice, matches any selection. `matchesFilter` takes the field's `filter` as 4th argument (`applyFilters` passes it).

- URL sync of filters: only entity-collection keys (custom `filterKey` states never touch the URL; `useCrudFilters` / `EntityFilters` `urlSync` opt in/out, store `setFilterUrlSync`); re-read on back/forward, navigations and mount (`syncFiltersFromUrl`); option fields as repeated params read back as arrays, values percent-encoded (commas safe); only the entity's own `f_*` params rewritten; router history state and hash kept; a pending write is dropped when the page changed.

- `EntityList` / `EntityCardList` (ui) pass the viewer's role to `EntityFilters`: admin-visibility fields were filtered as `guest`, so admin lists showed an empty filter panel.

### Patch Changes

- **URL-synced filters stay until the user clears them**: a URL without the entity's `f_*` params keeps the stored filter state (was: cleared it). A list reopened by a link, a form's leave (`successPath`), the breadcrumb or the navigation shows the filters the user left; a `?f_…` link still replaces them.

- **`useEntityForm`'s draft session lives in `FormStore`** (audit A014): each mounted form has an editor (`FormStoreState.editors`, keyed by the form's key): `follow` decides at each commit whether the form opens its draft key (reset, then its draft), merges a new stored row or does nothing, and guards the merge loop; the store schedules, flushes and drops the autosave (sign-out epoch), restores and checks drafts, keeps page-state slots and owns the submit lock and its flags (`lockSubmit`, `writeSubmit`, `submitSucceeded`, `unlockSubmit`, `cancelSubmit`). The hook keeps the React Hook Form wiring: 4 effects and 1 ref instead of 10 effects, 23 refs and 3 states. Same public API and behaviour, with these edge cases now following the one rule: while `loading` the form is closed (its pending autosave written) and opens again when loaded; `resetForm` no longer pauses the autosave; leaving a record for another writes the left record's pending edits with its own base row (was the new record's, a false conflict at restore); a submit ended after `cancel()` no longer releases the lock of the submit started since.

- **A 1:1 extension that mirrors its link field no longer throws on edit** (`extend`, `useChildRows`, `useEntityForm`): the extension is validated without its link field, and a mirror of that field (`mirror: { of: <link> }`, e.g. an offer's `productStatus` of `productId`) then named a field the entity no longer had (`mirror.of names … not a reference field`), so the first edit crashed the page. The mirrors of the link field are dropped with it (nobody writes a mirror).

- `update` passes the row the service holds (cache, else read) to the adapter (`CrudOperationOptions.stored`): the client write check counts only the values that differ and checks the owner fields the row carries, so a form saving a locked field unchanged is no longer refused before sending while the database and the CRUD functions accept it (review 2026-12-07 M2).

- Uploads go to the field's bucket: `options.fieldSpecific.bucket` is passed with each public upload (and with the cleanup of a failed image upload), so the entity names the bucket that `dn generate sql` writes the storage rules of. `processImage` takes its defaults from `IMAGE_PROCESSING_DEFAULTS`, the file and document fields their size limits from `UPLOAD_MAX_SIZE_DEFAULTS` (`@donotdev/core`; same values); `acceptTokens` is re-exported from `@donotdev/core`.

- Guide (`guidelines/CRUD.md`): ownership of update / delete below admin, `editable` enforcement, and the migration section « Migrating to enforced write access (@donotdev/core 0.3.16) » (what changes, the messages, the fixes).

- **Image uploads are real WebP on every browser** (owner 2026-12-07): `processImage` encodes with the WASM encoder `@jsquash/webp` (new dependency, `^1.5.0`, Apache-2.0) instead of `canvas.toBlob('image/webp')`, which on Safari silently returns PNG (WebKit bug 226950): those PNG bytes were stored as `_full.webp` / `_thumb.webp` with Content-Type image/webp (up to 4.3 MB, dropped by link-preview crawlers). Same resize, crop, background and quality (0-1, sent as 0-100); the output is checked for the `RIFF....WEBP` signature and throws otherwise. The encoder (about 350 KB of wasm) loads on the first upload only (dynamic import). Vite apps need `@donotdev/core` with `BUNDLING.wasmPackages` (dev optimizer exclude); Next.js needs nothing. Migration: none; photos already stored as PNG stay until re-uploaded.

- **Rich text renders as React elements, sanitized without jsdom** (owner decision 2026-12-07, `docs/decisions/2026-12-07-html-sanitizer.html`): the `richtext` display and `RichTextDisplay` render the stored HTML through `renderSafeHtml` from `@donotdev/components` (Tiptap tag allowlist, now `utils/renderRichText.ts`) instead of `dangerouslySetInnerHTML` + DOMPurify: same elements on the server and in the browser, and jsdom no longer ships in every server function (crud registers the rich-text display in every app). Also: images in rich text load lazily (`loading="lazy"`, `decoding="async"`), `data:` image sources are removed. Migration: none.

- **Rich text keeps table captions, column groups and footers** (review 2026-12-07 M11): the rich-text allowlist adds `caption`, `colgroup`, `col`, `tfoot`. Unwrapped, a caption's text or a footer's rows sat directly in the `table`; the browser parsed the server's HTML into another tree and hydration failed. With `@donotdev/components`' fix, rich text also keeps `tel:` links and `Https://` / `MAILTO:` links (schemes compared case-insensitively), and removes `object`, `applet`, `marquee`, `button`, `select` with their content. Migration: none.

- **Image uploads keep the photo's shape by default** (owner 2026-12-06, `docs/decisions/2026-12-06-image-gallery-portrait.html`): `options.fieldSpecific.image.aspectRatio` defaults to `'original'` (full and thumbnail fitted inside their boxes, never cropped). Before: every upload was center-cropped to 4:3, so a portrait photo lost its top and bottom before any display, and the image editor's free crop was squashed to 4:3. `aspectRatio: 4 / 3` keeps the old crop. Photos already stored are unchanged.

- **`bulk()` patches the cache in place again, no refetch after a confirmed save** (owner decision 2026-12-04 F1, `docs/decisions/2026-12-04-crud-cache-ssot.html`; regression since 2026-11-16). Each confirmed row goes into every cached query of its collection, mounted or not: lists and the 1:1 extension reads (`useExtensionRows`). An insert's temporary id becomes the server id, `total` +1; a delete leaves every query, `total` −1; an update replaces the row wherever it is cached. The cached row is the stored row when the backend returns it (`BulkResult.insertedRows` / `updatedRows`, Supabase; PII decrypted as a read), else the values written plus the server id (Firestore, functions, demo, inserts not read back). The caches are patched before the row's optimistic overlay is removed, so the old row never flashes. Refused rows are reverted without a refetch (they were never patched in); a refetch happens only when the outcome is unknown (thrown, timed out, malformed acknowledgement, late settlement, a failure while confirming). `useEntityForm` no longer refetches the joined rows' and extensions' collections after each save. Before: every save refetched every query of each collection written (6 list requests per product save in shopkb) and an unmounted query (the product page's default offer) reopened on the old value.

- `bulk()` passes the entity's read schema to the adapter (`adapter.bulk(collection, ops, undefined, { readSchema })`), as single-row writes do: Supabase reads the stored rows back with the requester's columns (`writeSelect`), not `*`, which a role with column-level grants cannot select.

- `updateListCaches` (single-row writes, `cacheStored` and `bulk()`) places a row only into the cached queries whose filter it matches, read from the query's key (`where`: every `CrudOperator`; `orderBy`: sorted position, else appended). An updated row leaves a query it no longer matches (`total` −1) and joins one it now matches (`total` +1). A page of a longer result (cursor, `hasMore`, full `limit`) is never refetched: a row joining it shows only when its sort position is among the loaded rows (a full page drops its last row to keep its size), a row joining or leaving from another page moves only `total`. A query it cannot patch exactly (nested field, `null` or mixed-type filter value, unknown key, a whole list whose sort values cannot be compared) is refetched alone. Before: an insert was appended to every list of the collection, whatever its filter (an offer of product A in the list of product B). New helpers: `utils/queryMembership.ts` (`matchesWhere`, `compareRows`, `sortedIndex`), `utils/patchQueryRows.ts`; extension cache key built by `extensionQueryKey` / `extensionWhere`.

- An update patch never creates a document cache on its own (`updateGetCache` UPDATE merges over a cached document only): a later read showed only the patched fields.

- **The edit form follows the stored row** (owner decision 2026-12-04 F3b): `useEntityForm` merges a new stored row of the same record (refetch, patched cache, a save's optimistic overlay applied or rolled back) with React Hook Form's `reset(values, { keepDirtyValues: true })`: untouched fields take the stored values, the user's edits stay (a restored draft is applied as dirty edits, so it survives; errors, touched fields and submit state are kept). Another record (new id without remount): full reset, then that record's draft loads (it did not when the new record was already cached). `formState.dirtyFields` is subscribed by the hook itself. `form.record` is the current stored row (was the restored draft's base row): the draft's base is kept only for the conflict check. Before: the form was reset only on a new id, so a reopened page kept showing the value it first rendered even after the cache held the saved one.

- `useEntityForm` stops a stored-row merge loop (owner decision 2026-12-04 K1, `docs/decisions/2026-12-04-crud-known-risks.html`): a caller computing a value during render in `defaultValues` (`new Date()`) handed a new stored row at every render, so each merge's re-render merged again without end (shopkb `ShipParcelDialog`, fixed in the app). Merges in back-to-back commits, each caused by the previous one's re-render, are counted; a commit with no new stored row resets the count (refetches and live updates never accumulate); at 50 (React's `NESTED_UPDATE_LIMIT`) the form throws an error naming the collection, the record id and the fields that change between the last two stored rows, with the fix: compute it once (`useState`) or keep it out of `defaultValues`.

- `useCrudDoc` (Vite noindex on a missing record): matches the URL as it is. Vite URLs carry no language prefix any more (one URL per page, core CHANGELOG).

- Guideline `CRUD.md` §5: rows per role and tier (`access.rowAudience`, since renamed `access.rowAuth`: a page-access rule per row, see `@donotdev/core` Breaking Changes), guest creates and the create rate limit (`rateLimit.create`, `rate-limit-exceeded`), Supabase-only (core, tooling, supabase changes).

- `AvatarFieldDisplay` / `ImageFieldDisplay` `size` sizes the avatar (owner decision 2026-11-27 T2, `docs/decisions/2026-11-27-accordion-a11y-perf-dead-classes.html`): `sm` / `md` 48px (`--touch-target`), `lg` 64px, as inline width / height. It mapped to `size-touch` and `h-16 w-16`, classes no CSS defines, so every size rendered the Avatar's 32px default. Avatars shown through these displays get bigger.

- `FormLabel` (ui) turns `--destructive` on a field in error: it sets `data-state="error"` (Label.css). It added Tailwind `text-destructive`, which no CSS defines: the label never changed colour.

- Dead Tailwind classes removed, no visual change (owner decision 2026-11-27 T3, `docs/decisions/2026-11-27-accordion-a11y-perf-dead-classes.html`): `TextFieldDisplay` (`truncate`; `truncate` / `maxLength` still cut the text), `RichTextDisplay` (`prose-sm max-w-none`; `prose` kept).

- URL-synced filters re-read the URL in a microtask after a history change, not inside it. The Navigation API fires `currententrychange` synchronously in `history.pushState`, which Next.js calls in a `useInsertionEffect`; the store update there made React log "useInsertionEffect must not schedule updates" on every client navigation once a filtered list had been opened.

- `CheckboxFieldDisplay` and `BadgeFieldDisplay` show the translated Yes / No (`crud:boolean.yes` / `no`, was the missing key `common.yes`) and the documented "—" for an empty value (was "-") (owner decisions 2026-11-25, `docs/decisions/2026-11-25-admin-ui-leftovers.html` O3).

- List thumbnail size in one place: `LIST_THUMBNAIL_SIZE` (40px, `components/DisplayThumbnail.tsx`), used by the image field's compact display and `ImagePlaceholder`. Undefined `--radius-sm` / `--radius-lg` (drawn square) replaced by the role token of what each element is: `--radius-surface` for the image display's thumbnails and full image, `ImagePlaceholder`, the file / document / image drop zones, the map field frame and the image viewer preview; `--radius-interactive` for the colour swatch (like ColorPicker swatches), the image field's drag handle and remove button, and inline `code` in `RichTextDisplay` / `TiptapEditor`; `--radius-full` for MultiInputText value chips (like `Tag`). These corners were square; they now follow the theme's roles. `DisplayThumbnail` (the card and detail image) uses `--radius-surface` too, as its placeholder and the ImageGallery thumbnails (was `--radius-md`, the same 12px under the default theme, but not the surface role a theme can change).

- `EntityList` (ui): a failed read shows an error state, not an empty table. The results title said `crud:errors.fetchFailed` (was `Found 0 occurrences`); it now shows no title, the box's own title says it once (as the detail view). The shared load-error state replaces the table (`CrudLoadError`, owner decision 2026-11-25 E1, `docs/decisions/2026-11-25-admin-ui-leftovers.html`): title `crud:errors.fetchFailed`, a translated reason from the error code (`dndev:messages.networkError` for `unavailable` / `deadline-exceeded` / `timeout`, `forbidden` for `permission-denied`, `unauthorized` for `unauthenticated`, `serverError` for `internal`, else `messages.error`) and a `dndev:routeError.tryAgain` retry (refetch). Never the error's own message ("Request failed." in English): the raw error goes to the console. Same for the list joined to a parent form (`useChildRows` `error`) and the detail view (`EntityDisplayRenderer`, which gains Retry: `useCrudDoc` `refresh`), and the card grid (`EntityCardList`: it showed the raw message under its own heading; Retry: `useCrudCardList` `refresh`). The reason mapping is `loadErrorReasonKey` (`@donotdev/core`), shared with `@donotdev/expo`. The list hook's `error` was ignored.

- `assertCanAccess` error message and JSDoc: the base fields `defineEntity` adds do not count at their default visibility (see `hasRestrictedVisibility`, `@donotdev/core`).

- `EntityList` (ui): a price column sorts on the price its cells show, the discount applied (`sortValue` from `effectivePrice`), also on extension columns. It sorted on the formatted text (EUR in fr-FR, VAT label, discount clue), which is no number on an English page: `12,5 €` before `12,19 €`. The price display (discounted price) uses `effectivePrice` instead of its own copy of the formula.

- `EntityList` (ui): list columns sort on the value they show (a reference on its label, a select on its translated option, a date chronologically), as the DataTable now sorts natively (`@donotdev/components`); `extraColumns` sort on their text too. The columns no longer set `sortable` (the default); a preview list still does not sort (`sortable={false}` on the table).

- Form field messages: every built-in field (text, textarea, password, number, currency, price, phone, duration, range, rating, switch, checkbox, GDPR consent, select, multiselect, combobox, radio, reference, year, address, date / time, timestamp, rich text, map, geopoint, multi-input, file / document / image (single and multi), avatar, badge) renders the shared `FieldMessage` (`@donotdev/components`) instead of its own `<p>` / `⚠` markup with inline styles: one slot under the control, the error in place of the helper text, icon + text, announced (polite live region mounted from the first render; was `role="alert"` inserted with the message), no blank line without a message. Each control gets `aria-invalid` + `aria-describedby` to the slot from `fieldMessageAria` (select, combobox, multiselect, reference, address and range had none; file / document / image dropzones, `role="button"`, are described only). Field components take `error?: string` (the message) and `helperText?: string`; the controlled fields pass `fieldState.error?.message` as `error` (they passed it as `helperText` with a boolean `error`). Checkbox, GDPR consent and multi-input showed no error at all (a required consent failed with only the toast): they show it now.

- `useEntityForm` edit mode (so `EntityFormRenderer`): the record is the form's initial values from the first render, as create's defaults already were (React Hook Form `defaultValues`). It reached the form only through a `reset` in an effect, which never runs on the server: the server HTML had every field empty (a switch unchecked), and fields inside Suspense boundaries hydrated after that effect with the record, a hydration mismatch (shop `/compte`, `shippingSameAsBilling` switch) and an empty-then-filled flash. A record that arrives later (`loading`, async edit) is still applied by the reset.

- Field errors are visible: every form field coloured its error text and invalid border with `--destructive-foreground` (the text colour on a destructive background: white on the page). They use `--destructive`, like the auth fields.

- Entity form errors are translated: an emptied required field shows `crud:text.required` (was valibot's `Invalid type: Expected string but received null`), an invalid phone `crud:text.phone` (was English `Invalid phone number`), lengths, email, URL and dates their `crud:` messages, and a `validation.schema` message is a key of the entity namespace (`crud:text.invalid` when it has no translation). New keys `crud:text.phone`, `crud:text.invalid` (13 locales).

- Phone field: the dial code is never stored twice (`+33612345678`, `+33 6 12 34 56 78`, `0033612345678` → `+33 612345678`, were `+33 +33612345678` / `+33 33612345678`); separators are stripped (`06.12.34.56.78` → `+33 612345678`); the dial code alone (`+33`) stores `null`.

- `useCrudDoc` on Vite: while the record the URL names is not found, the document head carries `<meta name="robots" content="noindex">` (removed when the record shows up or the component unmounts), so crawlers do not index a client-rendered not-found state served with HTTP 200. The record the URL names: the current route (`matchRoute` from `@donotdev/core`, the AutoMetaTags matcher) declares the entity in its PageMeta (`meta.entity` = the collection read) and its `:param` value is the `id` read; a secondary read on the page (a missing brand on a valid product page) never noindexes it. Next adds nothing (entity pages answer a missing record with a real 404).

- `DateFilter` loads its calendar on demand (`LazyCalendar`, preloaded when the browser is idle and on trigger pointer-enter / focus): `react-day-picker` no longer ships up front with every list that has a date filter.

- `useCrudList` / `useCrudCardList` pass `translate` through: `translate: false` is honored (it was ignored, rows were translated anyway).

- `useCrudFilters`: render no longer writes the store (a page loaded with `f_*` params updated other components during render: React "Cannot update a component while rendering"). The first client render reads the URL, the mount effect seeds the store; server render and hydration show no filters.

- `EntityFilters`: chip remove and combobox clear buttons are translated (`form.remove`, `filter.clear`; were English "Remove" / "Clear").

- `EntityFilters`: a multi-select with values shows them (one value's label, `filters.selected` for several; was the placeholder). `filters.selected_other` added (fr, es, it, pt).

- One read path per shape: `get()` / `getDocQueryOptions` and `query()` / `getListQueryOptions` now share the access check, PII decryption and the server-render request adapter. Lists read through `useCrudList` / `useCrudCardList` previously returned PII ciphertext and skipped the access check. Subscriptions decrypt PII before writing the cache.

- `assertCanAccess` checks the adapter that performs the read (request-scoped on the server).

- Delete: a displayed document shows not-found (cache entry set to `null`, stale); an undisplayed entry is dropped. Previously `removeQueries` left it on screen.

- Failed delete no longer duplicates the row in cached lists.

- `EntityDisplayRenderer`: a read failure renders inline without a toast (same as lists) and is retried once (`retry: 1`); renders nothing when CRUD is unavailable instead of "not found".

- expo `FormFieldRenderer` / `EntityFormRenderer`: removed the deprecated `errors` prop (fields read `fieldState`).

## 0.1.46

### Patch Changes

- Image fields: `options.fieldSpecific.image` configures upload processing (maxWidth/maxHeight, thumbWidth/thumbHeight, aspectRatio number | 'original', quality, thumbQuality, background incl. 'transparent'). Validated with valibot; invalid config throws. Omitted = previous defaults (1920x1440 + 300x225, 4:3, 0.85 / 0.65, white).
- `processImage`: `aspectRatio: 'original'` keeps the source ratio (no crop, thumbnail fits its box), `thumbQuality`, `background`. `ImageFieldComponent` gains a `processing` prop.

## 0.1.44

### Patch Changes

- 20f9a0e: Prevent blob: URLs from reaching the database through two paths: (1) final gate in handleSubmit rejects blob URLs regardless of upload state, (2) auto-save drafts strip blob URLs before persisting to localStorage.
- 064cfbb: Fix date field validation: show error messages (was silent), accept ISO date strings from DB (was rejecting valid dates with isoTimestamp)
- a4c57d7: bugfixes and performance upgrades
- Updated dependencies [98d641c]
- Updated dependencies [a4c57d7]
- Updated dependencies [2b8210a]
  - @donotdev/core@0.1.43
  - @donotdev/components@0.1.44
