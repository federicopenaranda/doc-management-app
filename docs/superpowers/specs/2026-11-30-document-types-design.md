# Document types list (short design)

Approved by the owner on 2026-11-30. First step toward per-client dynamic forms. The form designer comes later.

## Intent

Each client's admin keeps the list of the client's document types. Later, every type gets a form designed for it.

## Goals

- A `client_doc_type` table, with one row per document type of a client.
- A "Document Types" menu entry for users with the `admin` role. It opens a table of the types of the logged-in user's client, with the actions Add, Edit, Enable/Disable and Archive (trash icon).
- Non-goals: the form designer, fields, paging, the blueprint.

## Constraints

- Nothing is deleted. The trash icon **archives** the type, and the backend identity has no DELETE right (owner's choice "A").
- `name` is unique per client, and not case-sensitive.
- `document_type` has two fixed values: `record_set` and `record`. Their labels are "Record Set" and "Record", in English in both the English and Spanish UI (RiC terms, not translated).

## Approaches

- **A (picked): archive.** `archived_at` and `archived_by` columns, and archived rows are hidden from the list. This keeps history and needs no new grant.
- B: a real delete. This needs a DELETE grant and breaks the history rule.

## Design

```sql
client_doc_type (
  id uuid PK DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES clients(id),
  name text NOT NULL,
  document_type text NOT NULL CHECK (document_type IN ('record_set', 'record')),
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  archived_at timestamptz,
  archived_by uuid REFERENCES users(id)
)
UNIQUE (client_id, lower(name)) WHERE archived_at IS NULL
GRANT SELECT, INSERT, UPDATE
```

- **API** (`/document-types`, JWT): `GET`, `POST`, `PUT /:id` (name, documentType), `POST /:id/enable`, `POST /:id/disable`, `POST /:id/archive`. Only an active user with the `admin` role whose client is active may use it; everyone else gets 403. Every query is limited to that client, so another client's id answers 404. A duplicate name answers 409.
- **`GET /auth/me`** gets `canManageDocTypes`. The menu entry and the route guard follow it, the same way `canUpload` works.
- **Frontend:** a lazy route `/document-types` with a Material table (Name, Type, Status, actions). The add and edit form is a page at `/document-types/new` and `/document-types/:id/edit`, like the Clients form. Archive asks for confirmation first.

## Calls made by the builder (owner may correct)

- An archived name can be used again: uniqueness only counts rows that are not archived.
- `site_admin` alone does not get the menu, because it has no client.
- Edit changes the name and the type.
