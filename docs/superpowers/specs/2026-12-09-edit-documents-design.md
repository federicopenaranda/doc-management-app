# Edit documents — design

## Intent
Documents can be created but not changed. Editors and admins must be able to correct the **form values** of a document they can see.

## Goals
- Edit the values of a saved document, with the form version it was created with (even if a newer version was published since).
- Same checks as creating (required, field rules, enabled users, active list items), with one relief: a saved value the user did not change is never re-checked against the client's users/lists (the user may have been disabled or the item archived since).
- Record who edited and when (`updated_by`, `updated_at`; no history of old values).

## Non-goals
- The original file (Tika) and its hash: untouched. Secondary `file` fields: not stored yet, so not editable.
- Migrating a document to a newer form version. Version history of values. Deleting documents.
- Old documents with no type/form (uploaded before types): not editable.

## Approaches
A) Reuse the create endpoint with an id — mixes two flows (file upload, duplicate check). Rejected.
B) **New `GET /documents/:id/edit` + `PUT /documents/:id` (values only)** and a small edit page reusing the form renderer. Chosen.
C) Migrate to the latest version on edit. Rejected by the owner.

## Design
- `GET /documents/:id/edit` → `{ document: { id, typeName, formVersion, values }, definition, users, lists }`. `PUT /documents/:id` body `{ values }` (strict: a `file` key is refused), returns 204/empty.
- Access: `documentsAccessOf` (editor/admin of an active client); a document of another client, or one without type/form: 404.
- Frontend: "Edit" action in the documents list (only for documents with a type) → `/documents/:id/edit`, the fill form pre-filled; the original file is not shown for editing.
- No schema change (`updated_by`, `updated_at` exist). No feature flag (finished within its ticket).

## Left to the builder
Exact response/field names within the shapes above; converting stored values to input values (date-times to local input).
