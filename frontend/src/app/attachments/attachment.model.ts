/** A file attached to a `file` field of a saved document (not the original). */
export interface Attachment {
  id: string;
  fieldKey: string;
  name: string;
  sizeBytes: number;
  /** False until the file was seen in the bucket ("not received"). */
  confirmed: boolean;
}

/** What the API needs to announce a file before it is uploaded. */
export interface AttachmentAnnounce {
  fieldKey: string;
  name: string;
  contentType: string;
  size: number;
}

/** The signed PUT for an announced file. */
export interface AttachmentUpload {
  id: string;
  upload: { url: string; headers: Record<string, string> };
}

/** Why a file cannot be added to a field. */
export type FileProblem = 'invalid-type' | 'too-large' | 'too-many';
