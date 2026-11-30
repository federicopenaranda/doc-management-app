import type { DocumentTypeKind } from './document-type.model';

/** RiC terms: the owner wants them in English in every language, so they are not translated. */
export const DOCUMENT_TYPE_KINDS: readonly { value: DocumentTypeKind; label: string }[] = [
  { value: 'record_set', label: 'Record Set' },
  { value: 'record', label: 'Record' },
];

export const documentTypeLabel = (kind: DocumentTypeKind): string =>
  DOCUMENT_TYPE_KINDS.find((k) => k.value === kind)?.label ?? kind;
