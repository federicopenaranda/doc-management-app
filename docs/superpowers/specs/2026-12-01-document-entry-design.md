# Adding documents from a designed form

Approved by the owner on 2026-12-01. It builds on Document Types (`client_doc_type`) and the Form designer
(`client_doc_type_form`, PR #80/#81).

## Intent

Today a document only exists when someone uploads a file. The owner wants a document to be a **record described by its type's
form**, with the file optional: people fill in the form their admin designed, and may attach the "digital document" (the file),
which is still processed by Tika as today. A record without a file is valid. The values later feed RiC.

## Goals

- In the Document Types list, an **Add document** icon per type opens a page with the type's **latest published** form, ready to fill in.
- Saving writes one row in the existing `documents` table: the type, the form version, the values, and who created it.
- Every form gets a built-in optional field **"Digital document"** (one file, not designed in the designer). The file goes to
  `originals/…` and the worker processes it with Tika exactly as now.
- **Admins and editors** of an active client can add documents; viewers cannot.
- The Upload menu entry and the `/upload` page are removed.

## Non-goals (later)

- Editing or viewing the values of a saved document (the Documents list only lists them).
- `file` fields designed in the form (they need `attachments/…` storage). They show "Not available yet" and are never required
  when filling in.
- Conditions, RiC mapping, paging of the Documents list.

## Anti-goals

- A document saved with values that break its form's rules (the backend checks every value against the published version).
- A document tied to a form that can change: it points to a published version, which never changes.
- Losing history: nothing is deleted (the backend has no DELETE right).

## Approaches (picked: 1)

1. **Picked: the designer's Preview becomes the fill form.** `form-preview` already renders all 19 types, tabs and the help icon
   as disabled inputs. It gets a real form control per field and a `mode` (preview or fill), so Preview and Fill can never look
   different. The backend reuses `valueIsValid` from the designer to check each value.
2. A separate fill component: safer for the designer, but it copies most of the template and the two drift apart.
3. A JSON-schema form library (the `CLAUDE.md` rule): a new dependency, plus custom widgets for money, daterange, etc. No gain.

Decided with the owner: extend the existing `documents` table (not a new one), save the record first and upload the file after
it, no icon for disabled types, a greyed icon with "Publish the form first" for types with no published version, land on the
Documents list after saving, and the Documents list shows type, file name (or "No digital document"), created by and date, with
no extra title field.

## Data

`documents` changes (in `db:bootstrap`, idempotent `ALTER TABLE … IF NOT EXISTS`, run by the owner before merging):

```sql
ALTER TABLE documents
  ADD COLUMN client_doc_type_id uuid REFERENCES client_doc_type(id),       -- NULL only for files uploaded before this
  ADD COLUMN client_doc_type_form_id uuid REFERENCES client_doc_type_form(id), -- the published version it was filled with
  ADD COLUMN "values" jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN created_by uuid REFERENCES users(id),
  ADD COLUMN updated_by uuid REFERENCES users(id),
  ALTER COLUMN storage_path DROP NOT NULL,     -- NULL: no digital document
  ALTER COLUMN original_name DROP NOT NULL,
  ALTER COLUMN size_bytes DROP NOT NULL,       -- NULL while the file is on its way (set by the worker when it lands)
  ALTER COLUMN uploaded_by DROP NOT NULL,
  ADD COLUMN sha256 text;                      -- hex SHA-256 of the digital document; NULL without a file or for old rows
-- the unique index on storage_path stays (NULLs do not clash)
CREATE UNIQUE INDEX documents_client_sha256_key ON documents (client_id, sha256) WHERE sha256 IS NOT NULL;
```

### Duplicate files (owner, 2026-12-01)

The same file may not be stored twice for one client (other clients may hold it). SHA-256, not MD5: the browser has it built in
(Web Crypto, no new library) and it has no known collisions.

1. **Before saving**, the page computes the file's SHA-256 and sends it with `POST /documents`. If a document of the client already
   has that hash, the answer is **409** `{ code: 'duplicate-file', documentId, typeName, createdAt }` and nothing is saved or uploaded.
   The page shows "This file is already in <type> of <date>" with a link to the Documents list. The hash is stored with the record,
   so the unique index also stops two people saving the same file at once (the loser gets the same 409).
2. **The worker**, which already downloads the bytes for Tika, computes the real SHA-256 (`node:crypto`) and, when it differs from the
   stored one (a broken or lying browser), overwrites it and logs a warning. If the real hash clashes with another document of the
   client (unique violation), it logs an error and keeps the stored value: never a failure that makes Pub/Sub retry forever.
3. Old rows have no hash and are not checked.

- `values`: `{ "<field key>": value }`, one entry per field of the version that has a value; headings and `file` fields never appear.
  Value shapes are those of the form designer spec (`daterange` = `{from, to}`, lists for multi-choice, ISO dates…).
- Rows uploaded before this keep a NULL type and show "—" in the Type column.
- **Empty means missing** (one shared rule, same in `form-rules.ts` and the backend): `null`, `""` (after trimming) and `[]` are
  "no value". A missing value is not stored in `values`, and fails a required field. A `daterange` needs both `from` and `to`;
  only one of them is invalid ("complete the range"), not missing. A required `boolean` accepts both `true` and `false`
  (owner, 2026-12-01: "No" is an answer).

## Storage of the digital document

Today the document folder comes from a hash of the file name (`docFolder(clientFolder, fileName)`), because the file came first.
Now the record comes first, so the folder comes from the **document id**: `originals/<client folder>/<file name slug>-<first 8 of
the id>/<file name>`, and `processed/…/document.md` next to it as today (`processedKey`/`parseOriginal` keep working, the path
shape is the same). Two documents with the same file name no longer clash; the "already exists" rule only applies inside one
document, which holds one file.

Flow:

1. `POST /documents` saves the record (with `file: { name, contentType } | null`). When a file is announced, the backend sets
   `storage_path` and `original_name` (size stays NULL) and returns the signed PUT URL with the record, using the same signer,
   headers and 15-minute expiry as `/uploads/sign` today.
2. The browser PUTs the file to that URL, with a progress bar on the page.
3. The worker, when the file lands, **updates** the row with that `storage_path` (size, `uploaded_by` from the signed metadata,
   `updated_at`), then runs Tika as today. An object with no matching row is processed but not recorded (it can only come from
   an expired/abandoned flow, never from users now that `/upload` is gone).

If the PUT fails, the record stays with its file pending (size NULL). The page still goes to `/documents`, with the snackbar
"Document saved, but the file could not be uploaded" (never back to the form, so a second Save cannot create a duplicate record).
The Documents list shows "File not received" for it; retry is a later delivery.

## API

- `GET /documents/types` → the types the user may add documents to: enabled, not archived, of the user's client, each with
  `{ id, name, documentType, hasPublishedForm }`. Admin or editor only (403 otherwise).
  _Builder's choice: or extend `GET /document-types` to let editors read it; one rule must decide both._
- `GET /documents/new/:typeId` → `{ type, form }` with the latest published version (`id`, `version`, `definition`). 404 when the
  type is not the user's client's, archived or disabled, or has no published version.
- `POST /documents` with `{ typeId, formId, values, file: { name, contentType, sha256 } | null }` → 201 `{ id, upload: { url, headers } | null }`.
  - 409 "A newer version of this form was published, reload" when `formId` is not the latest published version.
  - 409 `duplicate-file` when the client already has a document with that `sha256` (see "Duplicate files").
  - 400 with `{ fieldKey, code }` per problem: an unknown key, a missing required field, a value that breaks its field's rules
    (`valueIsValid`), a value on a heading or `file` field. Required is checked for every required field of the version
    (the "Apply to created records" rule only matters for documents made with older versions, not for new ones).
  - File: the name is checked like today's uploads (length, characters); content type and size are free, as today.
- `GET /documents` (existing) adds `typeName`, `createdByName`, and returns `name: null` / `sizeBytes: null` when there is no
  file or it has not landed. `GET /documents/:id/view-url` returns 404 when there is no file yet.

**Who:** one rule in `UsersRepository` for "may add documents": the active editor or admin of an active client (today's
`uploadFolderOf`). `/auth/me` keeps `canUpload` renamed **`canAddDocuments`**.

## Frontend

- **Document Types page:** opened by admins (as now) and editors. Editors see the same table without the add/edit/archive/enable
  actions and without "Design form"; everyone who may add documents sees **Add document** (icon `note_add`, aria-label
  "Add document of type <name>"). Disabled types have no icon; a type with no published form shows it disabled with the tooltip
  "Publish the form first". The menu entry "Document Types" shows for admins and editors.
- **`/document-types/:id/documents/new`** (lazy, guard: `canAddDocuments`): title "New <type name>", the form (tabs, fields,
  help ⓘ, required `*`) drawn by `form-preview` in fill mode, then a **Digital document** section (one file, optional, drop zone
  or "Choose file", remove before saving). **Save** and **Cancel**. Values start at each field's `default`.
  - Errors show under each field (Material `mat-error`); a tab with errors gets a mark so the user finds them. Save is enabled
    always; on click, invalid fields are touched and the first one is focused.
  - The frontend checks the same rules as the backend (reuse `form-rules.ts`), the backend stays the authority (400 maps back onto fields).
  - Saving: "Checking file…" while the SHA-256 is computed (about a second for 100 MB), "Saving…", then "Uploading file… n%" when there is a file, then go to `/documents` with a snackbar "Document saved".
  - Warn before leaving with unsaved values. On 409, a dialog "This form changed, reload" (the values are lost; acceptable now).
- **Documents list:** columns Type, File (name or "No digital document" / "File not received"), Size, Created by (falls back
  to `uploaded_by` for rows made before this), Date, View
  (only when the file has landed).
- **Removed:** the Upload menu entry, the `/upload` route and `frontend/src/app/uploads/` (its upload logic that is reused moves
  into the new page), the `/uploads/sign` endpoint and its module, `canUpload`.
- i18n for every new text (es/en), WCAG AA (labels, focus on first error, file input reachable by keyboard).

## Left to the builder

- How `form-preview` takes a mode (an input, or a wrapper), and how the form controls are built from the definition.
- Exact reuse of upload code (signer, PUT with progress) and of `form-rules.ts`/`valueIsValid`.
- Message wording, component split, test layout. Playwright check of the page with mocked API as in earlier deliveries.

## Calls made in the conversation (owner may correct)

- One file per document for "Digital document".
- The worker updates the row instead of inserting; files with no record are not recorded.
- A file that never arrives leaves the record with "File not received"; no retry button yet.
- `file` fields designed in a form are shown as "Not available yet" and never block saving.
- Editors see the Document Types list read-only plus "Add document".
