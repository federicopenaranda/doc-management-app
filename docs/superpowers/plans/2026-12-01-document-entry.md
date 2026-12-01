# Adding documents from a designed form: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admins and editors add a document from a type's latest published form, with an optional "Digital document" file that
goes to `originals/` (Tika as today), duplicates blocked by SHA-256; the Upload page is removed.

**Architecture:** The existing `documents` table gains type, form version, `values` jsonb, `sha256`, `created_by`/`updated_by`.
`POST /documents` validates values against the published definition (reusing the designer's `valueIsValid`), saves the row and
returns a signed PUT when a file is announced; the worker then only _updates_ that row. The designer's `form-preview` becomes
the fill form too.

**Tech Stack:** NestJS + zod + pg (backend), Angular 22 signals + Reactive Forms + Material (frontend), Vitest, Playwright (manual check).

**Spec:** `docs/superpowers/specs/2026-12-01-document-entry-design.md` (read it first; this plan only adds the decisions it leaves open).

## Global Constraints

- TDD: failing test first, watch it fail, then code. One commit per task on `feature/document-entry`, Conventional Commits ending
  with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Never `--no-verify`. No PR, no merge.
- Zero `any`; shared types in `<feature>.model.ts`, imported with `import type`.
- No DELETE anywhere; the backend identity only has SELECT, INSERT, UPDATE.
- Every new UI text through `$localize` with an `@@id`, translated in `frontend/src/locale/messages.es.xlf` (Task 10).
- "Empty means missing": `null`, `""` after trim, `[]`. Required `boolean` accepts `true` and `false`. A `daterange` with only one end is invalid.
- Who may add documents: active editor or admin of an active client (today's `uploadFolderOf` query). Viewers get 403.
- Signed upload: same signer, 15 minutes, headers `Content-Type`, `x-goog-if-generation-match: 0`, `x-goog-meta-uploaded-by`.
- Duplicate: 409 `{ code: 'duplicate-file', documentId, typeName, createdAt }`; unique `(client_id, sha256) WHERE sha256 IS NOT NULL`.

## Decisions this plan makes (spec left them open)

- **No `GET /documents/types`.** `GET /document-types` is opened to editors (read only) and each item gains `hasPublishedForm`. All
  write endpoints of document types and forms stay admin-only.
- **Profile flags:** `canUpload` is renamed `canAddDocuments`; `canManageDocTypes` stays. The Document Types list is reachable when
  either is true; `new`, `:id/edit`, `:id/form` keep `docTypesGuard`.
- **Doc folder from the id:** new `docFolderForId(fileName, documentId)` = `<slug>-<documentId first 8 hex>`; `originalKeyForId(clientFolder, fileName, documentId)`.
  The id is generated in Node (`randomUUID()`) before the INSERT so the path can be stored in the same statement.
- **`form-preview`** loses its `FormDesignerStore` injection: `definition = input.required<FormDefinition>()`, `form = input<FormGroup | null>(null)`.
  With a form it renders enabled controls bound by field key; without one it renders disabled, as now.
- **Uploads module:** `UploadsController`, `UploadsService.sign`, `uploads.schema.ts` and their specs are deleted; `URL_SIGNER`, `gcsUrlSigner`,
  `NOW` and `UploadsModule` (providing them) stay. Frontend `uploads/` folder is deleted except `putWithProgress`/`PUT_FILE`, moved to `documents/put-file.ts`.

## Review Focus

1. A form whose latest version has a `file` field marked required: saving must still work (file fields are skipped). Test in Task 2.
2. A value sent for a key that exists only in an _older_ version: 400 `unknown-key`, not silently stored. Test in Task 2.
3. Two concurrent saves of the same file: the loser of the unique index gets the same 409, not a 500. Test in Task 4 (repository maps `23505` on that index).
4. Worker redelivery of the same object after the row was updated: idempotent update, no error, no second row. Test in Task 5.
5. Number inputs in the fill form give strings or `null`; the payload must hold numbers (`integer`/`decimal`/`money`) and drop empties. Test in Task 9.

---

### Task 1: Database columns

**Files:** Modify `backend/scripts/db-bootstrap.mjs` (after the `documents` statements, ~line 135); Test `backend/scripts/db-bootstrap.spec.mjs`.

- [ ] **Step 1:** Add a test that the statement list contains, in this order after `documents_client_id_idx`:
      `ALTER TABLE documents ADD COLUMN IF NOT EXISTS client_doc_type_id uuid REFERENCES client_doc_type(id)`, the same for
      `client_doc_type_form_id uuid REFERENCES client_doc_type_form(id)`, `"values" jsonb NOT NULL DEFAULT '{}'`, `sha256 text`,
      `created_by uuid REFERENCES users(id)`, `updated_by uuid REFERENCES users(id)`; `ALTER COLUMN … DROP NOT NULL` for
      `storage_path`, `original_name`, `size_bytes`, `uploaded_by`; and
      `CREATE UNIQUE INDEX IF NOT EXISTS documents_client_sha256_key ON documents (client_id, sha256) WHERE sha256 IS NOT NULL`.
      They must come after `client_doc_type_form` is created (move them below line 172 if needed). Assert by `indexOf` order.
- [ ] **Step 2:** `cd backend && npx vitest run scripts/db-bootstrap.spec.mjs` → FAIL.
- [ ] **Step 3:** Add the statements (one `ALTER TABLE` per statement keeps `IF NOT EXISTS` simple).
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(db): documents carry type, form version, values and sha256`.

### Task 2: Value rules (backend and frontend, same cases)

**Files:** Modify `backend/src/document-types/forms/form-definition.ts`, `backend/src/document-types/forms/form.model.ts`,
`frontend/src/app/document-types/form-designer/form-rules.ts`, `frontend/src/app/document-types/form-designer/form.model.ts`;
Test the two `form-definition.spec.ts` / `form-rules.spec.ts`.

**Interfaces (both sides, same names):**

- `isMissing(value: unknown): boolean`
- `type ValueProblemCode = 'unknown-key' | 'required' | 'invalid' | 'not-fillable'` and `interface ValueProblem { fieldKey: string; code: ValueProblemCode }` in each `form.model.ts`
- `valueProblems(def: FormDefinition, values: Record<string, unknown>): ValueProblem[]`
- `cleanValues(def: FormDefinition, values: Record<string, unknown>): Record<string, unknown>`: drops missing values (frontend uses it before sending; backend stores its result).

- [ ] **Step 1: failing tests**, identical case list on both sides (one `it.each` table):
  - `isMissing`: `null`, `undefined`, `""`, `"  "`, `[]` → true; `false`, `0`, `"a"`, `["x"]`, `{from:'2026-01-01'}` → false.
  - required text with `""` → `[{fieldKey,'required'}]`; required boolean `false` → `[]`; required multiselect `[]` → `required`.
  - daterange `{from:'2026-01-02'}` (no `to`) → `invalid`.
  - text over `maxLength` → `invalid`; select value not in options → `invalid`.
  - key not in the definition → `unknown-key`; a value for a `heading` or `file` field → `not-fillable`.
  - a required `file` field with no value → `[]` (Review Focus 1).
  - `cleanValues` drops `""`/`[]`/`null` keys and keeps `false`.
- [ ] **Step 2:** `npx vitest run src/document-types/forms/form-definition.spec.ts` (backend) and `npx ng test --include=**/form-rules.spec.ts` (frontend) → FAIL.
- [ ] **Step 3:** Implement: iterate all fields of all tabs; skip `heading`/`file`; missing → `required` when `field.required`; present → `invalid` unless `valueIsValid(field, value)`.
      A `daterange` with one end missing must fail `valueIsValid` (check it does; fix there if not). Keys of `values` not matching a fillable field → `unknown-key`/`not-fillable`.
- [ ] **Step 4:** Both runs → PASS.
- [ ] **Step 5:** Commit `feat: value rules for filling in a form`.

### Task 3: Access: editors may list types, `canAddDocuments`

**Files:** Modify `backend/src/auth/users.repository.ts` (rename `uploadFolderOf` → `addDocumentsFolderOf`, add `addDocumentsClientOf(userId): Promise<string | null>` with the same WHERE), `backend/src/auth/auth.service.ts`, `backend/src/auth/auth.model.ts`,
`backend/src/document-types/document-types.service.ts` (`list` uses `addDocumentsClientOf`), `backend/src/document-types/document-types.repository.ts` (list adds `has_published_form` via `EXISTS (SELECT 1 FROM client_doc_type_form f WHERE f.client_doc_type_id = t.id AND f.status = 'published')`),
`backend/src/document-types/document-type.model.ts` (`DocumentType.hasPublishedForm: boolean`); specs next to each.

**Produces:** `Profile.canAddDocuments: boolean` (replaces `canUpload`); `GET /document-types` items with `hasPublishedForm`.

- [ ] **Step 1:** Tests: `profile()` returns `canAddDocuments: true` for an editor and an admin, false for a viewer, and has no `canUpload`;
      `DocumentTypesService.list` for an editor returns the client's types; `create/update/setEnabled/archive` for an editor still 403;
      repository list maps `hasPublishedForm` true/false.
- [ ] **Step 2:** `cd backend && npx vitest run src/auth src/document-types` → FAIL.
- [ ] **Step 3:** Implement. Update every caller of `uploadFolderOf` (grep; `UploadsService` is deleted in Task 6, update it here anyway so the build stays green).
- [ ] **Step 4:** Same command → PASS; `npx tsc --noEmit -p tsconfig.json` clean.
- [ ] **Step 5:** Commit `feat(backend): editors list document types; canAddDocuments`.

### Task 4: `GET /documents/new/:typeId` and `POST /documents`

**Files:** Create `backend/src/documents/document-entry.service.ts`, `document-entry.controller.ts`, `document-entry.schema.ts` (zod body) and their specs;
Modify `backend/src/documents/document-key.ts` (+ spec), `documents.repository.ts` (+ spec), `document.model.ts`, `documents.module.ts`
(import `DocumentTypesModule` or the repositories it needs: `FormsRepository`, `DocumentTypesRepository`; export them from their module if not exported).

**Interfaces:**

- `docFolderForId(fileName: string, documentId: string): string` → `${slug}-${documentId.replace(/-/g,'').slice(0,8)}`; `originalKeyForId(clientFolder, fileName, documentId)` → `originals/<clientFolder>/<docFolderForId>/<fileName>`.
- Body (`document-entry.schema.ts`): `{ typeId: uuid, formId: uuid, values: record<string, unknown>, file: { name: string 1..255 no '/', contentType: string 1..255, sha256: /^[0-9a-f]{64}$/ } | null }`, strict.
- `NewEntry` in `document.model.ts`: `{ id, clientId, typeId, formId, values, createdBy, storagePath: string | null, originalName: string | null, sha256: string | null }`.
- `DocumentsRepository.create(entry: NewEntry): Promise<void>`; throws `DuplicateFileError` (exported from `documents.repository.ts`) when pg error `23505` with constraint `documents_client_sha256_key`.
- `DocumentsRepository.bySha256(clientId: string, sha256: string): Promise<{ id: string; typeName: string | null; createdAt: Date } | null>`.
- `DocumentEntryService.newForm(userId, typeId): Promise<{ type: { id: string; name: string }; form: { id: string; version: number; definition: FormDefinition } }>`
- `DocumentEntryService.create(userId, body): Promise<{ id: string; upload: { url: string; headers: Record<string,string> } | null }>`
- Routes: `GET /documents/new/:typeId`, `POST /documents` (201), JWT guard, like `DocumentsListController`.

- [ ] **Step 1: failing tests** (service with fakes, controller with the service mocked, repository against the existing pg test helper):
  - non editor/admin → 403 on both.
  - type of another client, archived, disabled, or with no published form → 404 on `newForm` and `create`.
  - `formId` ≠ latest published id → 409 `{ code: 'form-changed' }`.
  - `valueProblems` non-empty → 400 `{ code: 'invalid-values', problems }`.
  - `file: null` → row with null path/name/sha, `upload: null`.
  - with a file → `storage_path = originalKeyForId(folder, name, id)`, size NULL, sha stored, `upload.headers` has the 3 headers, URL signed for 15 min.
  - `bySha256` hit → 409 `{ code:'duplicate-file', documentId, typeName, createdAt }`, nothing inserted; `DuplicateFileError` from `create` → the same 409 (Review Focus 3).
  - stored `values` equal `cleanValues(def, values)`; `created_by`/`updated_by` = user.
  - `docFolderForId('Factura Ñ.pdf', '1234abcd-…')` → `factura-n-1234abcd`.
- [ ] **Step 2:** `cd backend && npx vitest run src/documents` → FAIL.
- [ ] **Step 3:** Implement. 409/400 bodies through Nest exceptions with an object (the `HttpExceptionFilter` envelope already passes objects; check `common/filters` spec for the shape).
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(backend): add documents from a published form`.

### Task 5: Worker updates the row and checks SHA-256

**Files:** Modify `backend/src/documents/documents.service.ts`, `documents.repository.ts`, `document.model.ts` (+ specs).

**Interfaces:** replace `record(NewDocument): Promise<boolean>` with
`landed(input: { storagePath: string; sizeBytes: number; uploadedBy: string; sha256: string }): Promise<{ result: 'updated' | 'unknown' | 'sha-clash'; previousSha256: string | null }>`.
SQL: `UPDATE documents d SET size_bytes=$2, uploaded_by=$3, sha256=$4, updated_at=now() FROM (SELECT id, sha256 FROM documents WHERE storage_path=$1) old WHERE d.id = old.id RETURNING old.sha256`;
`23505` on the sha index → the same UPDATE without `sha256`, result `'sha-clash'`; no row → `'unknown'`. Remove `NewDocument`.

- [ ] **Step 1: failing tests:** the service downloads first, hashes with `createHash('sha256')`, calls `landed`, then Tika as before;
      `'unknown'` → warn log, Tika still runs, no throw; `'sha-clash'` → error log, no throw; `previousSha256` not null and ≠ computed → warning log;
      same event twice → two identical updates, no error (Review Focus 4); invalid `uploaded-by` metadata → warn, no update, Tika still runs.
- [ ] **Step 2:** `npx vitest run src/documents/documents.service.spec.ts src/documents/documents.repository.spec.ts` → FAIL.
- [ ] **Step 3:** Implement (download moves before the record step; the comment "First, so the document is listed…" goes away).
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(worker): update the document row and store the file's sha256`.

### Task 6: Documents list fields, view-url, remove `/uploads/sign`

**Files:** Modify `backend/src/documents/documents.repository.ts` (`listForClient`, `pathOf`), `document.model.ts` (`DocumentSummary`), specs;
Delete `backend/src/uploads/uploads.controller.ts`, `uploads.service.ts` (move `NOW` to `backend/src/uploads/now.ts`), `uploads.schema.ts` and their specs; update `uploads.module.ts`.

**Produces:** `DocumentSummary = { id; typeName: string | null; name: string | null; sizeBytes: number | null; createdByName: string | null; createdAt: Date }`.
`createdByName` = `COALESCE(created_by, uploaded_by)` joined to `users` with the existing `personName` helper from `document-types`.

- [ ] **Step 1:** Tests: list maps nulls; created-by falls back to uploader; `pathOf` returns null when `size_bytes IS NULL` (file not landed) → `viewUrl` 404; `POST /uploads/sign` no longer routed (module spec or e2e controller list).
- [ ] **Step 2:** `npx vitest run src/documents src/uploads` → FAIL.
- [ ] **Step 3:** Implement and delete.
- [ ] **Step 4:** Whole backend: `npm run test && npm run lint && npx knip` → pass (knip: no new warnings).
- [ ] **Step 5:** Commit `feat(backend): documents list shows type and creator; remove upload signing`.

### Task 7: `form-preview` renders from inputs and can fill

**Files:** Modify `frontend/src/app/document-types/form-designer/form-preview.ts`, `form-preview.html`, `form-preview.spec.ts`, and the designer template that uses `<dms-form-preview>` (pass `[definition]="store.definition()"`).

**Interfaces:** `FormPreview` inputs `definition: FormDefinition` (required), `form: FormGroup | null` (default null).
Exported from `form-rules.ts`: `buildFillForm(def: FormDefinition): FormGroup` (one control per fillable field, keyed by `key`, initial value = `default ?? null`,
`daterange` = nested group `from`/`to`, validator from `valueProblems` for that single field) and `fillFormValues(def, form): Record<string, unknown>`
(numbers converted from input strings, then `cleanValues`).

- [ ] **Step 1: failing tests:** without `form` every input is disabled (existing tests, now with the input); with `form` inputs are enabled, typing in a text field updates `form.value[key]`;
      a `file` field shows "Not available yet" and has no control; a tab containing an invalid touched control shows the error mark (`aria-label` "Has errors");
      `fillFormValues` turns `"12"` into `12` for integer and drops `""` (Review Focus 5); a required boolean with default `null` starts `null` and fails required until toggled; after toggling off it is `false` and passes.
- [ ] **Step 2:** `cd frontend && npx ng test --include=**/form-preview.spec.ts --include=**/form-rules.spec.ts` → FAIL.
- [ ] **Step 3:** Implement with Reactive Forms (`formControlName` inside `[formGroup]`; `mat-error` text per problem code). Keep the designer's preview identical.
- [ ] **Step 4:** Same + `form-designer-page.spec.ts` → PASS.
- [ ] **Step 5:** Commit `feat(frontend): form preview can be filled in`.

### Task 8: Access in the UI: types list for editors, Add document icon, no Upload

**Files:** Modify `frontend/src/app/auth/auth.model.ts` (`canAddDocuments` replaces `canUpload`), `auth.guard.ts` (`uploadGuard` → `addDocumentsGuard`; new `docTypesListGuard` = either flag),
`app.routes.ts` (`document-types` list uses `docTypesListGuard`; children `new`, `:id/edit`, `:id/form` get `docTypesGuard`; new child `:id/documents/new` with `addDocumentsGuard` → `../documents/document-entry-page`; remove `upload` route),
`shell/shell.ts`, `shell/side-menu.ts/.html` (no Upload entry; "Document Types" when either flag),
`document-types/document-types-page.ts/.html`, `document-type.model.ts` (`hasPublishedForm`); Delete `frontend/src/app/uploads/` after moving `putWithProgress`, `PUT_FILE`, `PutFile` to `frontend/src/app/documents/put-file.ts`. Specs next to each.

- [ ] **Step 1: failing tests:** side menu has no Upload link; Document Types link visible for `canAddDocuments` only; types page for a non-admin hides Add type, edit, enable/disable, archive, Design form;
      Add document (`note_add`, aria-label "Add document of type <name>") links to `/document-types/<id>/documents/new`; disabled type: no icon; `hasPublishedForm: false`: disabled button with tooltip "Publish the form first";
      routes spec: `/upload` no longer matches; `/document-types/x/form` refused to an editor.
- [ ] **Step 2:** `npx ng test --include=**/{side-menu,document-types-page,app.routes,auth.guard}.spec.ts` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same → PASS.
- [ ] **Step 5:** Commit `feat(frontend): editors add documents from the types list; remove Upload`.

### Task 9: New document page

**Files:** Create `frontend/src/app/documents/document-entry-page.ts/.html/.spec.ts`, `document-entry-api.ts/.spec.ts`, `file-hash.ts/.spec.ts`; Modify `documents/document.model.ts`.

**Interfaces:**

- `sha256Hex(file: Blob): Promise<string>` via `crypto.subtle.digest('SHA-256', await file.arrayBuffer())`.
- `DocumentEntryApi.newForm(typeId): Promise<NewDocumentForm>`; `create(body): Promise<CreatedDocument>`; types in `document.model.ts` mirroring Task 4.
- Page states: `'editing' | 'hashing' | 'saving' | 'uploading' | 'done'` signal; `progress` signal (0–100).

- [ ] **Step 1: failing tests** (mock API and `PUT_FILE`):
  - title "New <type name>"; form rendered through `dms-form-preview` with a form; Digital document: choose file, remove, max one file, keyboard reachable.
  - Save with invalid values: no request, all controls touched, first invalid focused.
  - Save with no file: `create` called with `file: null` and `fillFormValues` result → navigate `/documents`, snackbar "Document saved".
  - with a file: "Checking file…", `sha256` sent, then PUT with returned headers and progress, then navigate.
  - PUT fails (status ≠ 200 or reject) → still navigate, snackbar "Document saved, but the file could not be uploaded".
  - 409 `duplicate-file` → message "This file is already in <type> of <date>" with link to `/documents`, stays on page, nothing uploaded.
  - 409 `form-changed` → dialog "This form changed, reload"; 400 `invalid-values` → errors set on the matching controls.
  - leaving with unsaved values asks for confirmation (reuse the designer's leave guard pattern).
  - `sha256Hex(new Blob(['abc']))` → `ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad`.
- [ ] **Step 2:** `npx ng test --include=**/documents/**` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Commit `feat(frontend): new document page with digital document`.

### Task 10: Documents list, translations, checks, notes

**Files:** Modify `frontend/src/app/documents/documents-page.ts/.html/.spec.ts`, `documents/document.model.ts` (`DocumentItem` mirrors Task 6), `frontend/src/locale/messages.es.xlf`, `TODO.md`.

- [ ] **Step 1:** Tests: columns Type (`—` when null), File (name / "No digital document" when `name` null / "File not received" when `name` set and `sizeBytes` null), Size, Created by, Date; View only when `sizeBytes !== null`.
- [ ] **Step 2:** `npx ng test --include=**/documents-page.spec.ts` → FAIL.
- [ ] **Step 3:** Implement; run `npm run extract-i18n` (or the project's i18n script, see `frontend/README.md`) and translate every new id in `messages.es.xlf`.
- [ ] **Step 4:** Full checks: backend `npm run test && npm run lint && npx knip`; frontend `npm run test && npm run lint && npx knip && npx ng build`; root `npx prettier --check .`. Playwright check with mocked API (see TODO "Gotchas": port 4300, fake token): fill a form, attach a file, see the list.
- [ ] **Step 5:** `TODO.md`: add the "Adding documents" entry (built on `feature/document-entry`, not merged; **owner runs `db:bootstrap` before merging**; Upload removed; not built: edit/view values, retry upload, `file` fields). Commit `feat(frontend): documents list shows type, file and creator`.
