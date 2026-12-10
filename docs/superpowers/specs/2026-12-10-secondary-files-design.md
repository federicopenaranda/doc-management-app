# Secondary files (the `file` form fields) — design

## Intent

The form designer already has a `file` field (accepted kinds, max size in MB, max files) but filling in a document ignores it ("Not available yet"). Users must be able to attach, see, remove and replace those files on a document, without touching the **original** (the one Tika processes).

## Goals

- Attach files to a `file` field when creating a document and when editing it; see them (signed read link); remove them; replace = add + remove.
- Limits of the field are enforced by the backend: accepted kinds, size, number of active files.
- History is kept: a removed file is only marked removed (who, when); it stays in the bucket and the database.

## Non-goals

- Tika processing, summaries or duplicate detection for attachments (the original keeps its sha256 rule).
- Backend enforcement of a _required_ file field (the pages enforce it; `shortcut:` the API cannot know about files still to come when the document is created).
- Moving the original-file field to the left of the form and the Material date picker (separate TODO items).

## Approaches

- Where to store: **A. table `document_attachment`** (chosen) vs B. a list inside `values`. A keeps history and size/uploader/removal queryable, same "never delete" pattern as users and lists.
- How we know a file arrived: **A. a confirm endpoint** that checks the object in the bucket (chosen) vs B. Pub/Sub for `attachments/` (infra + worker changes).

## Design

- Table `document_attachment` (id, document_id, field_key, file_name, content_type, size_bytes, storage_path unique, created_at/by, confirmed_at, removed_at/by). The backend identity gets `SELECT, INSERT, UPDATE`.
- Object path: `attachments/<client folder>/<document id>/<field key>/<attachment id>/<file name>`; the notification only fires for `originals/`, so the worker never sees them.
- Endpoints under `/documents/:id/attachments` (editor/admin of the document's client, document with a type/form): `POST` announce `{ fieldKey, name, contentType, size }` → `{ id, upload }` (signed PUT, 15 min); `POST :attId/confirm` (object must exist; its real size is stored; over the field's limit → 400 and the row is marked removed); `DELETE :attId` (marks removed, also works for unconfirmed ones); `GET :attId/view-url`.
- Announce checks: the field exists in the document's own form version and is a `file` field; name rules like the original; size ≤ `maxSizeMb`; content type matches `accept` (`pdf`, `image/*`, Word, Excel, or `any`); active files of the field + 1 ≤ `maxFiles`.
- `GET /documents/:id/edit` also returns the active attachments `{ id, fieldKey, name, sizeBytes, confirmed }`.
- Frontend: the `file` case of the form renderer shows an attachment field (list with View/Remove, a multi-file input, hints, errors) when given an `AttachmentsState`; the designer preview keeps "Not available yet". Add and edit pages: save the values first, then announce → PUT → confirm each new file, then remove the removed ones (adds before removes, so a required field is never empty). A failed upload leaves the document saved and says how many files failed; they can be retried from Edit.
- A required `file` field needs at least one active (existing, not removed, or newly picked) file; the pages enforce it.
- Unconfirmed attachments show as "not received" and can be removed.
