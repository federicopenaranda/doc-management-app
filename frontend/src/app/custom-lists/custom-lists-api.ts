import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_URL } from '../api-url';
import type {
  CustomList,
  CustomListInput,
  CustomListItem,
  CustomListItemInput,
} from './custom-list.model';

/** Writes reject with the HttpErrorResponse: 404 for no such list or item, 409 (with `field`) for a name or code that is taken. */
@Service()
export class CustomListsApi {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = inject(API_URL);

  private url(listId = ''): string {
    return `${this.apiUrl}/custom-lists${listId ? `/${listId}` : ''}`;
  }

  list(): Promise<CustomList[]> {
    return firstValueFrom(this.http.get<CustomList[]>(this.url()));
  }

  /** From the list (the API has no single-list endpoint); rejects with a 404 when the list is not there. */
  async get(id: string): Promise<CustomList> {
    const found = (await this.list()).find((l) => l.id === id);
    if (!found) throw new HttpErrorResponse({ status: 404 });
    return found;
  }

  create(input: CustomListInput): Promise<CustomList> {
    return firstValueFrom(this.http.post<CustomList>(this.url(), input));
  }

  update(id: string, input: CustomListInput): Promise<CustomList> {
    return firstValueFrom(this.http.put<CustomList>(this.url(id), input));
  }

  /** Archived, never deleted: it leaves the list; documents already saved keep their values. */
  async archive(id: string): Promise<void> {
    await firstValueFrom(this.http.post(`${this.url(id)}/archive`, null));
  }

  items(listId: string): Promise<CustomListItem[]> {
    return firstValueFrom(this.http.get<CustomListItem[]>(`${this.url(listId)}/items`));
  }

  createItem(listId: string, input: CustomListItemInput): Promise<CustomListItem> {
    return firstValueFrom(this.http.post<CustomListItem>(`${this.url(listId)}/items`, input));
  }

  updateItem(listId: string, itemId: string, input: CustomListItemInput): Promise<CustomListItem> {
    return firstValueFrom(
      this.http.put<CustomListItem>(`${this.url(listId)}/items/${itemId}`, input),
    );
  }

  async archiveItem(listId: string, itemId: string): Promise<void> {
    await firstValueFrom(this.http.post(`${this.url(listId)}/items/${itemId}/archive`, null));
  }
}
