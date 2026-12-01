import type { FormDefinition } from '../document-types/form-designer/form.model';

/** One uploaded document of the client of the logged-in user, as the list shows it. */
export interface DocumentItem {
  id: string;
  /** The name the file had when it was uploaded. */
  name: string;
  sizeBytes: number;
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
