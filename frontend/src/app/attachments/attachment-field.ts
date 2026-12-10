import { Component, computed, inject, input, signal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import type { FormField } from '../document-types/form-designer/form.model';
import { formatSize } from '../shared/file-size';
import type { Attachment, FileProblem } from './attachment.model';
import { AttachmentsApi } from './attachments-api';
import { fileProblem, type AttachmentsState } from './attachments-state';

const KIND_LABELS: Record<string, string> = {
  pdf: 'PDF',
  image: $localize`:@@file-kind.image:Images`,
  word: 'Word',
  excel: 'Excel',
  any: $localize`:@@file-kind.any:Any file`,
};

/** The files of one `file` field: the saved ones (view, remove), the picked ones, and a picker that checks the field's rules. */
@Component({
  selector: 'dms-attachment-field',
  imports: [MatButton, MatIcon, MatIconButton],
  templateUrl: './attachment-field.html',
})
export class AttachmentField {
  readonly field = input.required<FormField>();
  readonly state = input.required<AttachmentsState>();
  /** Null while the document is being added: nothing can be opened yet. */
  readonly documentId = input<string | null>(null);
  private readonly api = inject(AttachmentsApi);

  protected readonly problems = signal<string[]>([]);
  protected readonly formatSize = formatSize;

  protected readonly key = computed(() => this.field().key!);
  protected readonly required = computed(() => this.field().required);
  protected readonly accept = computed(() =>
    (this.field().settings['accept'] as string[]).map((k) => KIND_LABELS[k] ?? k).join(', '),
  );
  protected readonly maxSizeMb = computed(() => this.field().settings['maxSizeMb'] as number);
  protected readonly maxFiles = computed(() => this.field().settings['maxFiles'] as number);
  protected readonly missing = computed(
    () => this.required() && this.state().submitted() && this.state().count(this.key()) === 0,
  );

  protected pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const problems: string[] = [];
    for (const file of Array.from(input.files ?? [])) {
      const problem = fileProblem(this.field(), this.state(), file);
      if (problem) problems.push(this.problemText(problem, file.name));
      else this.state().add(this.key(), [file]);
    }
    this.problems.set(problems);
    // The same file can be picked again after it was taken back.
    input.value = '';
  }

  protected async view(attachment: Attachment): Promise<void> {
    const id = this.documentId();
    if (!id) return;
    window.open(await this.api.viewUrl(id, attachment.id), '_blank', 'noopener');
  }

  protected viewLabel(a: Attachment): string {
    return $localize`:@@attachment.view-aria:View ${a.name}:name:`;
  }

  protected removeLabel(name: string): string {
    return $localize`:@@attachment.remove-aria:Remove ${name}:name:`;
  }

  private problemText(problem: FileProblem, name: string): string {
    switch (problem) {
      case 'invalid-type':
        return $localize`:@@attachment.invalid-type:"${name}:name:" is not accepted by this field`;
      case 'too-large':
        return $localize`:@@attachment.too-large:"${name}:name:" is larger than ${this.maxSizeMb()}:max: MB`;
      case 'too-many':
        return $localize`:@@attachment.too-many:"${name}:name:" does not fit: this field takes no more files`;
    }
  }
}
