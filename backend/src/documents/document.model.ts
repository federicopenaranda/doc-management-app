import type { ListChoice } from '../custom-lists/custom-list.model.js';
import type { FormDefinition } from '../document-types/forms/form.model.js';

export interface DocumentEvent {
  bucket: string;
  name: string;
  generation: string;
  contentType?: string | undefined;
  /** Bytes, as Cloud Storage reports them. */
  size: number;
  /** Custom metadata of the object, without the x-goog-meta- prefix (the upload puts `uploaded-by` here). */
  metadata?: Record<string, string> | undefined;
}

/** One row of the list of documents of a client. */
export interface DocumentSummary {
  id: string;
  /** Null for files uploaded before documents had types. */
  typeName: string | null;
  /** The file name; null when the document has no digital document. */
  name: string | null;
  /** Null while the file has not landed (or when there is no file). */
  sizeBytes: number | null;
  createdByName: string | null;
  createdAt: Date;
}

/** What the new-document page needs: the type, its latest published form version and, for user fields, who can be picked. */
export interface NewDocumentForm {
  type: { id: string; name: string };
  form: { id: string; version: number; definition: FormDefinition };
  /** The enabled users of the client; empty when the form has no user field. */
  users: { id: string; name: string }[];
  /** The active items of each list the form uses, by list id; empty when the form has no list field. */
  lists: Record<string, ListChoice[]>;
}

/** A saved document with a type, as the edit page needs it. */
export interface EditableDocument {
  id: string;
  typeId: string;
  typeName: string;
  /** The form version the document was created with. */
  formId: string;
  values: Record<string, unknown>;
}

/** What the edit page needs: the document, the form version it was created with, and who/what its fields can pick. */
import type { AttachmentSummary } from './attachment.model.js';

export interface EditDocumentForm {
  document: {
    id: string;
    typeName: string;
    formVersion: number;
    values: Record<string, unknown>;
  };
  definition: FormDefinition;
  users: { id: string; name: string }[];
  lists: Record<string, ListChoice[]>;
  /** The files attached to the `file` fields (not removed ones). */
  attachments: AttachmentSummary[];
}

/** A saved document, plus the signed PUT for its file when one was announced. */
export interface CreatedDocument {
  id: string;
  upload: { url: string; headers: Record<string, string> } | null;
}

/** A document filled in from a published form; the file fields are null when it has no digital document. */
export interface NewEntry {
  id: string;
  clientId: string;
  typeId: string;
  formId: string;
  values: Record<string, unknown>;
  createdBy: string;
  storagePath: string | null;
  originalName: string | null;
  sha256: string | null;
}

/** What the worker learns when the file of a document lands in the bucket. */
export interface LandedFile {
  storagePath: string;
  sizeBytes: number;
  uploadedBy: string;
  sha256: string;
}

export interface LandedResult {
  /** unknown: no document has that path. sha-clash: another document of the client has that sha256 (kept as it was). */
  result: 'updated' | 'unknown' | 'sha-clash';
  previousSha256: string | null;
}

export interface ObjectStore {
  download(bucket: string, name: string): Promise<Buffer>;
  upload(bucket: string, path: string, text: string): Promise<void>;
  /** The size in bytes of an object, or null when it does not exist. */
  size(bucket: string, name: string): Promise<number | null>;
}

export interface OkfInput {
  title: string;
  resource: string;
  created: Date;
  metadata: Record<string, string | string[]>;
  content: string;
}

export interface TikaResult {
  title: string | undefined;
  content: string;
  metadata: Record<string, string | string[]>;
}
