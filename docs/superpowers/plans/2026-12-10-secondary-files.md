# Secondary files Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Users attach, see, remove and replace the files of the `file` form fields on a document, without touching the original file.

**Architecture:** New table `document_attachment`; a documents-module `AttachmentsRepository` + `AttachmentsService` + `AttachmentsController` (announce → signed PUT → confirm, remove, view-url); the edit endpoint also returns the active attachments. Frontend: an `attachments/` feature (API, state, field component, upload helper) used by the form renderer and by the add/edit pages.

**Tech Stack:** NestJS + zod + pg (Vitest); Angular signals + Material (Vitest/Testing Library); GCS signed URLs.

**Spec:** `docs/superpowers/specs/2026-12-10-secondary-files-design.md`

## Global Constraints

- TDD: failing test first, run it red, then implement. One commit per task, Conventional Commits, each message ends with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_019sNB2Cg7soHVgLKuDxLPuj`. No PR, no merge until the owner asks (the owner says "PR y merge").
- No `any`; shared types in `<feature>.model.ts` (singular), `import type`. Angular: standalone, no `standalone: true`, no explicit OnPush, templates over 5 lines in `.html`, `$localize`/`i18n` for every text, signals.
- Schema changes are idempotent statements in `backend/scripts/db-bootstrap.mjs`; the backend identity gets `SELECT, INSERT, UPDATE` only. Nothing is ever deleted: removing marks `removed_at`/`removed_by`.
- The original file and everything under `originals/` and `processed/` are never touched by this feature.
- Run before every commit: `npx prettier --write` on touched files; backend `npx vitest run`; frontend `npx ng test --no-watch` (never bare vitest).
- Do not commit `.claude/settings.json` or `.github/copilot-instructions.md`. `db:bootstrap` is run by the owner with their own password, never by you.

## Review Focus

1. An attachment of a document of another client, an attachment id of another document, or one already removed → 404 on confirm/remove/view-url (Task 3).
2. A file that breaks the field's limits (kind, size, `maxFiles` counting the active ones) is refused at announce; a confirmed object bigger than the limit is refused and marked removed (Task 3).
3. A field key that is not a `file` field of the document's own form version → refused (Task 3).
4. A removed attachment disappears from the edit response and its row stays (history); an unconfirmed one can be removed (Tasks 2, 3).
5. The original file's flow (create with `file`, duplicate refusal, worker) is unchanged, and saving a document with a failed attachment upload still keeps the document (Tasks 5, 6).

---

## File Structure

Backend (`backend/src/documents/`): `attachment.model.ts`, `attachment-rules.ts`, `attachments.repository.ts`, `attachments.service.ts`, `attachments.controller.ts`; touched: `object-store.ts`, `document.model.ts` (ObjectStore.size, `EditDocumentForm.attachments`), `document-entry.service.ts`, `document-entry.schema.ts` (export `fileName`), `documents.module.ts`, `scripts/db-bootstrap.mjs`. Frontend (`frontend/src/app/attachments/`): `attachment.model.ts`, `attachments-api.ts`, `attachments-state.ts`, `attachment-field.{ts,html}`, `upload-attachments.ts`; touched: `form-designer/form-preview.{ts,html}`, `documents/{document-entry-page,document-edit-page}.{ts,html}`, `documents/document.model.ts`, locale files.

---

### Task 1: Table

**Files:** Modify `backend/scripts/db-bootstrap.mjs`; Test `backend/scripts/db-bootstrap.spec.mjs` (the existing spec of the statements).

- [ ] **Step 1: Failing test:** the statement list contains `CREATE TABLE IF NOT EXISTS document_attachment` with columns `id uuid PRIMARY KEY`, `document_id uuid NOT NULL REFERENCES documents(id)`, `field_key text NOT NULL`, `file_name`, `content_type`, `size_bytes bigint NOT NULL`, `storage_path text NOT NULL`, `created_at`, `created_by uuid REFERENCES users(id)`, `confirmed_at`, `removed_at`, `removed_by uuid REFERENCES users(id)`; a unique index `document_attachment_storage_path_key` on `storage_path`; an index `document_attachment_document_idx` on `(document_id, field_key) WHERE removed_at IS NULL`; and `GRANT SELECT, INSERT, UPDATE ON document_attachment`. Follow how the custom list statements are asserted.
- [ ] **Step 2:** run (`cd backend && npx vitest run scripts`). Expected: FAIL.
- [ ] **Step 3:** add the idempotent statements after the custom list ones (comment: attachments are removed by marking, never deleted).
- [ ] **Step 4:** run again. Expected: PASS. Commit `feat(backend): table for the attachments of a document`.

### Task 2: Rules, model and repository

**Files:** Create `attachment.model.ts`, `attachment-rules.ts`, `attachments.repository.ts` (+ specs); Modify `object-store.ts`, `document.model.ts`.

**Interfaces — Produces:**

- `attachment.model.ts`: `Attachment { id: string; fieldKey: string; name: string; contentType: string; sizeBytes: number; confirmed: boolean; storagePath: string }`, `NewAttachment { id; documentId; fieldKey; name; contentType; sizeBytes: number; storagePath; createdBy }`, `AttachmentSummary { id; fieldKey; name; sizeBytes: number; confirmed: boolean }`.
- `attachment-rules.ts`: `acceptsContentType(kinds: readonly FileKind[], contentType: string): boolean` (`any` accepts all; `pdf` = `application/pdf`; `image` = `image/*`; `word` = `application/msword` or `…wordprocessingml.document`; `excel` = `application/vnd.ms-excel` or `…spreadsheetml.sheet`); `attachmentKey(storageFolder: string, documentId: string, fieldKey: string, attachmentId: string, fileName: string): string` = `attachments/<folder>/<documentId>/<fieldKey>/<attachmentId>/<fileName>`.
- `AttachmentsRepository` (`@Injectable`, db like `DocumentsRepository`): `create(a: NewAttachment): Promise<void>`; `activeOf(documentId: string): Promise<Attachment[]>` (not removed, oldest first); `activeCount(documentId: string, fieldKey: string): Promise<number>`; `find(documentId: string, id: string): Promise<Attachment | null>` (not removed only); `confirm(id: string, sizeBytes: number): Promise<void>` (sets `confirmed_at = now()` and the real size); `remove(id: string, userId: string): Promise<void>` (sets `removed_at = now()`, `removed_by`; never DELETE).
- `ObjectStore.size(bucket: string, name: string): Promise<number | null>` (null when the object does not exist) in `document.model.ts`, implemented in `gcsObjectStore` with `file.getMetadata()` (404 → null).

- [ ] **Step 1: Failing tests:** `acceptsContentType` for every kind and a mix (`['pdf','image']`), unknown type false, `any` true; `attachmentKey` exact string; repository SQL assertions (statements target `document_attachment`, `removed_at IS NULL` in reads, `remove` is an UPDATE and no statement contains `DELETE`, `bigint` sizes come back as numbers, `confirmed` is `confirmed_at IS NOT NULL`); `gcsObjectStore.size` with a fake storage (existing metadata → number, 404 → null).
- [ ] **Step 2:** run (`npx vitest run src/documents`). Expected: FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run. Expected: PASS. Commit `feat(backend): attachment rules and repository`.

### Task 3: Service, controller, edit response

**Files:** Create `attachments.service.ts`, `attachments.controller.ts` (+ specs); Modify `document-entry.schema.ts` (export `fileName`), `document-entry.service.ts` + `document.model.ts` (edit response), `documents.module.ts`.

**Interfaces:**

- Consumes: Task 2; `DocumentsRepository.forEdit(id, clientId)`, `FormsRepository.byId`, `UsersRepository.documentsAccessOf`, `URL_SIGNER`, `OBJECT_STORE`, `NOW`, `ConfigService` (`GCS_BUCKET`).
- Produces: `AttachmentsService.announce(userId: string, documentId: string, input: { fieldKey: string; name: string; contentType: string; size: number }): Promise<{ id: string; upload: { url: string; headers: Record<string, string> } }>`; `confirm(userId, documentId, attachmentId): Promise<void>`; `remove(userId, documentId, attachmentId): Promise<void>`; `viewUrl(userId, documentId, attachmentId): Promise<{ url: string }>`.
- Routes (`@Controller('documents/:id/attachments')`, JwtAuthGuard, ids that are not uuids → 404): `POST ''` (zod `announceSchema = z.strictObject({ fieldKey: z.string().min(1).max(100), name: fileName, contentType: z.string().min(1).max(255), size: z.number().int().min(1) })`), `POST ':attId/confirm'`, `DELETE ':attId'`, `GET ':attId/view-url'`.
- `EditDocumentForm` gains `attachments: AttachmentSummary[]` (from `activeOf`); `DocumentEntryService` takes `AttachmentsRepository` as its last constructor parameter.

- [ ] **Step 1: Failing tests (service):** no access → 403; document of another client / no type → 404 for all four; announce: unknown field key, a field that is not `file`, kind not accepted, size over `maxSizeMb * 1024 * 1024`, `activeCount + 1 > maxFiles` → 400 with `errorCode` (`unknown-field`, `invalid-type`, `too-large`, `too-many`) and `field: 'file'`; valid → `create` called with the `attachmentKey` path and `createdBy`, signed PUT for 15 minutes with the declared content type and no extra headers; confirm: attachment of another document → 404, object missing (`size` null) → 409 `not-received`, real size over the limit → 400 `too-large` and `remove` called, valid → `confirm(id, realSize)`; remove: calls `remove(id, userId)` (also for unconfirmed); viewUrl: 404 when not confirmed, else `signRead` for 15 minutes. **Controller:** routes call the service, non-uuid ids → 404, announce body with extra keys → 400. **Entry service:** `editForm` includes `attachments`.
- [ ] **Step 2:** run (`npx vitest run src/documents`). Expected: FAIL.
- [ ] **Step 3:** implement; register service, controller and repository in `documents.module.ts`.
- [ ] **Step 4:** run `npx vitest run` and `npx vitest run --config vitest.config.e2e.ts`. Expected: PASS. Commit `feat(backend): attach, confirm, remove and view the files of a document`.

### Task 4: Frontend attachments feature

**Files:** Create under `frontend/src/app/attachments/`: `attachment.model.ts`, `attachments-api.ts`, `attachments-state.ts`, `attachment-field.ts`, `attachment-field.html`, `upload-attachments.ts` (+ specs); Modify `form-designer/form-preview.{ts,html}` (+ spec), `documents/document.model.ts` (`EditDocumentForm.attachments`).

**Interfaces — Produces:**

- `Attachment { id: string; fieldKey: string; name: string; sizeBytes: number; confirmed: boolean }`.
- `AttachmentsApi` (`@Service`): `announce(documentId: string, input: { fieldKey: string; name: string; contentType: string; size: number }): Promise<{ id: string; upload: { url: string; headers: Record<string, string> } }>`; `confirm(documentId, id): Promise<void>`; `remove(documentId, id): Promise<void>`; `viewUrl(documentId, id): Promise<string>`.
- `AttachmentsState`: `existing: WritableSignal<Attachment[]>`; `added: WritableSignal<Record<string, File[]>>`; `removed: WritableSignal<string[]>`; `activeOf(key: string): Attachment[]` (existing of the field not removed); `addedOf(key: string): File[]`; `count(key: string): number`; `add(key: string, files: File[]): void`; `unadd(key: string, file: File): void`; `remove(id: string): void`; `hasChanges(): boolean`. Plus `missingRequiredFiles(def: FormDefinition, state: AttachmentsState): FormField[]` (required `file` fields with `count === 0`) and `fileProblem(field: FormField, state: AttachmentsState, file: File): 'invalid-type' | 'too-large' | 'too-many' | null` mirroring the backend rules (same kind → content type mapping).
- `AttachmentField` (`dms-attachment-field`): inputs `field: FormField`, `state: AttachmentsState`, `documentId: string | null`; shows the label (with "required"), a hint with accepted kinds / max size / max files, the existing files (name, size, "not received" for unconfirmed, a View button when confirmed and `documentId` is set, a Remove button, aria-labels "View {name}" / "Remove {name}"), the picked files (with Remove), and a multiple-file input; a refused file shows its problem text and is not added.
- `uploadAttachments(api: AttachmentsApi, put: PutFile, documentId: string, state: AttachmentsState): Promise<number>` — for each added file: `announce` → `put` (status 2xx) → `confirm`; then every removed id with `remove`; each failure is counted and does not stop the others; returns the number of failures.
- `FormPreview` gets `attachments = input<AttachmentsState | null>(null)` and `documentId = input<string | null>(null)`; its `file` case renders `<dms-attachment-field>` when `attachments()` is set, otherwise keeps "Not available yet".

- [ ] **Step 1: Failing tests:** api URLs/methods/bodies; state operations and `missingRequiredFiles`/`fileProblem` for each kind, size, count (existing + added + new ≥ `maxFiles`); upload helper (order: adds then removes, a failing PUT counts one failure and skips its confirm, returns the count); field component (hints, picking a valid file, refusing a wrong kind with the text, remove of an existing file hides it, View calls `viewUrl` and opens it with `window.open`, "not received" label, no View on create); `FormPreview` (with and without `attachments`).
- [ ] **Step 2:** run (`cd frontend && npx ng test --no-watch --include "src/app/{attachments,document-types/form-designer}/**/*.spec.ts"`). Expected: FAIL.
- [ ] **Step 3:** implement.
- [ ] **Step 4:** run the same, then `npx ng test --no-watch`. Expected: PASS. Commit `feat(frontend): attachment field for the file fields of a form`.

