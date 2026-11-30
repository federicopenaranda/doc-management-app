import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../api-url';
import type { DocumentType, DocumentTypeInput } from './document-type.model';

@Service()
export class DocumentTypesApi {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  list(): Promise<DocumentType[]> {
    return firstValueFrom(this.http.get<DocumentType[]>(`${this.apiUrl}/document-types`));
  }

  /** From the list (the API has no single-type endpoint); rejects with a 404 when the type is not there. */
  async get(id: string): Promise<DocumentType> {
    const found = (await this.list()).find((t) => t.id === id);
    if (!found) throw new HttpErrorResponse({ status: 404 });
    return found;
  }

  /** Rejects with the HttpErrorResponse: a 409 means another type of the client has this name. */
  create(input: DocumentTypeInput): Promise<DocumentType> {
    return firstValueFrom(this.http.post<DocumentType>(`${this.apiUrl}/document-types`, input));
  }

  /** Rejects with the HttpErrorResponse: 404 for no such type, 409 for a name that is taken. */
  update(id: string, input: DocumentTypeInput): Promise<DocumentType> {
    return firstValueFrom(
      this.http.put<DocumentType>(`${this.apiUrl}/document-types/${id}`, input),
    );
  }

  setEnabled(id: string, enabled: boolean): Promise<DocumentType> {
    const action = enabled ? 'enable' : 'disable';
    return firstValueFrom(
      this.http.post<DocumentType>(`${this.apiUrl}/document-types/${id}/${action}`, null),
    );
  }

  /** Archived, never deleted: it leaves the list and its history stays. */
  async archive(id: string): Promise<void> {
    await firstValueFrom(this.http.post(`${this.apiUrl}/document-types/${id}/archive`, null));
  }
}
