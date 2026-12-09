import { Component, inject, signal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ArchiveDocumentTypeDialog } from '../document-types/archive-document-type-dialog';
import type { LoadState } from '../shared/load-state.model';
import { CustomListDialog } from './custom-list-dialog';
import { CustomListsApi } from './custom-lists-api';
import type { CustomList, CustomListDialogData } from './custom-list.model';

/** The custom lists of the admin's client (suppliers, partners…): add, rename, open to manage the items, archive. */
@Component({
  selector: 'dms-custom-lists-page',
  imports: [MatButton, MatIconButton, MatIcon, MatTableModule, RouterLink],
  templateUrl: './custom-lists-page.html',
})
export class CustomListsPage {
  private readonly api = inject(CustomListsApi);
  private readonly dialog = inject(MatDialog);

  protected readonly columns = ['name', 'items', 'createdBy', 'actions'];
  protected readonly state = signal<LoadState>('loading');
  protected readonly lists = signal<CustomList[]>([]);
  protected readonly busy = signal(false);
  protected readonly actionError = signal(false);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.lists.set(await this.api.list());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected async add(): Promise<void> {
    await this.ask(
      { title: $localize`:@@custom-lists.add-title:Add custom field`, name: '' },
      async (name) => {
        const created = await this.api.create({ name });
        this.lists.update((lists) => [...lists, created]);
      },
    );
  }

  protected async edit(list: CustomList): Promise<void> {
    await this.ask(
      { title: $localize`:@@custom-lists.edit-title:Edit custom field`, name: list.name },
      async (name) => {
        const updated = await this.api.update(list.id, { name });
        this.lists.update((lists) => lists.map((l) => (l.id === updated.id ? updated : l)));
      },
    );
  }

  protected async archive(list: CustomList): Promise<void> {
    const confirmed = await firstValueFrom(
      this.dialog
        .open<ArchiveDocumentTypeDialog, { name: string }, boolean>(ArchiveDocumentTypeDialog, {
          data: { name: list.name },
        })
        .afterClosed(),
    );
    if (!confirmed || this.busy()) return;
    this.busy.set(true);
    this.actionError.set(false);
    try {
      await this.api.archive(list.id);
      this.lists.update((lists) => lists.filter((l) => l.id !== list.id));
    } catch {
      this.actionError.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  private async ask(
    start: Pick<CustomListDialogData, 'title' | 'name'>,
    save: (name: string) => Promise<void>,
  ): Promise<void> {
    await firstValueFrom(
      this.dialog
        .open<CustomListDialog, CustomListDialogData, boolean>(CustomListDialog, {
          data: { ...start, withCode: false, code: null, save: ({ name }) => save(name) },
        })
        .afterClosed(),
    );
  }

  protected itemsLabel(list: CustomList): string {
    return $localize`:@@custom-lists.items-aria:Items of ${list.name}:name:`;
  }

  protected editLabel(list: CustomList): string {
    return $localize`:@@custom-lists.edit-aria:Edit ${list.name}:name:`;
  }

  protected archiveLabel(list: CustomList): string {
    return $localize`:@@custom-lists.archive-aria:Archive ${list.name}:name:`;
  }
}
