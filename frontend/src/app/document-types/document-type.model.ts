/** The two RiC kinds a document type can be. */
export type DocumentTypeKind = 'record_set' | 'record';

/** A document type of the logged-in admin's client. Archived types never come back from the API. */
export interface DocumentType {
  id: string;
  name: string;
  documentType: DocumentTypeKind;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  /** Name of who created it; null for types made before this was recorded. */
  createdByName: string | null;
  /** Name of who last changed it. */
  updatedByName: string | null;
  /** Whether a version of its form was published, so documents of this type can be added. */
  hasPublishedForm: boolean;
}

/** What the form sends. */
export type DocumentTypeInput = Pick<DocumentType, 'name' | 'documentType'>;
