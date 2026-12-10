import type { Attachment } from '../attachments/attachment.model';
import type { FormDefinition } from '../document-types/form-designer/form.model';

/** One document of the client of the logged-in user, as the list shows it. */
export interface DocumentItem {
  id: string;
  /** Null for files uploaded before documents had types. */
  typeName: string | null;
  /** The file name; null when the document has no digital document. */
  name: string | null;
  /** Null while the file has not arrived (or when there is no file). */
  sizeBytes: number | null;
  /** Who added it (the uploader for older documents). */
  createdByName: string | null;
  createdAt: string;
}

/** Resolves the HTTP status (the caller decides what it means); rejects only on network failure. */
export type PutFile = (
  url: string,
  headers: Record<string, string>,
  file: Blob,
  onProgress: (percent: number) => void,
) => Promise<number>;

/** What the new-document page loads: the type and its latest published form version. */
export interface NewDocumentForm {
  type: { id: string; name: string };
  form: { id: string; version: number; definition: FormDefinition };
  /** The enabled users of the client, for user fields. */
  users: { id: string; name: string }[];
  /** The active items of each custom list the form uses, by list id. */
  lists: Record<string, { id: string; name: string; code: string | null }[]>;
}

/** `POST /documents`. The file's sha256 lets the API refuse a file the client already has, before it is uploaded. */
export interface NewDocumentBody {
  typeId: string;
  formId: string;
  values: Record<string, unknown>;
  file: { name: string; contentType: string; sha256: string } | null;
}

/** A saved document, plus the signed PUT for its file when one was announced. */
export interface CreatedDocument {
  id: string;
  upload: { url: string; headers: Record<string, string> } | null;
}

/** What the edit page loads: the document, the form version it was created with, and who/what its fields can pick. */
export interface EditDocumentForm {
  document: { id: string; typeName: string; formVersion: number; values: Record<string, unknown> };
  definition: FormDefinition;
  users: { id: string; name: string }[];
  lists: Record<string, { id: string; name: string; code: string | null }[]>;
  /** The saved files of the `file` fields (not removed ones). */
  attachments: Attachment[];
}
