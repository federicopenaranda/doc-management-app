# Custom lists Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A client's admin keeps named lists of items (name + optional code) under "Custom fields", and uses them in the form designer through a new "Custom list" field type.

**Architecture:** Two new tables (`client_custom_list`, `client_custom_list_item`) created by `db-bootstrap.mjs`. A new NestJS `custom-lists` feature (admin-only, same layering as `document-types`). A form field `list` stores `settings.listId`; a document stores the chosen **item id**. The backend checks the item on create, like the `user` field.

**Tech Stack:** NestJS + zod + pg (backend, Vitest); Angular signals + Material + Vitest/Testing Library (frontend).

**Spec:** `docs/superpowers/specs/2026-12-09-custom-lists-design.md`

## Global Constraints

- TDD: failing test first, run it red, then implement. One commit per task, Conventional Commits, each message ends with the attribution lines the session gives. No PR, no merge until the owner asks.
- No `any`; shared types in `<feature>.model.ts` (singular), imported with `import type`. Angular: standalone, no `standalone: true`, no explicit OnPush, templates over 5 lines in their own `.html`, `$localize`/`i18n` for every text.
- Schema changes are idempotent statements in `backend/scripts/db-bootstrap.mjs`. The backend identity gets `SELECT, INSERT, UPDATE` only (no DELETE: archive).
- Names trimmed, 1–120 characters; code trimmed, at most 40, blank means `null`. Uniqueness is case-insensitive among non-archived rows.
- Only an active admin of an active client (`UsersRepository.adminClientOf`) manages lists. Anything of another client is a 404.
- Run before every commit: `npx prettier --write` on touched files; backend `npx vitest run`; frontend `npx ng test --no-watch`.
- Frontend tests run with `ng test`, not bare vitest.

## Review Focus

1. A document value naming an item of another client's list, an archived item, or an item of a different list than the field's → `invalid` (Task 5).
2. Same name in different case/with spaces ("Acme" vs " acme ") in one list, and the same code twice → 409 with the field (Task 3).
3. Renaming or archiving an item or list never touches saved documents (they store ids); an archived item is no longer offered or accepted for new documents (Tasks 2, 5).
4. A field whose list was archived (or never chosen): the draft still saves, Publish is refused with `list-unavailable` / `no-list` (Task 4).
5. A list with no items used in a field: the form still renders (empty select) and a required one cannot be saved, with no crash (Task 8).

---

## File Structure

Backend (`backend/src/custom-lists/`): `custom-list.model.ts` (types), `custom-lists.repository.ts` (SQL), `custom-lists.service.ts` (admin rule, 404/409), `custom-lists.controller.ts` (routes + zod), `custom-lists.module.ts` (exports the repository). Touched: `scripts/db-bootstrap.mjs`, `app.module.ts`, `document-types/document-types.module.ts`, `document-types/forms/{form.model,form-definition,forms.service}.ts`, `documents/{document-entry.service,document.model,documents.module}.ts`.

Frontend (`frontend/src/app/custom-lists/`): `custom-list.model.ts`, `custom-lists-api.ts`, `custom-lists-page.{ts,html}`, `custom-list-items-page.{ts,html}`, one small name/code dialog `custom-list-dialog.{ts,html}`. Touched: `app.routes.ts`, `shell/side-menu.html`, designer files (`form.model.ts`, `form-rules.ts`, `field-type-info.ts`, `settings-utils.ts`, `type-settings.ts`, new `list-settings.html`, `field-settings.{ts,html}`, `form-preview.{ts,html}`), `documents/{document.model.ts,document-entry-page.html}`, locale files.

---

### Task 1: Tables

**Files:** Modify `backend/scripts/db-bootstrap.mjs`; Test `backend/scripts/db-bootstrap.spec.mjs`.

**Interfaces:** Produces tables `client_custom_list(id, client_id, name, created_at, updated_at, created_by, updated_by, archived_at, archived_by)` and `client_custom_list_item(id, list_id, name, code, created_at, updated_at, created_by, updated_by, archived_at, archived_by)`; unique indexes `client_custom_list_name_key`, `client_custom_list_item_name_key`, `client_custom_list_item_code_key`.

