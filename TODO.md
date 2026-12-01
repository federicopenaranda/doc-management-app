# TODO

Last updated: 2026-12-01. Written so a fresh session can continue without the chat history.

## Where things stand

Sandbox GCP project `doc-management-sandbox` (us-west1), all applied and live. **Cloud SQL `dms-postgres` was RUNNING on 2026-11-11** (started to run `db:bootstrap`); it costs money while running, so stop it when it is not needed (see "Right now"). Login and the users screens fail while it is stopped.

- **Terraform** (`infrastructure/`): applied by CI. A PR touching `infrastructure/**` shows a plan; merging to `main` runs `apply`. Details in `infrastructure/README.md`.
- **Cloud Run:** `frontend` and `backend` (public), `tika` (private). Frontend https://frontend-193663799936.us-west1.run.app, backend https://backend-193663799936.us-west1.run.app. Both deploy from `main` (`.github/workflows/`), and a deploy only runs after `verify` passes.
- **Document worker** (2026-11-05): upload -> Pub/Sub -> `POST /pubsub/documents` -> Tika -> `document.md`. Multi-file upload page `/upload`, `POST /uploads/sign`. Their flags (`DOCUMENT_PROCESSING_ENABLED`, `UPLOADS_ENABLED`, `uploadsEnabled`, `shellEnabled`) were removed; the three worker settings (`TIKA_URL`, `BACKEND_URL`, `PUBSUB_PUSH_SA_EMAIL`) are now always required.
- **Uploads per client (2026-11-20, built, to try in the browser after `db:bootstrap` and the deploy):** only an active editor or admin with an active client can upload (403 otherwise; `GET /auth/me` has `canUpload`, the Upload menu entry and `/upload` follow it). One bucket: `originals/<client folder>/<doc folder>/<file>` and `processed/<client folder>/<doc folder>/document.md`; the notification only fires for `originals/`. The client folder (`clients.storage_folder`, `<name-slug>-<yyyymmdd>-<id8>`) is set once and never changes. Design: `docs/superpowers/specs/2026-11-20-client-uploads-design.md`.
- **Database** (2026-11-08): Cloud SQL, IAM login for `backend-run`. `npm run db:bootstrap` (as the `postgres` admin with a temporary password, steps in `infrastructure/README.md`) creates the tables: `users` (names, `is_active`, `archived_at`, `archived_by`), `refresh_tokens`, `prueba`. The backend identity may read/add/update users and refresh tokens and has **no DELETE right anywhere**.
- **Login (SCRUM-16, done):** `POST /auth/login`, access token 1 h, refresh token 7 days (single use, reuse revokes all), `GET /auth/me`, logout. Frontend `/login`, token interceptor with silent refresh, user name in the toolbar. No feature flags any more (removed 2026-11-11).
- **Users (SCRUM-18, built; the owner confirmed create and edit, the rest still to try in the browser):** menu "Users" -> Material table, Add user (with confirm password), Edit (names + email), Disable/Enable, Archive (confirmation dialog), Change password (admin sets a new one), an "Archived users" table with Restore. **Users are archived, never deleted: history is very important in this app.** Nobody can disable/archive themselves; disabling/archiving cuts sessions at once (every authenticated request checks `is_active`). Any logged-in user can manage users until roles exist.
- **Spanish / English UI (SCRUM-32, built 2026-11-11):** two build copies `/en/` and `/es/` (Angular i18n), nginx sends `/` to `/es/`, login and Preferences move the user to the copy of their saved language; new users default to `es` (`db:bootstrap` adds the default; run it **before** merging). How to add a language: `frontend/README.md`. No feature flag.
- **Secrets** (Secret Manager, JSON, values added by the owner): `backend-sandbox` and `frontend-sandbox` must hold the flags. The frontend container reads its secret **only at start**: after adding a version run `gcloud run services update frontend --region us-west1 --project doc-management-sandbox --update-labels redeploy=$(date +%s)`.

## Right now

1. The database: start it with `gcloud sql instances patch dms-postgres --activation-policy=ALWAYS --project doc-management-sandbox` and wait for `RUNNABLE` (`gcloud sql instances describe dms-postgres --project doc-management-sandbox --format="value(state)"`); stop it with `--activation-policy=NEVER`.
2. The owner tries the Users screens (disable/enable, archive, restore, change password) and the Spanish/English switch in the sandbox browser and reports; check the backend logs for any 500 (`gcloud logging read ... severity>=ERROR`).

## Next up (suggested order)

