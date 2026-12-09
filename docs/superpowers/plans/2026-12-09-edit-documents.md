# Edit documents Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Editors and admins edit the form values of a saved document, with the form version it was created with.

**Architecture:** Two endpoints on the existing documents entry controller/service (`GET /documents/:id/edit`, `PUT /documents/:id`), two repository methods, one frontend edit page that reuses `FormPreview` and the fill-form helpers, and an "Edit" action in the documents list.

**Tech Stack:** NestJS + zod + pg (Vitest); Angular signals + Material (Vitest/Testing Library).

**Spec:** `docs/superpowers/specs/2026-12-09-edit-documents-design.md`

## Global Constraints

- TDD: failing test first, run it red, then implement. One commit per task, Conventional Commits, each message ends with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_019sNB2Cg7soHVgLKuDxLPuj`. No PR, no merge until the owner asks.
- No `any`; shared types in `<feature>.model.ts`, `import type`. Angular: standalone, no explicit OnPush, templates over 5 lines in `.html`, `$localize`/`i18n` for every text.
- The original file, `storage_path`, `original_name`, `sha256`, `size_bytes` are never changed by an edit.
- Run before every commit: `npx prettier --write` on touched files; backend `npx vitest run`; frontend `npx ng test --no-watch` (never bare vitest).
- Do not commit `.claude/settings.json` or `.github/copilot-instructions.md`.

## Review Focus

1. A document of another client → 404 on both endpoints; a user who is not editor/admin → 403 (Task 2).
2. A saved user/list value that is no longer valid (user disabled, item archived) and unchanged → saves; changed to an invalid one → 400 `invalid` (Task 2).
3. Clearing a required field → 400 `required`; unknown key → 400; a body with `file` or extra keys → 400 (Task 2).
4. A newer form version was published after the document was created → the edit still uses the document's own version (Task 2).
5. A document with no type/form (old upload) → 404 on edit, and no Edit action in the list (Tasks 2, 3).

---

## File Structure

Backend: `forms/forms.repository.ts` (`byId`), `documents/documents.repository.ts` (`forEdit`, `updateValues`), `documents/document-entry.service.ts` (`editForm`, `update`), `document-entry.controller.ts`, `document-entry.schema.ts` (`updateSchema`), `document.model.ts`. Frontend: `documents/document-edit-page.{ts,html}`, `document-entry-api.ts`, `document.model.ts`, `documents-page.html`, `app.routes.ts`, `form-designer/fill-form.ts`, locale files.

---

### Task 1: Repository reads and writes

**Files:**
- Modify: `backend/src/document-types/forms/forms.repository.ts`, `backend/src/documents/documents.repository.ts`, `backend/src/documents/document.model.ts`
- Test: `forms.repository.spec.ts`, `documents.repository.spec.ts`

**Interfaces:**
- Produces: `FormsRepository.byId(id: string): Promise<Form | null>` (any status; same row shape as `latestPublished`).
- Produces: `DocumentsRepository.forEdit(id: string, clientId: string): Promise<EditableDocument | null>` where `EditableDocument = { id: string; typeId: string; typeName: string; formId: string; values: Record<string, unknown> }` (in `document.model.ts`); null when the document is not of that client or has no type/form.
- Produces: `DocumentsRepository.updateValues(id: string, clientId: string, values: Record<string, unknown>, userId: string): Promise<boolean>` — sets only `"values"`, `updated_by`, `updated_at = now()`, scoped by `id` and `client_id`; true when a row was updated.

- [ ] **Step 1: Failing tests** asserting the SQL: `byId` selects by `f.id = $1`; `forEdit` joins `client_doc_type`, filters `d.id = $1 AND d.client_id = $2 AND d.client_doc_type_form_id IS NOT NULL`, maps rows; `updateValues` runs one `UPDATE documents SET "values" = $3, updated_by = $4, updated_at = now() WHERE id = $1 AND client_id = $2` (JSON-stringified values) and returns `rowCount > 0`; assert the statement does not mention `sha256`, `storage_path` or `original_name`.
- [ ] **Step 2:** run them (`cd backend && npx vitest run src/documents/documents.repository.spec.ts src/document-types/forms/forms.repository.spec.ts`). Expected: FAIL, methods missing.
- [ ] **Step 3:** implement the three methods as specified.
- [ ] **Step 4:** same run. Expected: PASS. Commit `feat(backend): repository reads and writes for editing a document`.

### Task 2: Service and controller

**Files:**
- Modify: `document-entry.service.ts`, `document-entry.controller.ts`, `document-entry.schema.ts`, `document.model.ts`
- Test: `document-entry.service.spec.ts`, `document-entry.controller.spec.ts`; e2e if the repo has one for documents entry (add the cases there too).

**Interfaces:**
- Consumes: Task 1 methods.
- Produces: `DocumentEntryService.editForm(userId: string, id: string): Promise<EditDocumentForm>`, `DocumentEntryService.update(userId: string, id: string, values: Record<string, unknown>): Promise<void>`; `EditDocumentForm = { document: { id, typeName, formVersion: number, values }, definition: FormDefinition, users: {id,name}[], lists: Record<string, ListChoice[]> }`; `updateSchema = z.strictObject({ values: z.record(z.string(), z.unknown()) })`.
- Routes: `GET documents/:id/edit` (non-uuid id → 404), `PUT documents/:id` (`parseBody(updateSchema, body)`, returns nothing).

- [ ] **Step 1: Failing service tests**, one per case: no access → 403; document of another client / no type-form → 404 (both methods); `editForm` returns the document's own form definition (not `latestPublished`) with users and lists for that definition; `update` with valid values calls `updateValues(id, clientId, cleanValues(def, values), userId)`; required cleared → 400 `required`; unknown key → 400; user field changed to a disabled user → 400 `invalid`; same user value unchanged while that user is disabled → saves; same for a list item archived (unchanged saves, changed to it → `invalid`); `updateValues` returning false → 404. Controller tests: routes call the service; `PUT` with `{ values, file: {...} }` → 400; non-uuid id on GET → 404.
- [ ] **Step 2:** run (`npx vitest run src/documents`). Expected: FAIL.
- [ ] **Step 3:** implement `editForm`/`update` in `document-entry.service.ts`: find the document with `forEdit`, its form with `forms.byId(formId)`; validate with `valueProblems`; run the user/list checks **only for keys whose value differs (`JSON.stringify`) from the saved one** (reuse `addUserProblems`/`addListProblems` on the changed keys); throw the same 400 shape as `create`. Add the routes and schema.
- [ ] **Step 4:** run `npx vitest run` (all backend) and `npx vitest run --config vitest.config.e2e.ts`. Expected: PASS. Commit `feat(backend): edit the values of a saved document`.

### Task 3: Edit page, route and list action

**Files:**
- Create: `frontend/src/app/documents/document-edit-page.ts`, `document-edit-page.html`, `document-edit-page.spec.ts`
- Modify: `document-entry-api.ts` (+spec), `document.model.ts`, `documents-page.html` (+spec), `app.routes.ts` (+spec), `form-designer/fill-form.ts` (+spec)

**Interfaces:**
- Produces: `DocumentEntryApi.editForm(id: string): Promise<EditDocumentForm>` (`GET /documents/:id/edit`), `DocumentEntryApi.update(id: string, values: Record<string, unknown>): Promise<void>` (`PUT /documents/:id`, body `{ values }`); `EditDocumentForm` mirrors the backend type.
- Produces: `fillFormPatch(def: FormDefinition, form: FormGroup<Record<string, AbstractControl>>, values: Record<string, unknown>): void` in `fill-form.ts` — sets each control from a stored value (date-times converted to the local input format with the existing helper in `settings-utils.ts`; others as stored; unknown keys ignored), then marks the form pristine.
- Route: `documents/:id/edit`, lazy, no extra guard (the API decides).
- `DocumentItem` gains nothing; the list shows **Edit** (link to `/documents/:id/edit`, aria-label "Edit {type}") only when `typeName !== null`.

- [ ] **Step 1: Failing tests:** api spec (both calls hit the right URLs/bodies); `fillFormPatch` spec (text, number, datetime round-trips through `fillFormValues` unchanged, daterange); page spec: loads and shows "Edit {type}" heading with the values filled in; Save sends only `{ values }` of the fill form and goes back to `/documents` with the snackbar "Document saved"; a required field cleared blocks Save (no request); a 400 from the API shows "Could not save the document. Try again."; 404 on load shows "Document not found"; load error shows Try again; no file picker on the page; list spec: Edit link present for a typed document, absent for `typeName: null`; routes spec: `documents/:id/edit` exists and is lazy.
- [ ] **Step 2:** run (`cd frontend && npx ng test --no-watch --include "src/app/{documents,document-types/form-designer}/**/*.spec.ts" --include "src/app/app.routes.spec.ts"`). Expected: FAIL.
- [ ] **Step 3:** implement. The page mirrors `DocumentEntryPage` (state/LoadState, `dms-form-preview` with `users` and `lists`, `beforeunload` guard when dirty) without the file part and without hashing/upload.
- [ ] **Step 4:** same run, then `npx ng test --no-watch`. Expected: PASS. Commit `feat(frontend): edit the values of a saved document`.

### Task 4: Strings and full verification

**Files:** `frontend/src/locale/messages.source.json`, `messages.es.json`.

- [ ] **Step 1:** `cd frontend && npm run i18n:extract`; add Spanish for every new source id ("Edit" → "Editar", "Edit {type}" → "Editar {type}", "Document not found" → "Documento no encontrado", etc.), then `npx prettier --write src`.
- [ ] **Step 2:** run `npx ng test --no-watch`, `npx eslint src/app`, `npx ng build`; backend `npx vitest run` and e2e; `npx prettier --check src` in frontend. Expected: all green.
- [ ] **Step 3:** commit `feat(frontend): edit documents strings (en, es)`.
