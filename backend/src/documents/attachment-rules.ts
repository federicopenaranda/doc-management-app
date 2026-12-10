import type { FILE_KINDS } from '../document-types/forms/form.model.js';

type FileKind = (typeof FILE_KINDS)[number];

const WORD = [
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
const EXCEL = [
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

const accepts = (kind: FileKind, contentType: string): boolean => {
  switch (kind) {
    case 'any':
      return true;
    case 'pdf':
      return contentType === 'application/pdf';
    case 'image':
      return contentType.startsWith('image/');
    case 'word':
      return WORD.includes(contentType);
    case 'excel':
      return EXCEL.includes(contentType);
  }
};

/** Whether a file of this content type is one of the kinds a `file` field accepts. */
export const acceptsContentType = (
  kinds: readonly FileKind[],
  contentType: string,
): boolean => kinds.some((kind) => accepts(kind, contentType));

/** Where an attachment lands: `attachments/<client folder>/<document id>/<field key>/<attachment id>/<file name>`. */
export const attachmentKey = (
  storageFolder: string,
  documentId: string,
  fieldKey: string,
  attachmentId: string,
  fileName: string,
): string =>
  `attachments/${storageFolder}/${documentId}/${fieldKey}/${attachmentId}/${fileName}`;
