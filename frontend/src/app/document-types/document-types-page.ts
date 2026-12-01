import { Component, computed, inject, signal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatTooltip } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { ArchiveDocumentTypeDialog } from './archive-document-type-dialog';
import { documentTypeLabel } from './document-type-label';
import { DocumentTypesApi } from './document-types-api';
import type { DocumentType } from './document-type.model';
import type { LoadState } from '../shared/load-state.model';

/** The document types of the user's client: admins manage them, editors and admins add documents from them. */
@Component({
  selector: 'dms-document-types-page',
  imports: [MatButton, MatIconButton, MatIcon, MatTableModule, MatTooltip, RouterLink],
  templateUrl: './document-types-page.html',
})
export class DocumentTypesPage {
  private readonly api = inject(DocumentTypesApi);
  private readonly dialog = inject(MatDialog);
  private readonly auth = inject(AuthService);

  /** Editors see the list read-only, with only Add document. */
  protected readonly canManage = computed(
    () => this.auth.currentUser()?.canManageDocTypes === true,
  );

  protected readonly columns = [
    'name',
    'documentType',
    'status',
    'createdBy',
    'updatedBy',
    'actions',
  ];
  protected readonly kindLabel = documentTypeLabel;
  protected readonly state = signal<LoadState>('loading');
  protected readonly types = signal<DocumentType[]>([]);
  /** Set while an enable, disable or archive request runs: only one at a time. */
  protected readonly busy = signal(false);
  protected readonly actionError = signal(false);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set('loading');
    try {
      this.types.set(await this.api.list());
      this.state.set('ready');
    } catch {
      this.state.set('error');
    }
  }

  protected toggleEnabled(type: DocumentType): Promise<void> {
    return this.run(async () => {
      const updated = await this.api.setEnabled(type.id, !type.enabled);
      this.types.update((list) => list.map((t) => (t.id === updated.id ? updated : t)));
    });
  }

  protected async archive(type: DocumentType): Promise<void> {
    const confirmed = await firstValueFrom(
      this.dialog
        .open<ArchiveDocumentTypeDialog, { name: string }, boolean>(ArchiveDocumentTypeDialog, {
          data: { name: type.name },
        })
        .afterClosed(),
    );
    if (!confirmed) return;
    await this.run(async () => {
      await this.api.archive(type.id);
      this.types.update((list) => list.filter((t) => t.id !== type.id));
    });
  }

  private async run(action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.actionError.set(false);
    try {
      await action();
    } catch {
      this.actionError.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  /** Who the buttons are about, for screen readers. */
  protected addDocumentLabel(type: DocumentType): string {
    return type.hasPublishedForm
      ? $localize`:@@document-types.add-document-aria:Add document of type ${type.name}:name:`
      : $localize`:@@document-types.add-document-unpublished-aria:Add document of type ${type.name}:name:: publish the form first`;
  }

  protected editLabel(type: DocumentType): string {
    return $localize`:@@document-types.edit-aria:Edit ${type.name}:name:`;
  }

  protected designLabel(type: DocumentType): string {
    return $localize`:@@document-types.design-aria:Design form for ${type.name}:name:`;
  }

  protected toggleLabel(type: DocumentType): string {
    return type.enabled
      ? $localize`:@@document-types.disable-aria:Disable ${type.name}:name:`
      : $localize`:@@document-types.enable-aria:Enable ${type.name}:name:`;
  }

  protected archiveLabel(type: DocumentType): string {
    return $localize`:@@document-types.archive-aria:Archive ${type.name}:name:`;
  }
}