### Task 5: Add and edit pages

**Files:** Modify `documents/document-entry-page.{ts,html}`, `documents/document-edit-page.{ts,html}` (+ specs).

- [ ] **Step 1: Failing tests (add page):** a form with a `file` field shows the attachment field and no "Not available yet"; Save with a required file field and no files → no request and an error on the field; with files: `create` first, then each file is announced with the created document id, PUT and confirmed; a failed upload still navigates to `/documents` with the message "Document saved, but {n} file(s) could not be uploaded" (singular/plural via ICU or two messages); the original file flow (hash, duplicate, PUT_FILE) is unchanged. **Edit page:** existing attachments of the edit response are listed; removing one and adding one sends `update`, then announce/PUT/confirm, then remove (in that order); required field with everything removed and nothing added → blocked; the same failure message when uploads fail.
- [ ] **Step 2:** run. Expected: FAIL.
- [ ] **Step 3:** implement: each page creates an `AttachmentsState` (the edit page fills `existing` from the response), passes `[attachments]` and `[documentId]` to `dms-form-preview`, checks `missingRequiredFiles` before saving, and calls `uploadAttachments` after the document is saved. `beforeunload` also guards pending files (`state.hasChanges()`).
- [ ] **Step 4:** run `npx ng test --no-watch`. Expected: PASS. Commit `feat(frontend): attach files to a document when adding and editing it`.

### Task 6: Strings and full verification

- [ ] **Step 1:** `cd frontend && npm run i18n:extract`; add Spanish for every new source id (e.g. "Attachments" → "Adjuntos", "Remove {name}" → "Quitar {name}", "Not received" → "No recibido"), then `npx prettier --write src`.
- [ ] **Step 2:** run frontend `npx ng test --no-watch`, `npx eslint src/app`, `npx ng build`, `npx prettier --check src`; backend `npx vitest run` and e2e. Expected: all green.
- [ ] **Step 3:** update `TODO.md` (secondary files built; the owner must run `db:bootstrap` before merging) and commit `feat(frontend): attachments strings (en, es)`.
