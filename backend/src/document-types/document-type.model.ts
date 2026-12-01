/** The two RiC kinds a document type can be. Their labels ("Record Set", "Record") are not translated. */
export const DOCUMENT_TYPE_KINDS = ['record_set', 'record'] as const;
export type DocumentTypeKind = (typeof DOCUMENT_TYPE_KINDS)[number];

/** A document type of a client, as the screens show it. Archived types are never returned. */
export interface DocumentType {
  id: string;
  name: string;
  documentType: DocumentTypeKind;
  enabled: boolean;
  createdAt: Date;
  updatedAt: Date;
  /** First and last name (the email when both are empty) of who created it; null for types made before this was recorded. */
  createdByName: string | null;
  /** The same for who last changed it (created, edited, enabled or disabled). */
  updatedByName: string | null;
  /** Whether a version of its form was published, so documents of this type can be added. */
  hasPublishedForm: boolean;
}

export type DocumentTypeInput = Pick<DocumentType, 'name' | 'documentType'>;

export type DocumentTypeSaveResult =
  | { status: 'ok'; documentType: DocumentType }
  | { status: 'not-found' }
  | { status: 'taken' };
