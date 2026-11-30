# Document Types Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A per-client list of document types (`client_doc_type`). A client admin can add, edit, enable/disable and archive them from a "Document Types" menu entry.

**Architecture:** A new `document-types` feature on each side, copied from the Clients feature (repository + service + zod controller in the backend; API service + Material table page + form page in the frontend). Access is decided once by `UsersRepository.adminClientOf(userId)`. It returns the user's client id only for an active `admin` of an active client, and every query is limited to that client id.

**Tech Stack:** NestJS + pg + zod, Angular 22 + Material + Vitest, `backend/scripts/db-bootstrap.mjs`.

**Spec:** `docs/superpowers/specs/2026-11-30-document-types-design.md`

## Global Constraints

- Table name `client_doc_type`. Columns: `id uuid`, `client_id`, `name`, `document_type`, `enabled`, `created_at`, `updated_at`, `archived_at`, `archived_by`.
- `document_type` is one of `record_set` or `record`. Its labels are "Record Set" and "Record", **not translated** (no `i18n`/`$localize`).
- `name` is unique per client and not case-sensitive, counting only rows that are not archived. A duplicate answers 409.
- Nothing is deleted. The trash icon archives. Grants are `SELECT, INSERT, UPDATE` only.
- Only an active `admin` whose client is active gets access. Everyone else gets 403 from the API and is sent to `/` by the route guard.
- Conventional Commits, one commit per task, Husky hooks must pass, no `any`.

## Review Focus

1. An id from another client must answer 404, never touch the row. Tested in Task 2 (repository SQL includes `client_id = $n`) and Task 3.
2. Renaming a type to its own name with different case (`invoice` → `Invoice`) must succeed, not 409. Tested in Task 2.
3. An archived type's name can be used again. Tested in Task 2 (the unique index has `WHERE archived_at IS NULL`, checked in the bootstrap spec, Task 1).
4. A non-admin calling the API directly gets 403. Tested in Task 3.
5. An unknown `documentType` value or an empty name answers 400. Tested in Task 3.

---

### Task 1: Database table

**Files:**

- Modify: `backend/scripts/db-bootstrap.mjs` (append after the `documents` statements)
- Test: `backend/scripts/db-bootstrap.spec.mjs`

- [ ] **Step 1:** Add a spec asserting the statements contain `CREATE TABLE IF NOT EXISTS client_doc_type`, `CHECK (document_type IN ('record_set', 'record'))`, the unique index `client_doc_type_name_key ON client_doc_type (client_id, lower(name)) WHERE archived_at IS NULL`, and `GRANT SELECT, INSERT, UPDATE ON client_doc_type`, with no `DELETE`.
- [ ] **Step 2:** `cd backend && node --test scripts/db-bootstrap.spec.mjs` → FAIL.
- [ ] **Step 3:** Add the statements (SQL as in the spec doc).
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(backend): add the client_doc_type table to db:bootstrap`.

### Task 2: Repository and admin lookup

**Files:**

- Create: `backend/src/document-types/document-type.model.ts`, `document-types.repository.ts`, `document-types.repository.spec.ts`
- Modify: `backend/src/auth/users.repository.ts` (+ its spec)

**Interfaces (produces):**

```ts
export const DOCUMENT_TYPE_KINDS = ['record_set', 'record'] as const;
export type DocumentTypeKind = (typeof DOCUMENT_TYPE_KINDS)[number];
export interface DocumentType { id: string; name: string; documentType: DocumentTypeKind; enabled: boolean; createdAt: Date; updatedAt: Date; }
export type DocumentTypeInput = Pick<DocumentType, 'name' | 'documentType'>;
export type DocumentTypeSaveResult = { status: 'ok'; documentType: DocumentType } | { status: 'not-found' } | { status: 'taken' };

class DocumentTypesRepository {
  list(clientId: string): Promise<DocumentType[]>;              // not archived, ORDER BY lower(name), id
  create(clientId: string, input: DocumentTypeInput): Promise<DocumentTypeSaveResult>;
  update(clientId: string, id: string, input: DocumentTypeInput): Promise<DocumentTypeSaveResult>; // only rows not archived
  setEnabled(clientId: string, id: string, enabled: boolean): Promise<DocumentType | null>;
  archive(clientId: string, id: string, by: string): Promise<boolean>;   // sets archived_at = now(), archived_by
}
// UsersRepository
adminClientOf(userId: string): Promise<string | null>; // active, not archived user with an active 'admin' role and a client whose disabled_at IS NULL
```

- [ ] **Step 1:** Specs with a mocked pool, following `clients.repository.spec.ts`. Every query's SQL contains `client_id = $1` and `archived_at IS NULL`. A pg error `{code:'23505', constraint:'client_doc_type_name_key'}` becomes `{status:'taken'}`. No row means `not-found`/`null`/`false`. Rows are mapped to camelCase. For `adminClientOf`: SQL checks `role_key = 'admin'`, `revoked_at IS NULL`, `disabled_at IS NULL`, and returns `client_id` or null.
- [ ] **Step 2:** `cd backend && npx vitest run src/document-types src/auth/users.repository.spec.ts` → FAIL.
- [ ] **Step 3:** Implement (copy the `ClientsRepository` shape, including the nullable-db `pool` getter).
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(backend): document types repository and admin client lookup`.