- [ ] **Step 1: Failing tests** in a new `describe('custom lists', …)` inside `bootstrapStatements`' describe: the list table `CREATE TABLE IF NOT EXISTS client_custom_list` has `client_id uuid NOT NULL REFERENCES clients(id)` and `name text NOT NULL`; the item table has `list_id uuid NOT NULL REFERENCES client_custom_list(id)` and `code text` (nullable); the three unique indexes are partial `WHERE archived_at IS NULL` on `(client_id, lower(name))`, `(list_id, lower(name))` and `(list_id, lower(code)) … AND code IS NOT NULL`; `GRANT SELECT, INSERT, UPDATE ON client_custom_list TO "<iamUser>"` and the same for the item table; no statement contains `DELETE`.
- [ ] **Step 2:** Run `cd backend && npx vitest run scripts/db-bootstrap.spec.mjs` → FAIL.
- [ ] **Step 3: Implement** the statements, appended after the `documents_client_sha256_key` statement, with a one-line comment (archived, never deleted).
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5: Commit** `feat(backend): tables for client custom lists and their items`.
- [ ] **Step 6: Apply to sandbox (owner asked me to run it).** Needs `DB_ADMIN_PASSWORD` in the environment, `gcloud auth application-default login`, and Cloud SQL running. If the password is not available, stop and ask the owner for it; never print or store it. Command (values in `infrastructure/README.md`): `cd backend && npm run db:bootstrap -- --instance <project>:<region>:<instance> --iam-user <backend-run SA email without .gserviceaccount.com>`. Expected last line: `db:bootstrap ok: N statements ran`.

### Task 2: Repository and model

**Files:** Create `backend/src/custom-lists/custom-list.model.ts`, `custom-lists.repository.ts`; Test `custom-lists.repository.spec.ts` (copy the fake-pool style of `document-types.repository.spec.ts`).

**Interfaces:** Produces (model): `CustomList {id; name; itemCount: number; createdAt: Date; updatedAt: Date; createdByName: string|null; updatedByName: string|null}`, `CustomListItem {id; name; code: string|null; createdAt: Date; updatedAt: Date}`, `CustomListInput {name: string}`, `CustomListItemInput {name: string; code: string|null}`, `CustomListSaveResult = {status:'ok'; list: CustomList} | {status:'taken'} | {status:'not-found'}`, `CustomListItemSaveResult = {status:'ok'; item: CustomListItem} | {status:'name-taken'} | {status:'code-taken'} | {status:'not-found'}`, `ListChoice {id: string; name: string; code: string|null}`.
Repository `CustomListsRepository` (constructor `@Inject(DatabaseService) db | null`, like `DocumentTypesRepository`): `list(clientId): Promise<CustomList[]>`; `create(clientId, input, by): Promise<CustomListSaveResult>`; `update(clientId, id, input, by)`; `archive(clientId, id, by): Promise<boolean>`; `items(clientId, listId): Promise<CustomListItem[] | null>` (null = no such list of the client); `createItem(clientId, listId, input, by): Promise<CustomListItemSaveResult>`; `updateItem(clientId, listId, itemId, input, by)`; `archiveItem(clientId, listId, itemId, by): Promise<boolean>`; `activeListIds(clientId, ids: string[]): Promise<string[]>`; `activeChoices(clientId, listIds: string[]): Promise<Record<string, ListChoice[]>>`.

- [ ] **Step 1: Failing tests**, one per behavior, asserting SQL fragments and params: `list` filters `client_id = $1 AND archived_at IS NULL`, orders by `lower(name)`, counts only non-archived items; `create`/`update` map a `23505` with constraint `client_custom_list_name_key` to `{status:'taken'}` and an empty result to `not-found`; item writes join through the list so they are limited to the client (`list_id = $2 AND … client_id = $1`), map `…_item_name_key` → `name-taken` and `…_item_code_key` → `code-taken`; `items` returns `null` for a list of another client and rows ordered by `lower(name)` otherwise; `archive*` set `archived_at = now(), archived_by` and return false when no row; `activeListIds` returns only ids that are non-archived and of the client; `activeChoices` returns active items grouped by list id, `{}` for an empty `listIds` **without querying**.
- [ ] **Step 2:** `npx vitest run src/custom-lists` → FAIL.
- [ ] **Step 3: Implement** following `document-types.repository.ts` (CTE `writeThen` pattern for returning rows with names; `personName` for created/updated by).
- [ ] **Step 4:** PASS. **Step 5: Commit** `feat(backend): custom list repository`.

