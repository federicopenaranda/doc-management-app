import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ArchiveDocumentTypeDialog } from '../document-types/archive-document-type-dialog';
import type { LoadState } from '../shared/load-state.model';
import { CustomListDialog } from './custom-list-dialog';
import { CustomListsApi } from './custom-lists-api';
import type {
  CustomList,
  CustomListDialogData,
  CustomListItem,
  CustomListItemInput,
} from './custom-list.model';

/** The items of one custom list (on /document-types/custom-fields/:id): add, edit, archive. */
@Component({
  selector: 'dms-custom-list-items-page',
  imports: [MatButton, MatIconButton, MatIcon, MatTableModule, RouterLink],
  templateUrl: './custom-list-items-page.html',
})
export class CustomListItemsPage {
  private readonly api = inject(CustomListsApi);
  private readonly dialog = inject(MatDialog);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  protected readonly columns = ['name', 'code', 'actions'];
  protected readonly state = signal<LoadState>('loading');
  protected readonly list = signal<CustomList | null>(null);
  protected readonly items = signal<CustomListItem[]>([]);
  protected readonly busy = signal(false);
  protected readonly actionError = signal(false);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      const [list, items] = await Promise.all([this.api.get(this.id), this.api.items(this.id)]);
      this.list.set(list);
      this.items.set(items);
      this.state.set('ready');
    } catch (error) {
      this.state.set(
        error instanceof HttpErrorResponse && error.status === 404 ? 'not-found' : 'error',
      );
    }
  }

  protected async add(): Promise<void> {
    await this.ask(
      { title: $localize`:@@custom-list-items.add-title:Add item`, name: '', code: null },
      async (input) => {
        const created = await this.api.createItem(this.id, input);
        this.items.update((items) => [...items, created]);
      },
    );
  }

  protected async edit(item: CustomListItem): Promise<void> {
    await this.ask(
      {
        title: $localize`:@@custom-list-items.edit-title:Edit item`,
        name: item.name,
        code: item.code,
      },
      async (input) => {
        const updated = await this.api.updateItem(this.id, item.id, input);
        this.items.update((items) => items.map((i) => (i.id === updated.id ? updated : i)));
      },
    );
  }

  protected async archive(item: CustomListItem): Promise<void> {
    const confirmed = await firstValueFrom(
      this.dialog
        .open<ArchiveDocumentTypeDialog, { name: string }, boolean>(ArchiveDocumentTypeDialog, {
          data: { name: item.name },
        })
        .afterClosed(),
    );
    if (!confirmed || this.busy()) return;
    this.busy.set(true);
    this.actionError.set(false);
    try {
      await this.api.archiveItem(this.id, item.id);
      this.items.update((items) => items.filter((i) => i.id !== item.id));
    } catch {
      this.actionError.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  private async ask(
    start: Pick<CustomListDialogData, 'title' | 'name' | 'code'>,
    save: (input: CustomListItemInput) => Promise<void>,
  ): Promise<void> {
    await firstValueFrom(
      this.dialog
        .open<CustomListDialog, CustomListDialogData, boolean>(CustomListDialog, {
          data: { ...start, withCode: true, save },
        })
        .afterClosed(),
    );
  }

  protected editLabel(item: CustomListItem): string {
    return $localize`:@@custom-list-items.edit-aria:Edit ${item.name}:name:`;
  }

  protected archiveLabel(item: CustomListItem): string {
    return $localize`:@@custom-list-items.archive-aria:Archive ${item.name}:name:`;
  }
}
