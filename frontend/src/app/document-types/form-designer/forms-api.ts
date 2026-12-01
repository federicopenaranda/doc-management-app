import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../../api-url';
import type { Form, FormDefinition, FormState } from './form.model';

@Service()
export class FormsApi {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  private url(typeId: string): string {
    return `${this.apiUrl}/document-types/${typeId}/form`;
  }

  get(typeId: string): Promise<FormState> {
    return firstValueFrom(this.http.get<FormState>(this.url(typeId)));
  }

  /**
   * Rejects with the HttpErrorResponse: 409 with errorCode "changed-elsewhere" when someone else changed or published the form,
   * or with the problem codes of a changed or reused published key.
   */
  saveDraft(
    typeId: string,
    definition: FormDefinition,
    baseUpdatedAt: string | null,
  ): Promise<Form> {
    return firstValueFrom(
      this.http.put<Form>(`${this.url(typeId)}/draft`, { definition, baseUpdatedAt }),
    );
  }

  /** Rejects with the HttpErrorResponse: 409 with the problems, or "changed-elsewhere"; 404 when there is no draft. */
  publish(typeId: string): Promise<Form> {
    return firstValueFrom(this.http.post<Form>(`${this.url(typeId)}/publish`, null));
  }
}
