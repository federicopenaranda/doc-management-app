# Form Designer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A per-document-type form designer with Draft + Publish. Each version is one JSON row in `client_doc_type_form`.

**Architecture:** In the backend, a `forms` feature under `backend/src/document-types/forms/` holds a pure zod definition schema plus
problem checkers, a repository over `client_doc_type_form`, and a service/controller nested at `/document-types/:id/form`. In the
frontend, `frontend/src/app/document-types/form-designer/` holds a signal store (definition, selection, autosave), small presentational
components (top bar, canvas, field card, field panel, settings panel, preview), CDK drag-drop, and a frontend copy of the rules checked
against the same test cases.

**Tech Stack:** NestJS + pg + zod 4; Angular 22 (signals, standalone, OnPush default), Material, `@angular/cdk/drag-drop`, Vitest +
Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-30-form-designer-design.md`

## Global Constraints

- Access: `UsersRepository.adminClientOf(userId)`, otherwise 403. A type of another client or an archived type answers 404. A disabled type is allowed.
- No DELETE grants. The draft is overwritten with UPDATE, and published rows are never updated after publish.
- The definition JSON follows the spec exactly (`schemaVersion: 1`, `tabs[].fields[]`, `conditions: []`, the 19 `type` names, the settings table, the limits 20 tabs / 200 fields / 200 options / label 255 / help 1000).
- Formats: `datetime` is UTC ISO with `Z`. `phone` matches `^[0-9+\-(). ]{6,20}$` with at least 6 digits. `url` is http(s) only. `date` is `YYYY-MM-DD`, `time` is `HH:mm`. `money` has 2 decimals and an ISO 4217 currency (3 uppercase letters).
- Keys and option values: lowercase ASCII `[a-z0-9_]`, accents stripped, starting with a letter, suffix `_2`, `_3`… when taken. Published ones never change and are never reused.
- Every UI text goes through i18n, with Spanish added. The type labels in the panel are translated (they are not RiC terms).
- One commit for the whole delivery, squashed at the end (the owner asked for a single commit last time). Work commits use `wip:`.

## Review Focus

1. A stale page (old `baseUpdatedAt`) after someone else published must get 409 and must not create a draft. Tested in Task 3.
2. Renaming a published field's label must keep its key. Changing the key by hand-editing the JSON must give 409. Tested in Tasks 2 and 5.
3. Moving a field between tabs must keep its `id`, `key` and settings. Tested in Task 6.
4. A default value that breaks its own field's rules (for example a default 5 with max 3, or a select default not in its options) blocks Publish, in both copies. Tested in Tasks 2 and 5.
5. A keyboard-only user can add, select, reorder (move up/down buttons) and remove fields. Tested in Task 7.

---

### Task 1: Table

**Files:** Modify `backend/scripts/db-bootstrap.mjs` and its spec.

- [ ] Spec: `CREATE TABLE IF NOT EXISTS client_doc_type_form` with the spec's columns and `CHECK ((status = 'draft') = (version IS NULL))`,
      `CREATE UNIQUE INDEX IF NOT EXISTS client_doc_type_form_draft_key ON client_doc_type_form (client_doc_type_id) WHERE status = 'draft'`,
      `CREATE UNIQUE INDEX IF NOT EXISTS client_doc_type_form_version_key ON client_doc_type_form (client_doc_type_id, version) WHERE version IS NOT NULL`,
      `GRANT SELECT, INSERT, UPDATE`, no DELETE, created after `client_doc_type`. Run → FAIL. Implement → PASS. `wip:` commit.

### Task 2: Definition schema and problem checkers (backend, pure)

**Files:** Create `backend/src/document-types/forms/form.model.ts`, `form-definition.ts` and `form-definition.spec.ts`.

**Produces:**

```ts
// form.model.ts
export const FIELD_TYPES = [
  "boolean",
  "integer",
  "decimal",
  "money",
  "text",
  "textarea",
  "email",
  "url",
  "phone",
  "date",
  "time",
  "datetime",
  "daterange",
  "select",
  "radio",
  "multiselect",
  "checkboxes",
  "file",
  "heading",
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
export interface FormDefinition {
  schemaVersion: 1;
  tabs: FormTab[];
  conditions: unknown[];
} // conditions must be [] for now
export interface FormTab {
  id: string;
  label: string;
  fields: FormField[];
}
export interface FormField {
  id: string;
  key: string | null;
  type: FieldType;
  label: string;
  helpText: string | null;
  required: boolean;
  default: unknown;
  applyToCreated: boolean;
  settings: Record<string, unknown>;
}
export interface FormProblem {
  tabId?: string;
  fieldId?: string;
  code: string;
  message: string;
}
export interface Form {
  id: string;
  version: number | null;
  status: "draft" | "published";
  definition: FormDefinition;
  updatedAt: Date;
  updatedByName: string | null;
  publishedAt: Date | null;
  publishedByName: string | null;
}
// form-definition.ts
export const definitionSchema: z.ZodType<FormDefinition>; // structure only: shapes, limits, settings per type, formats
export function publishProblems(def: FormDefinition): FormProblem[]; // the spec's Publish blockers
export function historyProblems(
  def: FormDefinition,
  published: FormDefinition[],
): FormProblem[]; // changed/reused keys and option values
```

`code`s used by the frontend: `label-empty`, `tab-label-empty`, `no-fields`, `no-options`, `duplicate-option`, `min-max`, `bad-default`,
`no-currency`, `duplicate-key`, `key-changed`, `key-reused`, `option-value-changed`, `option-value-reused`.

- [ ] Specs (one `describe` per area, using a `field(type, over)` builder):
  - The structure is accepted for every type, and rejected for an unknown type, extra properties, 21 tabs, a 256-character label, `conditions` that is not empty, a `heading` with a key, a bad phone or url format in a default, or money `currency: 'usd'`.
  - Every blocker `code` fires on a minimal case, and a valid form has none. Includes defaults: an integer default above max, a select default not in its options, a daterange default with `from > to`, a multiselect default with more items than `maxSelected`.
  - `historyProblems`: a renamed label with the same `id` → none. The same `id` with a different key → `key-changed`. A new `id` with a key published before for another id → `key-reused`. The same for option values within a field. A removed field → none.
- [ ] `cd backend && npx vitest run src/document-types/forms` → FAIL. Implement → PASS. `wip:` commit.

### Task 3: Repository

**Files:** Create `backend/src/document-types/forms/forms.repository.ts` and its spec. Modify `document-types.repository.ts` by adding
`exists(clientId, id): Promise<boolean>` (not archived).

**Produces:**

```ts
class FormsRepository {
  draft(typeId: string): Promise<Form | null>;
  latestPublished(typeId: string): Promise<Form | null>;
  publishedDefinitions(typeId: string): Promise<FormDefinition[]>;
  versions(
    typeId: string,
  ): Promise<
    { version: number; publishedAt: Date; publishedByName: string | null }[]
  >;
  /** Inserts the draft when none exists, else updates it only if updated_at = base. 'stale' when the check fails or a draft appeared meanwhile (unique index). */
  saveDraft(
    typeId: string,
    def: FormDefinition,
    base: Date | null,
    by: string,
  ): Promise<{ status: "ok"; form: Form } | { status: "stale" }>;
  /** Draft → published with version = coalesce(max,0)+1 in one statement; 'none' when no draft, 'stale' on a version-index conflict. */
  publish(
    typeId: string,
    by: string,
  ): Promise<
    { status: "ok"; form: Form } | { status: "none" } | { status: "stale" }
  >;
}
```

The names come from the same `coalesce(nullif(trim(first || ' ' || last), ''), email)` join used in `document-types.repository.ts`. Move that helper into a shared `person-name.ts` in `document-types/` and use it in both.

- [ ] Specs with a mocked pool, following `document-types.repository.spec.ts`: the SQL includes `updated_at = $n` for the stale check, a `23505` error on the draft or version index → `stale`, publish SQL computes `max(version)`, and rows map to `Form`.
- [ ] Run → FAIL → implement → PASS. `wip:` commit.

### Task 4: Service, controller, module

**Files:** Create `forms.service.ts`, `forms.controller.ts` and their specs. Register them in `DocumentTypesModule`.

- Routes on `@Controller('document-types/:id/form')`:
  - `GET` → `{ draft, published, usedKeys }`
  - `PUT draft` with body `{ definition, baseUpdatedAt: string | null }` (`z.strictObject`, `baseUpdatedAt` ISO or null) → draft
  - `POST publish` (200) → the version
  - `GET versions`
- Service order: check access (403), `exists` (404), parse (400 via `parseBody`), `historyProblems` (409 `{ message, problems }`), base check. The base must equal `draft.updatedAt` when there is a draft, else `latestPublished.updatedAt`, else null; otherwise 409 `changed-elsewhere`. Then save.
- Publish: `none` → 404, then `publishProblems` + `historyProblems` on the draft → 409 with problems, then `stale` → 409 `changed-elsewhere`.

- [ ] Service spec covers each status code path above. Controller spec covers a bad uuid (404) and a bad body (400). Run → FAIL → implement → PASS. Run the whole backend suite + lint + `tsc` (baseline: 2 known errors in `http-exception.filter.spec.ts`). `wip:` commit.

### Task 5: Frontend model, rules copy, API

**Files:** Create `frontend/src/app/document-types/form-designer/form.model.ts` (same types as the backend; dates are strings),
`form-rules.ts` (+spec), `forms-api.ts` (+spec).

**Produces:**

```ts
export function keyFromLabel(label: string, taken: ReadonlySet<string>): string; // spec's key rule
export function newField(
  type: FieldType,
  taken: ReadonlySet<string>,
  label: string,
): FormField; // defaults per type (text maxLength 255, decimal decimals 2, file maxSizeMb 10 / maxFiles 1 / accept ['any'], select-likes one option "Option 1")
export function publishProblems(def: FormDefinition): FormProblem[]; // same codes as the backend
class FormsApi {
  get(typeId);
  saveDraft(typeId, def, baseUpdatedAt);
  publish(typeId);
}
```

- [ ] The `form-rules.spec.ts` blocker cases use the **same table of cases** as Task 2 (copy the `it.each` rows). `keyFromLabel('Número de factura', ∅) === 'numero_de_factura'`, `'1st'` → `'f_1st'`, a taken key → `_2`. Run → FAIL → implement → PASS. `wip:` commit.

### Task 6: Designer store

**Files:** Create `form-designer/form-designer.store.ts` (+spec): a component-level `@Injectable()`, not root.

**Produces (signals and methods):** `state: 'loading'|'ready'|'error'|'not-found'`, `definition`, `currentTabId`, `selectedFieldId`,
`saveState: 'saved'|'saving'|'error'|'conflict'`, `publishedVersion`, `problems = computed(publishProblems)`, `isNew(fieldId)` (not in
the latest published version), `load(typeId)`, `addField(type, tabId, index?)`, `updateField(id, patch)`, `removeField(id)`,
`moveField(id, toTabId, toIndex)`, `addTab()`, `renameTab(id, label)`, `removeTab(id)` (refused when it is the last one), `moveTab(from, to)`,
`select(id)`, `publish()`. Every change schedules an autosave after 800 ms (injectable `SAVE_DELAY` token, 0 in tests). Only one save
runs at a time, and one more is queued if something changed during it. A 409 `changed-elsewhere` sets `conflict` and stops saving.

- [ ] Specs: moving between tabs keeps the field object. Removing the last tab is refused. Two quick changes → one save. A change during a save → exactly one more. A 409 → `conflict` and no more saves. Load with no draft and no published version → one tab "General". Run → FAIL → implement → PASS. `wip:` commit.

### Task 7: Designer page: top bar, canvas, field panel

**Files:** Create `form-designer-page.ts/.html`, `form-top-bar.ts/.html`, `form-canvas.ts/.html`, `field-panel.ts/.html`,
`field-type-label.ts` (translated names and Material icons per type), with specs for the page and the canvas.
Modify `app.routes.ts` (`document-types/:id/form` under the guarded group, lazy) and `document-types-page.html/.ts` (a **Design form**
icon `design_services`, aria "Design form for <name>").

- CDK: the field panel is a `cdkDropList` connected to the canvas lists, with `cdkDropListSortingDisabled` and the copy pattern. Each
  tab's field list is a `cdkDropList`. Tab titles are drop targets that move a field to that tab. Each field card also has **Move up / Move down** icon buttons (keyboard path), and each panel entry can be clicked to add it to the end of the current tab.
- The top bar shows the status text from the spec, the save state, Preview and Publish (disabled when `problems().length`).
- [ ] Page and canvas specs with Testing Library: clicking a panel entry adds a card and selects it, Move down reorders, the problem count shows on the Publish button, the conflict state shows "Reload". (Drag gestures are not unit-tested; the store's `moveField` is.) Run → FAIL → implement → PASS. `wip:` commit.

### Task 8: Settings panel

**Files:** Create `field-settings.ts/.html` (the common part + Remove + Apply to created records + removed/type-change warnings) and one
small component per family: `number-settings`, `text-settings`, `date-settings`, `options-settings` (add, rename, reorder, remove, min/max
selected), `money-settings`, `file-settings`, `heading-settings`. Each has a spec for its own inputs.

- Inputs write through `store.updateField`. The default value input uses the field's own input kind. A problem for the selected field shows under its input.
- [ ] Specs: editing a label keeps the key, adding options updates select defaults, "Apply to created records" shows only when `isNew`, and Remove asks for confirmation. Run → FAIL → implement → PASS. `wip:` commit.

### Task 9: Preview and Publish

**Files:** Create `form-preview.ts/.html` (renders tabs and disabled inputs per type, ⓘ with `matTooltip` holding `helpText`), and `publish-dialog.ts/.html`
(lists removed fields and type changes against the latest published version, then confirms) with specs.

- [ ] Specs: the preview shows a required asterisk and the help tooltip text. The dialog lists a removed field. After confirming, the top bar says "Published as v1". Run → FAIL → implement → PASS. `wip:` commit.

### Task 10: Spanish, checks, docs, squash

- [ ] `npm run i18n:extract`, then add every new id to `messages.es.json`. Run both suites, lint, `tsc` baseline, prettier on changed files, knip (only the known items), and the frontend build.
- [ ] TODO.md: the form designer is built, and `db:bootstrap` must run before merging (the owner runs it with their own password, see memory).
- [ ] Final whole-branch review, fix Critical/Important, then squash everything into one `feat:` commit.