1. **Activity log (audit trail):** who created, edited, disabled, archived or restored whom, and when. Use the brainstorming skill first. This is where the "history is very important" requirement lands.
2. **Roles and permissions (SCRUM-17):** decides who may create/edit/disable/archive users (today any logged-in user can).
3. **Secret keys to remove by hand:** `preferencesEnabled` (flag removed from the code 2026-11-24), `authEnabled`, `refreshEnabled`, `usersEnabled` in the `frontend-sandbox` secret, and `AUTH_ENABLED`, `REFRESH_ENABLED`, `USERS_ENABLED` in `backend-sandbox` (the code ignores them now). `DATABASE_ENABLED`/`databaseEnabled` is the next flag with a clock.

- **Documents list (2026-11-20, built, to try in the browser after `db:bootstrap` and the deploy):** the Documents menu entry opens `/documents`, a table (name, size, View) of the documents of the logged-in user's client (any role; a user with no client sees none). The `documents` table (`client_id`, `storage_path` unique, `original_name`, `size_bytes`, `uploaded_by`, `created_at`, `updated_at`) is filled by the document worker when the file lands (real size from Cloud Storage; the uploader id travels as signed object metadata `x-goog-meta-uploaded-by`, so the bucket CORS allows that header). Files uploaded before this are not in the table. View opens the original through a 15-minute signed link (`GET /documents/:id/view-url`). Not built: paging, processed-text viewer, delete, an uploaded-by or date column. The blueprint is not synced for this either.
- **Document types (2026-11-30, live in sandbox):** first step of the per-client form designer. Table `client_doc_type` (name unique per client ignoring case among types not archived, `document_type` `record_set`/`record`, `enabled`, archived never deleted). Menu "Document Types" and `/document-types` only for an active `admin` of an active client (`canManageDocTypes` in `/auth/me`); list, add, edit, enable/disable, archive. "Record Set"/"Record" stay in English in both languages. Who created and who last changed a type (`created_by`, `updated_by`) show as names in the table; types made before 2026-11-30 show a dash. **Run `db:bootstrap` before merging.** Design: `docs/superpowers/specs/2026-11-30-document-types-design.md`. Next: the form designer per type.
- **Form designer (2026-11-30, merged in PR #80/#81, live in sandbox):** "Design form" icon per document type → `/document-types/:id/form`. Tabs, 19 field types (drag from the right panel or click to add), settings panel, autosave draft, Preview, Publish (one JSON row per version in `client_doc_type_form`, published rows never change, keys never change or get reused, a stale page gets "changed elsewhere / Reload"). **The owner runs `db:bootstrap` with their own postgres password before merging.** Not built: conditions (second delivery), filling in forms, file uploads (`attachments/<client folder>/…`), RiC, changing a field's type. Design: `docs/superpowers/specs/2026-11-30-form-designer-design.md`.
- **Adding documents (2026-12-01, built on `feature/document-entry`, not merged, no PR yet):** an "Add document" icon per enabled type with a published form in Document Types → `/document-types/:id/documents/new`: the type's latest published form (the designer's Preview, filled in) plus an optional "Digital document" (one file). Admins and editors only; editors see the types list read-only. Saved in `documents` (type, form version, `values` jsonb, `sha256`, `created_by`); the file goes to `originals/<client folder>/<file slug>-<id8>/<file>` and the worker now only _updates_ that row (size, uploader, real sha256). The same file twice in one client is refused before uploading (SHA-256 from the browser, 409 `duplicate-file`; unique index `documents_client_sha256_key`). The Upload menu entry, `/upload` and `POST /uploads/sign` are gone; `/auth/me` has `canAddDocuments` instead of `canUpload`. **The owner runs `db:bootstrap` with their own postgres password before merging** (new columns, file columns become optional, new index). Not built: viewing or editing a saved document's values, retrying a file that did not arrive ("File not received" in the list), designed `file` fields (shown as "Not available yet"). Design: `docs/superpowers/specs/2026-12-01-document-entry-design.md`.
- **Clients and roles (live):** the Clients flags are gone (removed 2026-11-18). Not built yet: archiving clients, paging, `created_by`/`updated_by` (activity log), enforcing roles (SCRUM-17).

## Smaller items

