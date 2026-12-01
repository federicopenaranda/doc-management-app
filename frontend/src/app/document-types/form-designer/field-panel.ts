import { CdkDrag, CdkDropList } from '@angular/cdk/drag-drop';
import { Component, inject, signal } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { MatIconButton } from '@angular/material/button';
import { FIELD_GROUPS, FIELD_TYPE_INFO, type FieldTypeInfo } from './field-type-info';
import { FormDesignerStore } from './form-designer.store';

/** The collapsible list of field types: drag one onto the canvas, or click it to add it at the end of the current tab. */
@Component({
  selector: 'dms-field-panel',
  imports: [CdkDrag, CdkDropList, MatIcon, MatIconButton],
  templateUrl: './field-panel.html',
})
export class FieldPanel {
  private readonly store = inject(FormDesignerStore);

  protected readonly collapsed = signal(false);
  protected readonly groups = FIELD_GROUPS.map((g) => ({
    ...g,
    types: FIELD_TYPE_INFO.filter((i) => i.group === g.group),
  }));
  /** Nothing can be dropped into the panel: it only gives fields. */
  protected readonly noDrop = () => false;

  protected add(info: FieldTypeInfo): void {
    this.store.addField(info.type, info.label, this.store.currentTabId());
  }

  protected addLabel(info: FieldTypeInfo): string {
    return $localize`:@@field-panel.add-aria:Add ${info.label}:type:`;
  }
}
