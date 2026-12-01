import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../api-url';
import type { CreatedDocument, NewDocumentBody, NewDocumentForm } from './document.model';

/** Adding a document from a type's latest published form. Errors reject with the HttpErrorResponse. */
@Service()
export class DocumentEntryApi {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  newForm(typeId: string): Promise<NewDocumentForm> {
    return firstValueFrom(this.http.get<NewDocumentForm>(`${this.apiUrl}/documents/new/${typeId}`));
  }

  /** 409 errorCode form-changed or duplicate-file (with details), 400 one error per value problem (field = key). */
  create(body: NewDocumentBody): Promise<CreatedDocument> {
    return firstValueFrom(this.http.post<CreatedDocument>(`${this.apiUrl}/documents`, body));
  }
}
