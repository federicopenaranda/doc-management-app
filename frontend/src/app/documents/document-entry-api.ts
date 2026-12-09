import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../api-url';
import type {
  CreatedDocument,
  EditDocumentForm,
  NewDocumentBody,
  NewDocumentForm,
} from './document.model';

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

  /** The document with the form version it was created with. 404 when it is not one of the client's, or has no type. */
  editForm(id: string): Promise<EditDocumentForm> {
    return firstValueFrom(this.http.get<EditDocumentForm>(`${this.apiUrl}/documents/${id}/edit`));
  }

  /** Replaces the values (the file is not touched). 400 one error per value problem (field = key). */
  async update(id: string, values: Record<string, unknown>): Promise<void> {
    await firstValueFrom(this.http.put<void>(`${this.apiUrl}/documents/${id}`, { values }));
  }
}
