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
  name: string;
  sizeBytes: number;
  createdAt: Date;
}

/** What the new-document page needs: the type and its latest published form version. */
export interface NewDocumentForm {
  type: { id: string; name: string };
  form: { id: string; version: number; definition: FormDefinition };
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

/** A document to add to the list of its client. */
export interface NewDocument {
  clientFolder: string;
  storagePath: string;
  originalName: string;
  sizeBytes: number;
  uploadedBy: string;
}

export interface ObjectStore {
  download(bucket: string, name: string): Promise<Buffer>;
  upload(bucket: string, path: string, text: string): Promise<void>;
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