### Task 3: Service, controller, module

**Files:** Create `custom-lists.service.ts`, `custom-lists.controller.ts`, `custom-lists.module.ts`; Modify `backend/src/app.module.ts`; Test `custom-lists.service.spec.ts`, `custom-lists.controller.spec.ts` (style of the `document-types` specs).

**Interfaces:** Consumes Task 2's repository. Produces `CustomListsService` with the repository's methods minus the `clientId` argument, each taking `userId` first (`list(userId)`, `create(userId, input)`, `items(userId, listId)`, `createItem(userId, listId, input)`, …); a non-admin gets `ForbiddenException`, `not-found`/null/false → `NotFoundException('Custom list not found')`, `taken`/`name-taken`/`code-taken` → `ConflictException({ message, field: 'name' | 'code' })`. Controller `@Controller('custom-lists')` with `GET /`, `POST /` (201), `PUT /:id`, `POST /:id/archive` (204), `GET /:id/items`, `POST /:id/items` (201), `PUT /:id/items/:itemId`, `POST /:id/items/:itemId/archive` (204). zod: `listSchema = z.strictObject({ name: z.string().trim().min(1).max(120) })`; `itemSchema = z.strictObject({ name: …same, code: z.string().trim().max(40).nullable().transform(c => c || null) })`; ids validated with `z.uuid()` → 404 when not an id. `CustomListsModule` imports `AuthModule`, `DatabaseModule`, exports `CustomListsRepository`.

- [ ] **Step 1: Failing tests:** service — non-admin → 403 for every method; each conflict maps to the 409 body with its `field`; unknown list → 404; blank code becomes `null` (controller spec: `code: '  '` reaches the service as `null`; unknown key in the body → 400; `name: '   '` → 400; a non-uuid id → 404).
- [ ] **Step 2:** red. **Step 3:** implement; register `CustomListsModule` in `app.module.ts`. **Step 4:** green. **Step 5: Commit** `feat(backend): custom lists API for client admins`.

### Task 4: The `list` field type in the form rules

**Files:** Modify `backend/src/document-types/forms/form.model.ts`, `form-definition.ts`, `forms.service.ts`, `document-types.module.ts`; Test `form-definition.spec.ts`, `forms.service.spec.ts` (and `forms.controller` e2e only if it enumerates types).

**Interfaces:** Consumes `CustomListsRepository.activeListIds`. Produces: `'list'` in `FIELD_TYPES` (now 26); `FormProblemCode` gains `'no-list' | 'list-unavailable'`; `export function listProblems(def: FormDefinition, available: ReadonlySet<string>): FormProblem[]`; schema `valueField('list', z.strictObject({ listId: z.uuid().nullable() }), z.null())`; `valueIsValid` for `list`: a uuid string. `publishProblems` adds `no-list` when `listId` is null (message "The field has no list"). `FormsService` gets `CustomListsRepository` injected, `access()` now returns the `clientId`, and `publish` adds `listProblems(draft.definition, new Set(await customLists.activeListIds(clientId, listIdsOf(draft.definition))))` to its problems; `saveDraft` does **not** check lists.

- [ ] **Step 1: Failing tests:** add `list: { listId: null }` to the shared `SETTINGS` table in `form-definition.spec.ts` (and `LIST_ID = '3f2b8c1e-5d4a-4b7e-9c1d-2a6e8f0b1c3d'`); schema accepts a `list` field with a uuid or null `listId`, rejects a non-uuid `listId`, rejects a non-null default; `publishProblems` reports `no-list` with `listId: null` and nothing with a uuid; `valueIsValid(list, 'ana')` false, uuid true; `listProblems` returns `list-unavailable` for a field whose id is not in the set and `[]` when it is; service: `publish` answers 409 with errorCode `list-unavailable` when `activeListIds` omits the field's list, while `saveDraft` with the same definition succeeds.
- [ ] **Step 2:** red. **Step 3:** implement; `DocumentTypesModule` imports `CustomListsModule`. **Step 4:** green (whole backend suite, the `FIELD_TYPES` comment count updated). **Step 5: Commit** `feat(backend): list field type; publish needs an available list`.

