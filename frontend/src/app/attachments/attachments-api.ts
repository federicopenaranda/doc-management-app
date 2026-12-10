import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../api-url';
import type { AttachmentAnnounce, AttachmentUpload } from './attachment.model';

/** The files of the `file` fields of a document. Errors reject with the HttpErrorResponse. */
@Service()
export class AttachmentsApi {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  private base(documentId: string): string {
    return `${this.apiUrl}/documents/${documentId}/attachments`;
  }

  /** 400 `invalid-type`, `too-large`, `too-many` or `unknown-field`. */
  announce(documentId: string, input: AttachmentAnnounce): Promise<AttachmentUpload> {
    return firstValueFrom(this.http.post<AttachmentUpload>(this.base(documentId), input));
  }

  /** The file was uploaded: the API checks the bucket (409 `not-received`). */
  async confirm(documentId: string, id: string): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${this.base(documentId)}/${id}/confirm`, null));
  }

  async remove(documentId: string, id: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${this.base(documentId)}/${id}`));
  }

  async viewUrl(documentId: string, id: string): Promise<string> {
    const { url } = await firstValueFrom(
      this.http.get<{ url: string }>(`${this.base(documentId)}/${id}/view-url`),
    );
    return url;
  }
}
