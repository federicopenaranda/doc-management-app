import { Component, computed, inject, input, model, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { FormDesignerStore } from './form-designer.store';

/** Type name, version status, autosave state, Preview and Publish. */
@Component({
  selector: 'dms-form-top-bar',
  imports: [MatButton, MatIcon, RouterLink],
  templateUrl: './form-top-bar.html',
})
export class FormTopBar {
  protected readonly store = inject(FormDesignerStore);

  readonly typeName = input('');
  readonly preview = model(false);
  readonly publish = output<void>();
  readonly reload = output<void>();

  protected readonly status = computed(() => {
    const version = this.store.publishedVersion();
    if (this.store.hasDraft()) {
      return version === null
        ? $localize`:@@form-designer.status-draft-new:Draft · not published yet`
        : $localize`:@@form-designer.status-draft:Draft · last published v${version}:version:`;
    }
    return version === null
      ? $localize`:@@form-designer.status-none:No version published yet`
      : $localize`:@@form-designer.status-published:Published v${version}:version:`;
  });

  /** Only shown once there is something saved or being saved. */
  protected readonly saveText = computed(() => {
    switch (this.store.saveState()) {
      case 'unsaved':
      case 'saving':
        return $localize`:@@form-designer.saving:Saving…`;
      case 'error':
        return $localize`:@@form-designer.save-error:Could not save. Retrying`;
      case 'invalid':
        return $localize`:@@form-designer.save-invalid:This change cannot be saved. Undo it or fix the marked field.`;
      case 'conflict':
        return '';
      default:
        return this.store.hasDraft() ? $localize`:@@form-designer.saved:Saved` : '';
    }
  });

  protected readonly problemText = computed(() => {
    const count = this.store.problems().length;
    if (count === 0) return '';
    return count === 1
      ? $localize`:@@form-designer.one-problem:1 problem to fix`
      : $localize`:@@form-designer.problems:${count}:count: problems to fix`;
  });
}