- `knip` warnings that were already there: unused type `UploadStatus`, unlisted `@angular-eslint/builder`.
- Known shortcuts (`shortcut:` comments in code): users list has no paging; expired `refresh_tokens` rows are never cleaned; the JSON-schema forms rule of `CLAUDE.md` is not applied (forms use Reactive Forms).
- **i18n follow-ups (SCRUM-32 review):** `/ES/users` (capital letters) shows a blank page; the language names in Preferences need a `lang` attribute; owner to review the Spanish wording ("Contraseña cambiada para", "Confirma la contraseña", "Archivos"); no browser test of the real two-copy flow.
- Playwright e2e tests in CI (the frontend security headers are done: `frontend/docker/nginx.conf` plus `docker/40-app-config.sh`, with a CSP that allows only the page itself, its API origin and Google Cloud Storage; a new external host the app talks to must be added to `connect-src` there).
- Blueprint (`blueprint/`): only general system features go in the blueprint, not client-specific ones (owner's rule, 2026-11-24), so uploads-per-client (`clients.storage_folder`, `canUpload`) and the documents list stay out; `node blueprint/sync-templates.mjs --check` may report them as drift. Out of date: pull scripts, config loader, Docker images, deploy workflows, dead-letter setup, auth.
- **Duplicate file names (owner's rule):** uploading a file whose name already exists must notify the user and be prevented (GCS `ifGenerationMatch=0` is already used by the signed upload; the UI shows "already exists").
- **Tika OCR and language (owner, 2026-11-20):** (1) PDFs with mixed content (real text plus scanned pages) must also have their images read: Tika OCRs only PDFs with little or no text by default, so set the PDF parser to OCR inline images (`ocrStrategy` such as `OCR_AND_TEXT_EXTRACTION`, through the `X-Tika-PDFOcrStrategy` header or a Tika config) in `backend/src/documents/tika.client.ts`. (2) Detect the language of each file and pass it to Tesseract (`X-Tika-OCRLanguage`, for example `spa+eng`) so accents and characters come out right; the `-full` image (`4.2.0-full`) already has the Tesseract language data to pick from. Check first with a scanned PDF whether the result is already good. Watch the OCR time per page against the Cloud Run timeout and the Pub/Sub ack deadline.
- AI summary (`summary.md`) and Postgres writes for documents; the format will change for RiC / ISO 15489 / 30301.
- Tiny docs fix: in the README replay loop use `jq -r '.message.data | @base64d'` instead of `base64 -d`.

## Later

- Prod project: its own state bucket, Workload Identity Federation, GitHub environment `prod` with required reviewers, `backend-prod` / `frontend-prod` secrets.
- CI gaps from `CLAUDE.md`: `npm audit`/Snyk, Stylelint, the smoke test against PostgreSQL.
- A read-only identity for PR plans; an approval gate for sandbox applies.
- `.github/workflows/claude.yml` uses unpinned actions; left as generated.

## How we work (conventions)

- TDD: write the failing test, watch it fail for the right reason, then implement.
- One commit per task on a working branch; **the owner decides when the PR is opened (after several tasks) and when it is merged**, because every merge deploys. **Check the PR's own CI before asking to merge** (CI also runs `prettier --check .`, and the pre-commit hook only formats `*.ts`: run `npx prettier --write` on new `.mjs`/`.json`). **Merging runs a real deploy, so only merge when the owner says "merge" for that PR.**
- Anything the backend needs in the database comes first: merge the schema PR, run `db:bootstrap` from `main` (no checkout step, check the `GRANT` lines first), then merge the code that uses it. A flag that is already on in a secret turns a missing table into a 500 on login.
- Conventional Commits ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. New commits use the GitHub noreply author address; never put the owner's real email in files, PR comments or CI output (the repo is public).
- Husky hooks must pass (never `--no-verify`).

## Gotchas learned

- Only the owner can: write GitHub secrets, grant IAM roles, run `db:bootstrap` (needs the temporary `postgres` password), add Secret Manager versions (mind the project and the secret name: `frontend-local` is not `frontend-sandbox`).
- PowerShell on the owner's machine has no `openssl` or `read -rs`: use `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"` and `Read-Host -AsSecureString`. Never ask the owner to paste a password.
- Material: the compact theme (density -2) hides the label of filled form fields, so the app uses outlined fields (`MAT_FORM_FIELD_DEFAULT_OPTIONS`); Material only shows `mat-error` for inputs with a real form control.
- Don't run `npm ci` while the owner's `npm run start:dev` is running (Windows locks the swc binary).
- To look at screens: `npx ng serve --port 4300`, Playwright with `page.route` mocks and a fake token in `sessionStorage`; stop that server afterwards (the owner's may be on 4200).
- Secrets in Secret Manager must be valid flat JSON. `gcloud` is installed and logged in; default project is the sandbox. Use it read-only unless asked, and never print secret values.
- When generating JS regexes through shell heredocs, backslashes get halved and `\b` can become a control character; use the editor tool or a script file.
- The assistant's memory notes (`MEMORY.md`) hold the same state in short form.
