import type { PutFile } from '../documents/document.model';
import type { AttachmentsApi } from './attachments-api';
import type { AttachmentsState } from './attachments-state';

/**
 * After the document is saved: announce, upload and confirm each new file, then remove the removed ones (adds first, so a
 * required field is never empty). A failure does not stop the others; returns how many failed.
 */
export async function uploadAttachments(
  api: AttachmentsApi,
  put: PutFile,
  documentId: string,
  state: AttachmentsState,
): Promise<number> {
  let failures = 0;
  for (const [fieldKey, files] of Object.entries(state.added())) {
    for (const file of files) {
      try {
        const { id, upload } = await api.announce(documentId, {
          fieldKey,
          name: file.name,
          contentType: file.type || 'application/octet-stream',
          size: file.size,
        });
        const status = await put(upload.url, upload.headers, file, () => undefined);
        if (status < 200 || status >= 300) throw new Error(`Upload answered ${status}`);
        await api.confirm(documentId, id);
      } catch {
        failures += 1;
      }
    }
  }
  for (const id of state.removed()) {
    try {
      await api.remove(documentId, id);
    } catch {
      failures += 1;
    }
  }
  return failures;
}
