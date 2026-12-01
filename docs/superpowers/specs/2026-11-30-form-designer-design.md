# Form designer (first delivery)

Approved by the owner on 2026-11-30. It builds on Document Types (`client_doc_type`, PR #78/#79).

## Intent

Each client's admin designs the form of each of the client's document types, without a developer. Later, people fill in those
forms to describe documents, and the values are mapped to RiC. This delivery covers only **designing and publishing** the form.

## Goals

- A form designer page per document type: tabs, a canvas of fields, a collapsible field panel on the right to drag fields from, and a
  settings panel for the selected field.
- 19 field types, each with common settings and its own settings (below).
- **Draft + Publish.** The designer edits a draft that autosaves. Publish freezes it as a numbered version that never changes again.
- Storage ready for conditions ("show this tab or field when…") without building them.

## Non-goals (later deliveries)

- Conditions in the designer (second delivery). The JSON already has a place for them, see "Definition".
- Filling in forms, documents with values, file uploads (the files would go to `attachments/<client folder>/<document folder>/<field key>/<file>`,
  outside `originals/`, so Tika never processes them).
- RiC fields and mapping, user pickers, links to other documents, country.
- Phones and narrow screens: the designer is a desktop page.

## Anti-goals

- A half-designed form reaching the people who fill in documents (hence Draft + Publish).
- Changing a published version, or rewriting values already filled in (history matters; nothing is deleted).

## Constraints

- Only an active `admin` of an active client, and only for the types of that client: the same rule as Document Types
  (`UsersRepository.adminClientOf`). Anyone else gets 403. A type of another client, or an archived one, gets 404.
- The backend identity has no DELETE right. The draft is overwritten with UPDATE, and published versions are only inserted.
- The backend is the authority: it validates the whole definition on every save and on publish (zod). The frontend checks the same
  rules to show the problems on each field. These are two copies of the same rules, kept in step by tests on both sides, since FE and
  BE share no code package.
- Angular: standalone components, signals, lazy route, Material, and **CDK drag-and-drop** (already installed, no new library), i18n for every text, WCAG AA.

## Approaches (picked: 3)

1. Draft as one JSON, published versions written as rows in field tables (`form_field`, `form_field_config`, options).
2. Everything in tables, the draft included. This needs DELETE or leaves "removed" rows behind, and each drag means several writes.
3. **Picked by the owner: everything as JSON, one row per version, no field tables.** It is the simplest. The cost is that
   searching "all documents with field X" or mapping to RiC later works through `jsonb` queries.

Layout picked from mockups: **A**. The settings panel opens between the canvas and the field panel, so the field panel stays visible
while a field is edited.

## Data

```sql
client_doc_type_form (
  id uuid PK DEFAULT gen_random_uuid(),
  client_doc_type_id uuid NOT NULL REFERENCES client_doc_type(id),
  version int,                       -- NULL while it is the draft; 1, 2, 3… once published
  status text NOT NULL CHECK (status IN ('draft', 'published')),
  definition jsonb NOT NULL,
  created_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now(),
  published_by uuid REFERENCES users(id), published_at timestamptz,
  CHECK ((status = 'draft') = (version IS NULL))
)
UNIQUE (client_doc_type_id) WHERE status = 'draft'          -- at most one draft per type
UNIQUE (client_doc_type_id, version) WHERE version IS NOT NULL
GRANT SELECT, INSERT, UPDATE
```

- **Publish**, in one statement or transaction: set `status = 'published'`, `version = max(version) + 1` for the type, and `published_by`/`published_at`.
  The draft row _becomes_ the version.
- **Next edit after a publish:** a new draft row is inserted as a copy of the latest published definition.
- **Opening the designer:** use the draft if there is one, else the latest published version (a draft is created on the first change),
  else an empty form with one tab "General".
- A type that has no published version cannot be used for documents yet. Nothing uses that until the filling delivery.

## Definition (the JSON)

```jsonc
{
  "schemaVersion": 1,
  "tabs": [
    {
      "id": "t_k3j9",
      "label": "General",
      "fields": [
        {
          "id": "f_a81c",
          "key": "invoice_number",
          "type": "text",
          "label": "Invoice number",
          "helpText": "As printed on the invoice",
          "required": true,
          "default": null,
          "applyToCreated": false, // only meaningful for fields added since the last publish
          "settings": { "minLength": 1, "maxLength": 30 },
        },
      ],
    },
  ],
  "conditions": [], // second delivery; always [] now
}
```

- `id`s are random and stable, used by the UI and by future conditions. `key` is the value's name in a document's data.
- `key`: made from the label when the field is created (lowercase ASCII, `_`, accents removed, a numeric suffix when it is taken).
  It is shown read-only, is unique in the whole form (across tabs), and never changes once it has been published. Renaming the label does not change it.
- Order is the array order (tabs, then fields within a tab).
- Limits: up to 20 tabs, 200 fields, 200 options per field, labels up to 255 characters, help text up to 1000.

### Field types and settings

Common to all (except Heading): `label` (required), `key`, `helpText` (optional, shown on hover over an ⓘ icon when filling in),
`required`, `default` (must pass the field's own rules), `applyToCreated`.

| `type`                      | `settings`                                                                                     | Value / default shape                             |
| --------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `boolean` (Yes/No switch)   | —                                                                                              | `true`/`false`                                    |
| `integer`                   | `min?`, `max?`                                                                                 | whole number                                      |
| `decimal`                   | `min?`, `max?`, `decimals` (0–6, default 2)                                                    | number                                            |
| `money`                     | `currency` (ISO 4217, required, fixed per field), `min?`, `max?`                               | number, 2 decimals                                |
| `text`                      | `minLength?`, `maxLength?` (≤ 1000, default 255)                                               | string                                            |
| `textarea`                  | `minLength?`, `maxLength?` (≤ 10000)                                                           | string                                            |
| `email`, `url`, `phone`     | — (format built in)                                                                            | string                                            |
| `date`                      | `min?`, `max?` (ISO dates)                                                                     | `YYYY-MM-DD`                                      |
| `time`                      | `min?`, `max?`                                                                                 | `HH:mm`                                           |
| `datetime`                  | `min?`, `max?`                                                                                 | ISO date-time                                     |
| `daterange`                 | `min?`, `max?`                                                                                 | `{ "from", "to" }`, from ≤ to                     |
| `select`, `radio`           | `options` (≥ 1)                                                                                | one option `value`                                |
| `multiselect`, `checkboxes` | `options` (≥ 1), `minSelected?`, `maxSelected?`                                                | list of option `value`s                           |
| `file`                      | `accept` (list of kinds: pdf, image, word, excel, any), `maxSizeMb` (1–100), `maxFiles` (1–20) | — (no default)                                    |
| `heading`                   | `text` (≤ 255)                                                                                 | holds no value: no key, required, default or help |

`options`: `{ value, label }`. `value` is made from the label like a key, unique within the field, and never changes once published.
The rules confirmed by the owner on 2026-11-30 apply to later versions (a new option does not reach older documents; a new required
field is only enforced on create or edit; a type change keeps the key). The designer warns when a published field changes type.

**Problems that block Publish (and are marked on the field):** an empty label, a duplicate option value or label, a select-like field
with no options, min > max, a default that breaks the field's rules, a `money` field with no currency, a tab with no label, a form
with no fields (headings do not count).

## API (`/document-types/:id/form`, JWT, admin of the type's client)

- `GET` → `{ draft: Form | null, published: Form | null, usedKeys: string[] }`, where `published` is the latest version.
  `Form = { id, version, status, definition, updatedAt, updatedByName, publishedAt, publishedByName }`.
- `PUT /draft` with `{ definition, baseUpdatedAt }` creates or overwrites the draft. The definition is validated on structure (400 with the field
  paths if wrong) but may have publish problems, because a draft can be incomplete. Returns the draft. 409 when `baseUpdatedAt` is stale or a published key/value changed.
- `POST /publish` → 409 with the list of problems when the draft is not publishable, 404 when there is no draft, else the new version.
- `GET /versions` → the published versions, newest first (version, publishedAt, publishedByName). The UI does not need it yet,
  but it is cheap and useful for checking.

## Frontend

- Document Types table: a new **Design form** icon button per row (aria-label "Design form for <name>") → `/document-types/:id/form`,
  lazy, with the same guard as the list.
- **Top bar:** type name, status ("Draft · last published v2", "Published v3", "No version published yet"), the autosave state
  ("Saving…", "Saved", "Could not save. Retrying"), **Preview** (toggle), **Publish**.
- **Canvas:** tabs above (click to switch, "+ Tab", rename and delete from a tab menu, drag to reorder). Fields are cards with the label,
  a `*` when required, and the type. They are dragged to reorder, and dropping a field on another tab's title moves it there. An empty tab shows "Drop a field here".
- **Field panel (right, collapsible »):** the 19 types grouped as Choices, Numbers, Text, Dates, Other. Dragging one onto the canvas adds it
  where it is dropped and selects it. Each entry can also be **clicked to add it at the end of the current tab**: the keyboard path,
  because drag-and-drop alone is not accessible.
- **Settings panel (between canvas and field panel, shown when a field is selected):** label, key (read-only), help text, required,
  default, the type's settings, option list editor (add, rename, reorder, remove), "Apply to created records" (only for fields added since the
  last publish), **Remove field** (asks for confirmation).
- **Autosave:** about 800 ms after the last change, `PUT /draft`. One request at a time; a change during a save queues one more save.
  The page warns before leaving with unsaved changes.
- **Preview:** read-only rendering of the draft as someone filling it in would see it (tabs, inputs disabled, ⓘ help). It is not saved.
- **Publish:** disabled while there are problems (each problem is listed and marked on its field). It asks for confirmation, then
  shows "Published as vN".
- State: one signal store for the page (definition, selection, save state). Components stay small: page, top bar, canvas, field card,
  field panel, settings panel (one small settings component per family of types), preview.

## Decided after the builder check

1. **Two admins, or two browser tabs, on the same draft.** `PUT /draft` carries `baseUpdatedAt`: the `updatedAt` of the draft it
   edits, or of the published version it starts from when there is no draft. A mismatch answers **409 "changed by someone else"**,
   and the page shows "This form was changed elsewhere. Reload" instead of retrying. So a stale page can never overwrite a newer
   draft, or bring back a draft over a newer publish.
2. **Keys and option values never change once published, and are never reused.** On every save and on publish, the backend compares
   the draft with **all** published versions of the type. A field `id` that was published keeps its `key`, and a published option keeps
   its `value`. A new field cannot take a key that any published version used for another field (old documents hold values under it),
   and a new option cannot take an old option's value within the same field. Key generation in the frontend avoids such keys too: `GET`
   returns `usedKeys`, the keys of every published version.
3. **Removing a published field or option is allowed** (decided in November: older documents keep it and their values; new ones do not
   have it). The designer warns in the settings panel ("Documents filled in before keep this field") and in the Publish confirmation,
   which lists what was removed and which types changed.
4. **Formats.**
   - `datetime` is stored in UTC as ISO with `Z`, and shown in the user's local time.
   - `phone` is loose: digits, spaces, `+ - ( ) .`, 6 to 20 characters, and at least 6 digits.
   - `email`: one `@` and a dot in the domain, as the existing forms check it.
   - `url`: `http` or `https` only.
5. **Disabled types can be designed.** `enabled` will decide later whether people can _fill in_ a type. Only archived types (404) are blocked.

## Left to the builder

- Exact component split, naming, CSS, and how the frontend generates random ids.
- Whether the frontend copy of the rules lives in one file or per type, as long as the shared test cases are the same list.
- How `version = max + 1` is made safe against two publishes at once. The unique index is the guard, and a conflict should answer 409 "someone published first".

## Calls made in the conversation (owner may correct)

- Autosave, no Save button. Click-to-add as the keyboard path. A first tab "General" in an empty form.
- `applyToCreated` lives in the definition. It only matters for fields added since the last publish and is ignored otherwise.
- `money` stores 2 decimals. `text` defaults to a max of 255.