### Task 5: Filling in a list field

**Files:** Modify `backend/src/documents/document-entry.service.ts`, `document.model.ts`, `documents.module.ts`; Test `document-entry.service.spec.ts`.

**Interfaces:** Consumes `CustomListsRepository.activeChoices(clientId, listIds)`. Produces `NewDocumentForm.lists: Record<string, ListChoice[]>` (keyed by list id; `{}` when the form has no `list` field; import `ListChoice` with `import type` from the custom-lists model). `create` rejects, with `errorCode: 'invalid'` and `field: <key>`, any `list` value that is not the id of an active item in `lists[field.settings.listId]` of the document's client (reuse the structure of `addUserProblems`).

- [ ] **Step 1: Failing tests** (extend the `withUserField` style fixture with a `list` field `{key: 'supplier', settings: {listId: LIST_ID}}`): `newForm` returns `lists` from `activeChoices('c1', [LIST_ID])`, and `{}` without querying when the form has no list field; `create` accepts an id from that list; rejects an id not in it (another client's, archived, or from another list) as `invalid` on `supplier` and saves nothing; a missing optional value is fine; a required one answers `required`.
- [ ] **Step 2:** red. **Step 3:** implement; `DocumentsModule` imports `CustomListsModule`. **Step 4:** green. **Step 5: Commit** `feat(backend): documents take only active items of the field's list`.

### Task 6: Frontend API and the lists page

**Files:** Create `frontend/src/app/custom-lists/custom-list.model.ts`, `custom-lists-api.ts`, `custom-lists-page.ts` + `.html`, `custom-list-dialog.ts` + `.html`; Test `custom-lists-api.spec.ts`, `custom-lists-page.spec.ts` (copy the structure of `document-types-api.spec.ts` / `document-types-page.spec.ts`).

**Interfaces:** Produces models `CustomList`, `CustomListItem`, `CustomListInput`, `CustomListItemInput` (same fields as the backend, dates as `string`). `@Service() CustomListsApi` (`inject(HttpClient)`, `API_URL`): `list(): Promise<CustomList[]>`, `create(input)`, `update(id, input)`, `archive(id): Promise<void>`, `items(listId): Promise<CustomListItem[]>`, `createItem(listId, input)`, `updateItem(listId, itemId, input)`, `archiveItem(listId, itemId): Promise<void>` over the routes of Task 3; writes reject with the `HttpErrorResponse` (409 body has `field`). `CustomListDialog` (MatDialog) asks for a name (and a code when `withCode` is true) and returns the input or `undefined`; it shows the 409 message under the right field. `CustomListsPage` (`dms-custom-lists-page`): table name / items / created by / actions (edit, items link `routerLink` to `/document-types/custom-fields/:id`, archive with the existing confirm dialog), "Add custom field" button, `LoadState`, empty state text "No custom fields yet".

- [ ] **Step 1: Failing tests:** API — each method's verb, URL and body; page — lists the rows, shows the empty state, create via dialog adds a row, a 409 keeps the dialog open with the name error, archive asks for confirmation and removes the row, load error shows "Try again".
- [ ] **Step 2:** `cd frontend && npx ng test --no-watch --include "src/app/custom-lists/*.spec.ts"` → FAIL. **Step 3:** implement. **Step 4:** PASS. **Step 5: Commit** `feat(frontend): custom fields list page`.

### Task 7: Items page, routes and menu

**Files:** Create `custom-list-items-page.ts` + `.html`; Modify `frontend/src/app/app.routes.ts`, `shell/side-menu.html`; Test `custom-list-items-page.spec.ts`, `shell/side-menu.spec.ts`, `app.routes.spec.ts`.

**Interfaces:** Consumes Task 6's `CustomListsApi` and `CustomListDialog` (`withCode: true`). Routes under `document-types` (children, before `:id/...`): `custom-fields` → `CustomListsPage`, `custom-fields/:id` → `CustomListItemsPage`, both `canMatch: [docTypesGuard]`. Menu: a link "Custom fields" (`routerLink="/document-types/custom-fields"`, icon `tune`), indented under "Document Types", shown only when `canManageDocTypes()`.

- [ ] **Step 1: Failing tests:** items page — shows the list name and items (name, code), add / edit / archive an item, a code conflict shows the error on the code field, empty state; side menu — the entry exists only for a client admin (not for an editor or site admin) with the right href; routes — the two paths exist, are lazy, and use `docTypesGuard` (assert on the route config, like the existing routes spec).
- [ ] **Step 2:** red. **Step 3:** implement. **Step 4:** green. **Step 5: Commit** `feat(frontend): custom field items page, routes and menu entry`.

### Task 8: Designer, preview and add-document

**Files:** Modify `frontend/src/app/document-types/form-designer/{form.model,form-rules,field-type-info,settings-utils,type-settings,field-settings,form-preview}.ts|html`, create `list-settings.html`; Modify `frontend/src/app/documents/{document.model.ts,document-entry-page.html}`; Test the matching specs (`form-rules.spec.ts`, `field-settings.spec.ts`, `form-preview.spec.ts`, `document-entry-page.spec.ts`).

**Interfaces:** Consumes `CustomListsApi.list()` (Task 6) and the backend `lists` of Task 5. Produces: `FieldType` gains `'list'`; `FormProblemCode` gains `'no-list' | 'list-unavailable'` (texts in `settings-utils.ts`: "Choose a list" / "The list is no longer available"); `valueIsValid` for `list` (uuid string) and `DEFAULT_SETTINGS.list = () => ({ listId: null })`, `publishProblems` adds `no-list`; `FIELD_TYPE_INFO` entry `{type:'list', label:'Custom list', icon:'list_alt', group:'lists'}`; `ListSettings` (`dms-list-settings`, in `type-settings.ts`) shows a select of `CustomListsApi.list()` bound to `settings.listId` (while loading shows nothing selectable; on error a retry text); no default value input for `list` (like `user`); `NewDocumentForm.lists: Record<string, {id: string; name: string; code: string | null}[]>`; `FormPreview` gets `lists = input<Record<string, ListChoice[]>>({})` and draws `list` with the shared select template, label `name` (plus ` (code)` when there is one); the add-document page passes `[lists]="loaded.lists"`. The designer preview passes none (select empty and disabled).

- [ ] **Step 1: Failing tests:** rules — same `list` cases as the backend spec (mirrors Task 4, including the shared `SETTINGS` table); settings — choosing a list stores `listId`, no default input; preview — a `list` field offers the given items and stores the item id, an empty list renders an empty select without error, a required empty field shows "This field is required" after touch; page — `lists` from the API reach the preview.
- [ ] **Step 2:** red. **Step 3:** implement. **Step 4:** green. **Step 5: Commit** `feat(frontend): custom list field in the designer and the add-document page`.

### Task 9: Strings and full verification

**Files:** Modify `frontend/src/locale/messages.source.json`, `messages.es.json`.

- [ ] **Step 1:** `cd frontend && npm run i18n:extract`, then add Spanish for every new id (suggested: "Custom fields" → "Campos personalizados", "Custom list" → "Lista personalizada"). Delete any stray `messages.xlf` the extractor may create.
- [ ] **Step 2:** `npx prettier --write src`; `npx ng test --no-watch` (all pass); `npx eslint src/app`; `npx ng build`; `cd ../backend && npx vitest run && npx vitest run --config vitest.config.e2e.ts`; `npx prettier --check .` at the repo root for the new docs.
- [ ] **Step 3:** Commit `feat(frontend): custom fields strings (en, es)`.
- [ ] **Step 4:** Report to the owner what was and was not checked (browser check, `db:bootstrap` status) and wait for "merge" before pushing a PR.
