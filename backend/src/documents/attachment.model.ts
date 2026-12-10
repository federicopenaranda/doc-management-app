/** A file attached to a `file` field of a document (not the original). */
export interface Attachment {
  id: string;
  fieldKey: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  /** True once the file was seen in the bucket. */
  confirmed: boolean;
  storagePath: string;
}

export interface NewAttachment {
  id: string;
  documentId: string;
  fieldKey: string;
  name: string;
  contentType: string;
  /** What the browser announced; replaced by the real size on confirm. */
  sizeBytes: number;
  storagePath: string;
  createdBy: string;
}

/** What the edit page needs to list an attachment. */
export interface AttachmentSummary {
  id: string;
  fieldKey: string;
  name: string;
  sizeBytes: number;
  confirmed: boolean;
}
