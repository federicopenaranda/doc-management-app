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
}

export type DocumentTypeInput = Pick<DocumentType, 'name' | 'documentType'>;

export type DocumentTypeSaveResult =
  | { status: 'ok'; documentType: DocumentType }
  | { status: 'not-found' }
  | { status: 'taken' };
