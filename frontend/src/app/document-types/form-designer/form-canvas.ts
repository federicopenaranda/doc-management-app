import { CdkDrag, CdkDragDrop, CdkDropList } from '@angular/cdk/drag-drop';
import { Component, computed, inject, signal } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { firstValueFrom } from 'rxjs';
import { ConfirmDialog, type ConfirmData } from './confirm-dialog';
import { fieldTypeInfo } from './field-type-info';
import { FormDesignerStore } from './form-designer.store';
import type { FieldType, FormField, FormTab } from './form.model';

/** The tabs and the fields of the current tab. Fields are dropped here from the field panel, reordered, or moved to a tab. */
@Component({
  selector: 'dms-form-canvas',
  imports: [CdkDrag, CdkDropList, MatIcon, MatIconButton, MatMenu, MatMenuItem, MatMenuTrigger],
  templateUrl: './form-canvas.html',
})
export class FormCanvas {
  protected readonly store = inject(FormDesignerStore);
  private readonly dialog = inject(MatDialog);

  protected readonly typeInfo = fieldTypeInfo;
  protected readonly tabs = computed(() => this.store.definition().tabs);
  protected readonly currentTab = computed(
    () => this.tabs().find((t) => t.id === this.store.currentTabId()) ?? this.tabs()[0],
  );
  protected readonly problemFields = computed(
    () => new Set(this.store.problems().flatMap((p) => (p.fieldId ? [p.fieldId] : []))),
  );
  /** The tab whose name is being edited in place. */
  protected readonly editingTabId = signal<string | null>(null);

  /** A drop on the field list: a new field from the panel, or a field moved within or into this tab. */
  protected onDrop(event: CdkDragDrop<unknown>): void {
    this.dropInto(this.currentTab().id, event, event.currentIndex);
  }

  /** A drop on a tab's title: the field goes to the end of that tab. */
  protected onDropOnTab(tab: FormTab, event: CdkDragDrop<unknown>): void {
    this.dropInto(tab.id, event, tab.fields.length);
  }

  private dropInto(tabId: string, event: CdkDragDrop<unknown>, index: number): void {
    if (event.previousContainer.id === 'field-panel') {
      const type = event.item.data as FieldType;
      this.store.addField(type, fieldTypeInfo(type).label, tabId, index);
    } else {
      this.store.moveField(event.item.data as string, tabId, index);
    }
  }

  protected move(field: FormField, by: number): void {
    const fields = this.currentTab().fields;
    const index = fields.findIndex((f) => f.id === field.id);
    this.store.moveField(field.id, this.currentTab().id, index + by);
  }

  protected addTab(): void {
    const id = this.store.addTab($localize`:@@form-designer.new-tab:New tab`);
    this.editingTabId.set(id);
  }

  protected finishRename(tab: FormTab, label: string): void {
    if (this.editingTabId() !== tab.id) return;
    this.editingTabId.set(null);
    this.store.renameTab(tab.id, label.trim());
  }

  protected moveTab(tab: FormTab, by: number): void {
    const index = this.tabs().indexOf(tab);
    this.store.moveTab(index, index + by);
  }

  protected async removeTab(tab: FormTab): Promise<void> {
    if (tab.fields.length > 0) {
      const confirmed = await firstValueFrom(
        this.dialog
          .open<ConfirmDialog, ConfirmData, boolean>(ConfirmDialog, {
            data: {
              title: $localize`:@@form-designer.remove-tab-title:Remove the tab ${tab.label}:name:?`,
              message: $localize`:@@form-designer.remove-tab-message:Its fields are removed too.`,
              confirm: $localize`:@@form-designer.remove:Remove`,
            },
          })
          .afterClosed(),
      );
      if (!confirmed) return;
    }
    this.store.removeTab(tab.id);
  }

  protected label(field: FormField): string {
    return field.type === 'heading' ? String(field.settings['text'] ?? '') : field.label;
  }

  protected moveLabel(field: FormField, up: boolean): string {
    const name = this.label(field);
    return up
      ? $localize`:@@form-designer.move-up:Move ${name}:name: up`
      : $localize`:@@form-designer.move-down:Move ${name}:name: down`;
  }

  protected tabMenuLabel(tab: FormTab): string {
    return $localize`:@@form-designer.tab-menu:Options for the tab ${tab.label}:name:`;
  }
}
