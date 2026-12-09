# Custom lists ("Campos Personalizados")

Awaiting the owner's approval. It builds on Document Types (`client_doc_type`), the Form designer (`client_doc_type_form`) and
the predefined list fields (PR #83/#84).

## Intent

A client's admin needs lists that belong to their business (suppliers, partners, branches…) and wants to pick from them when a
document is filled in. Today a select keeps its options inside one field's definition, so nothing is shared. A **custom list** is
a named list of items that lives in its own tables, belongs to one client, and is referenced from any form of that client. Adding
or renaming an item reaches every form that uses the list.

## Goals

- New menu entry **Campos Personalizados** (English: _Custom fields_), a child of _Document Types_: list, create, edit and
  archive the client's lists, and manage each list's items.
- A list has a name; an item has a name and an optional code.
- New designer field type **Custom list**: the field settings choose which of the client's lists it uses.
- When a document is filled in, the field is a select of the list's active items; the value stored is the **item id**.
- Every list is visible only to its own client (and, in the designer, only to that client's admin).

## Non-goals (later)

- Items with their own fields (NIT, phone…): an item is a name and an optional code only.
- Several items per field (multiple selection), conditions, importing items from a file, sorting items by hand (alphabetical).
- A place that shows which forms use a list.

## Anti-goals

- A document that holds an item of another client's list, or an archived item chosen by someone filling in a form.
- A renamed item or list leaving old documents pointing at nothing: documents store ids, and items are archived, never deleted.

## Approaches

- **A. One field type "Custom list" with a `listId` setting (chosen by the owner).** One more entry in the existing type list;
  the form stores only the list id; items are loaded when a document is filled in.
- B. Each list appears as its own type in the field panel. Nicer to design with, but field types stop being fixed (backend schema
  and panel become dynamic); much larger, and A can do the same.
- C. Copy the items into a select's options. Simplest, but the list is not shared, which defeats its purpose.

## Design

### Data (in `backend/scripts/db-bootstrap.mjs`, like every table here)

- `client_custom_list`: `id uuid`, `client_id → clients`, `name`, `created_by/updated_by → users`, timestamps, `archived_at`,
  `archived_by`. Unique `(client_id, lower(name))` among non-archived rows.
- `client_custom_list_item`: `id uuid`, `list_id → client_custom_list`, `name`, `code` (nullable), `created_by/updated_by`,
  timestamps, `archived_at`, `archived_by`. Unique `(list_id, lower(name))` among non-archived rows; unique
  `(list_id, lower(code))` among non-archived rows that have a code.
- The backend identity gets `SELECT, INSERT, UPDATE` on both (no `DELETE`: archive only).

### Backend

- `custom-lists` feature folder (`custom-list.model.ts`, repository, service, controller, module), same layering as
  `document-types`. Every route resolves the caller's client with `adminClientOf` (active admin of an active client); any other
  caller gets 403. A list or item of another client is a 404.
- Routes: list/create/edit/archive lists; list/create/edit/archive items of a list. Names trimmed, 1–120 characters; code
  trimmed, at most 40, empty means none; duplicates answer 409 with the field name.
- Field type `list` in the form schema: `settings: { listId: uuid | null }`, `default: null` (no default). `valueIsValid`: a uuid
  string. A draft may have no list yet; **Publish** reports `no-list` (none chosen) and `list-unavailable` (the list is archived
  or not the client's). Because publishing already runs in the context of a client, `FormsService` checks the list belongs to it.
- Filling in: `GET /documents/new/:typeId` returns, for the `list` fields of the form, `lists: { [listId]: {id, name, code}[] }`
  with the **active** items. On create, each `list` value must be an active item of that field's list of the client, else `invalid`
  (same mechanism as the `user` field). Old documents keep their ids even when an item is later archived.

### Frontend

- Menu: _Custom fields_ link under _Document Types_, shown to whoever manages document types; lazy route
  `/document-types/custom-fields` with the same guard as `docTypesGuard`.
- Pages: the lists page (table: name, items count, actions; create/edit/archive) and a list page to manage its items
  (name, code, archive). Reuse the Document Types page structure and the shared `LoadState` model.
- Designer: type `list` in the field panel (group "Predefined lists", icon `list_alt`); its settings component shows a select of
  the client's lists; the preview shows the select disabled (as `user` does). No default value.
- Add-document page: passes `lists` to the form preview, which draws a `list` field like a `select` using the items
  (label = name, plus the code when there is one).
- i18n: English source plus Spanish strings.

## Constraints

- Follow CLAUDE.md: TDD, Conventional Commits, one commit per task, models in `<feature>.model.ts`, no `any`, no feature flag
  (the feature is finished within its ticket). No PR or merge until the owner asks.
- Schema changes are statements in `db-bootstrap.mjs` that can run twice; the owner runs `db:bootstrap` in sandbox.
- Blueprint: its sync is already broken (`app.routes.ts` transform); not part of this work.

## Calls made by the design (the owner can overrule)

- Items sorted alphabetically; no manual order.
- Only the client admin manages lists; editors only choose items.
- Archiving a list is allowed even when forms use it: those forms cannot be published again until the field points to another
  list, and documents already saved are unaffected.
- A list cannot be renamed to a name another active list of the client already has.
- No hard limit on items beyond what a select can handle; if a list reaches thousands of items the select needs search (later).

## Left to the builder

- Exact route paths and DTO shapes, component split, table columns' order, i18n ids, the migration statement order.
- Test layout (follow the existing `document-types` specs).