### Task 3: Service, controller, module

**Files:**

- Create: `backend/src/document-types/document-types.service.ts`, `document-types.controller.ts`, `document-types.module.ts`, + specs
- Modify: `backend/src/app.module.ts` (import the module)

**Interfaces:** `DocumentTypesService` methods take `userId` first. Each one calls `adminClientOf(userId)` and throws `ForbiddenException` on null. `taken` → `ConflictException({ message: 'A document type with this name already exists', field: 'name' })`, `not-found`/`null`/`false` → `NotFoundException('Document type not found')`.

Routes (`@Controller('document-types')`, `JwtAuthGuard`, `@ApiExcludeController`): `GET /` → `DocumentType[]`; `POST /` (201); `PUT /:id`; `POST /:id/enable`, `POST /:id/disable` (200, return the type); `POST /:id/archive` (204). Body schema: `{ name: z.string().trim().min(1).max(255), documentType: z.enum(DOCUMENT_TYPE_KINDS) }` via `parseBody`. A non-uuid `:id` → 404.

- [ ] **Step 1:** Service spec: 403 for a non-admin, 409 on taken, 404 on missing, and the client id passes through to the repository. Controller spec: 400 for `documentType: 'folder'` and for an empty name, 404 for `:id = 'nope'`.
- [ ] **Step 2:** `npx vitest run src/document-types` → FAIL.
- [ ] **Step 3:** Implement and register in `app.module.ts`.
- [ ] **Step 4:** `npm run test && npm run lint && npx tsc --noEmit -p tsconfig.json` → all pass.
- [ ] **Step 5:** Commit `feat(backend): document types API for client admins`.

### Task 4: `canManageDocTypes` in the profile

**Files:** Modify `backend/src/auth/auth.model.ts`, `auth.service.ts` (+ spec), `frontend/src/app/auth/auth.model.ts` (+ any spec fixtures with `canUpload`).

- [ ] **Step 1:** In the auth service spec, `profile()` returns `canManageDocTypes: true` when `adminClientOf` gives an id, and `false` when it gives null.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Add it to `Profile` and the `Promise.all`. **Step 4:** Backend and frontend tests → PASS.
- [ ] **Step 5:** Commit `feat(auth): tell the frontend who may manage document types`.

### Task 5: Frontend list page, route, guard, menu

**Files:**

- Create: `frontend/src/app/document-types/document-type.model.ts`, `document-types-api.ts` (+spec), `document-types-page.ts/.html` (+spec), `archive-document-type-dialog.ts/.html`, `document-type-label.ts` (`documentTypeLabel(kind): string` → `'Record Set' | 'Record'`)
- Modify: `app.routes.ts` (lazy `document-types` with children `''`, `new`, `:id/edit`, `canMatch: [docTypesGuard]`), `auth/auth.guard.ts` (`docTypesGuard`, same shape as `uploadGuard` using `canManageDocTypes`), `shell/side-menu.ts/.html` + `shell/shell.ts` (`canManageDocTypes` input, entry "Document Types" with icon `category`, after Documents)

**API (`DocumentTypesApi`, `@Service()`):** `list()`, `get(id)` (from the list, no single-item endpoint), `create(input)`, `update(id, input)`, `setEnabled(id, enabled)`, `archive(id)`.

- [ ] **Step 1:** Specs. The page shows columns Name, Type ("Record Set"/"Record"), Status, actions (Edit link, enable/disable toggle, archive). Archive opens the dialog and removes the row only after confirmation. The menu entry shows only with `canManageDocTypes`. The guard redirects to `/` when false.
- [ ] **Step 2:** `cd frontend && npx vitest run src/app/document-types src/app/shell src/app/auth` (or `npm run test`) → FAIL.
- [ ] **Step 3:** Implement, copying `clients-page` and `archive-user-dialog` (dialog text: "Archive {{name}}?" / "It will disappear from this list. Its history is kept.").
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(frontend): document types list for client admins`.

### Task 6: Frontend add/edit form

**Files:** Create `frontend/src/app/document-types/document-type-form-page.ts/.html` (+spec).

Reactive Forms, matching `client-form-page` (same look and error handling): `name` (required, max 255) and `documentType` (mat-select with the two untranslated labels, required, default `record`). A 409 shows "A document type with this name already exists" on the name field. Saving goes back to `/document-types`.

- [ ] **Step 1:** Spec: create posts `{name, documentType}`, edit pre-fills from `get(id)` and puts, 409 shows the error, and an empty name doesn't submit.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat(frontend): add and edit document types`.

### Task 7: Spanish translations and full checks

- [ ] **Step 1:** `cd frontend && npm run extract-i18n` (or the script `frontend/README.md` names), then add the Spanish targets (Tipos de documento, Agregar tipo de documento, Archivar, etc.) to the `es` file. "Record Set"/"Record" are not in the catalog.
- [ ] **Step 2:** Both apps: `npm run test`, `npm run lint`, `npx knip`, `npx prettier --check .`, and the frontend `npm run build` → all pass.
- [ ] **Step 3:** Update `TODO.md` (built, needs `db:bootstrap` before merge) and commit `feat(frontend): Spanish texts for document types`.
