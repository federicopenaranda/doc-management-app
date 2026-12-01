import { createHash } from 'node:crypto';

const MAX_SLUG = 60;

function slugOf(objectName: string): string {
  const fileName = objectName.split('/').pop() ?? '';
  const slug = fileName
    .replace(/\.[^.]*$/, '') // extension
    .normalize('NFKD')
    .replace(/\p{M}/gu, '') // diacritics
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG)
    .replace(/-+$/, '');
  return slug || 'document';
}

/** Folder of one document inside its client's folder: `<file name slug>-<hash>`, the same for the original and the processed copy. */
export function docFolder(storageFolder: string, fileName: string): string {
  const hash = createHash('sha256')
    .update(`${storageFolder}\n${fileName}`)
    .digest('hex')
    .slice(0, 8);
  return `${slugOf(fileName)}-${hash}`;
}

/** Where an upload lands: `originals/<client folder>/<doc folder>/<file name>`. */
export function originalKey(storageFolder: string, fileName: string): string {
  return `originals/${storageFolder}/${docFolder(storageFolder, fileName)}/${fileName}`;
}

/** Folder of a document saved before its file arrives: `<file name slug>-<first 8 hex of the document id>`. */
export function docFolderForId(fileName: string, documentId: string): string {
  return `${slugOf(fileName)}-${documentId.replace(/-/g, '').slice(0, 8)}`;
}

/** Where a document's digital document lands: `originals/<client folder>/<docFolderForId>/<file name>`. */
export function originalKeyForId(
  storageFolder: string,
  fileName: string,
  documentId: string,
): string {
  return `originals/${storageFolder}/${docFolderForId(fileName, documentId)}/${fileName}`;
}

/**
 * Where the worker writes the result for an original: `processed/<client folder>/<doc folder>/document.md`.
 * Undefined for any object that is not `originals/<client>/<doc>/<file>`, so the worker ignores everything else.
 */
export function processedKey(originalName: string): string | undefined {
  const original = parseOriginal(originalName);
  return original
    ? `processed/${original.clientFolder}/${original.docFolder}/document.md`
    : undefined;
}

/** The parts of `originals/<client folder>/<doc folder>/<file name>`; undefined for any other object name. */
export function parseOriginal(
  objectName: string,
): { clientFolder: string; docFolder: string; fileName: string } | undefined {
  const [root, clientFolder, docFolder, fileName, ...rest] =
    objectName.split('/');
  if (
    root !== 'originals' ||
    !clientFolder ||
    !docFolder ||
    !fileName ||
    rest.length > 0
  ) {
    return undefined;
  }
  return { clientFolder, docFolder, fileName };
}
