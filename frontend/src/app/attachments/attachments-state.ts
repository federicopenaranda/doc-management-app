import { signal } from '@angular/core';
import type { FormDefinition, FormField } from '../document-types/form-designer/form.model';
import type { Attachment, FileProblem } from './attachment.model';

const MB = 1024 * 1024;

interface FileSettings {
  accept: string[];
  maxSizeMb: number;
  maxFiles: number;
}

const settingsOf = (field: FormField) => field.settings as unknown as FileSettings;

/** What a page holds about the attachments while the form is open: the saved ones, the picked ones, the removed ones. */
export class AttachmentsState {
  /** The saved, not removed attachments of the document (empty when adding). */
  readonly existing = signal<Attachment[]>([]);
  /** The files picked and not uploaded yet, by field key. */
  readonly added = signal<Record<string, File[]>>({});
  /** Ids of saved attachments the user removed. */
  readonly removed = signal<string[]>([]);
  /** Set when the user pressed Save, so a missing required file shows. */
  readonly submitted = signal(false);

  activeOf(key: string): Attachment[] {
    return this.existing().filter((a) => a.fieldKey === key && !this.removed().includes(a.id));
  }

  addedOf(key: string): File[] {
    return this.added()[key] ?? [];
  }

  count(key: string): number {
    return this.activeOf(key).length + this.addedOf(key).length;
  }

  add(key: string, files: File[]): void {
    this.added.update((all) => ({ ...all, [key]: [...this.addedOf(key), ...files] }));
  }

  unadd(key: string, file: File): void {
    this.added.update((all) => ({ ...all, [key]: this.addedOf(key).filter((f) => f !== file) }));
  }

  remove(id: string): void {
    this.removed.update((ids) => [...ids, id]);
  }

  hasChanges(): boolean {
    return this.removed().length > 0 || Object.values(this.added()).some((f) => f.length > 0);
  }
}

const fileFields = (def: FormDefinition) =>
  def.tabs.flatMap((t) => t.fields).filter((f) => f.type === 'file');

/** The required file fields that have no file (saved and not removed, or picked). */
export function missingRequiredFiles(def: FormDefinition, state: AttachmentsState): FormField[] {
  return fileFields(def).filter((f) => f.required && state.count(f.key!) === 0);
}

const WORD = [
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
];
const EXCEL = [
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

const accepts = (kind: string, type: string): boolean => {
  switch (kind) {
    case 'any':
      return true;
    case 'pdf':
      return type === 'application/pdf';
    case 'image':
      return type.startsWith('image/');
    case 'word':
      return WORD.includes(type);
    case 'excel':
      return EXCEL.includes(type);
    default:
      return false;
  }
};

/** The same rules the API applies when a file is announced (kind, size, how many), so the user hears it before saving. */
export function fileProblem(
  field: FormField,
  state: AttachmentsState,
  file: File,
): FileProblem | null {
  const settings = settingsOf(field);
  if (!settings.accept.some((kind) => accepts(kind, file.type))) return 'invalid-type';
  if (file.size > settings.maxSizeMb * MB) return 'too-large';
  if (state.count(field.key!) >= settings.maxFiles) return 'too-many';
  return null;
}
