import { Component, computed, inject, input, signal, type InputSignal } from '@angular/core';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect } from '@angular/material/select';
import { CustomListsApi } from '../../custom-lists/custom-lists-api';
import type { CustomList } from '../../custom-lists/custom-list.model';
import { FormDesignerStore } from './form-designer.store';
import { FILE_KINDS, type FileKind, type FormField, type FormOption } from './form.model';
import { clampInt, fromLocalInput, numberOrNull, textOrNull, toLocalInput } from './settings-utils';

/** Shared by the settings components: the field and a way to change one setting. */
abstract class SettingsBase {
  abstract readonly field: InputSignal<FormField>;
  protected readonly store = inject(FormDesignerStore);

  protected setting(key: string): unknown {
    return this.field().settings[key];
  }

  protected set(patch: Record<string, unknown>): void {
    const field = this.field();
    this.store.updateField(field.id, { settings: { ...field.settings, ...patch } });
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }
}

/** Whole number, decimal number and money: min/max, decimals, currency. */
@Component({
  selector: 'dms-number-settings',
  imports: [MatFormField, MatInput, MatLabel],
  templateUrl: './number-settings.html',
})
export class NumberSettings extends SettingsBase {
  readonly field = input.required<FormField>();
  protected readonly numberOrNull = numberOrNull;
  protected readonly decimals = (event: Event) => clampInt(this.value(event), 0, 6) ?? 2;

  protected setCurrency(event: Event): void {
    this.set({ currency: textOrNull(this.value(event).toUpperCase().slice(0, 3)) });
  }
}

/** Custom list: which of the client's lists the field picks from. */
@Component({
  selector: 'dms-list-settings',
  imports: [MatFormField, MatLabel, MatOption, MatSelect],
  templateUrl: './list-settings.html',
})
export class ListSettings extends SettingsBase {
  readonly field = input.required<FormField>();
  private readonly api = inject(CustomListsApi);

  protected readonly lists = signal<CustomList[]>([]);
  protected readonly failed = signal(false);

  constructor() {
    super();
    void this.load();
  }

  protected async load(): Promise<void> {
    this.failed.set(false);
    try {
      this.lists.set(await this.api.list());
    } catch {
      this.failed.set(true);
    }
  }
}

/** Rating: how many stars (2 to 10). */
@Component({
  selector: 'dms-rating-settings',
  imports: [MatFormField, MatInput, MatLabel],
  templateUrl: './rating-settings.html',
})
export class RatingSettings extends SettingsBase {
  readonly field = input.required<FormField>();

  protected setMax(event: Event): void {
    this.set({ max: clampInt(this.value(event), 2, 10) ?? 5 });
  }
}

/** Text and text area: min/max length. */
@Component({
  selector: 'dms-text-settings',
  imports: [MatFormField, MatInput, MatLabel],
  templateUrl: './text-settings.html',
})
export class TextSettings extends SettingsBase {
  readonly field = input.required<FormField>();
  /** The backend's limits: text up to 1000 characters, text area up to 10000. */
  private readonly limit = computed(() => (this.field().type === 'text' ? 1000 : 10000));

  protected setMin(event: Event): void {
    this.set({ minLength: clampInt(this.value(event), 0, this.limit()) });
  }

  protected setMax(event: Event): void {
    this.set({
      maxLength:
        clampInt(this.value(event), 1, this.limit()) ?? (this.field().type === 'text' ? 255 : 2000),
    });
  }
}

/** Date, time, date + time and date range: the earliest and latest allowed. */
@Component({
  selector: 'dms-date-settings',
  imports: [MatFormField, MatInput, MatLabel],
  templateUrl: './date-settings.html',
})
export class DateSettings extends SettingsBase {
  readonly field = input.required<FormField>();
  protected readonly inputType = computed(() => {
    const type = this.field().type;
    return type === 'time' ? 'time' : type === 'datetime' ? 'datetime-local' : 'date';
  });

  protected shown(key: string): string {
    const value = this.setting(key);
    return this.field().type === 'datetime' ? toLocalInput(value) : String(value ?? '');
  }

  protected setBound(key: 'min' | 'max', event: Event): void {
    const raw = this.value(event);
    this.set({ [key]: this.field().type === 'datetime' ? fromLocalInput(raw) : textOrNull(raw) });
  }
}

/** Select, radio buttons, multi-select and checkbox group: the options, and for groups how many may be ticked. */
@Component({
  selector: 'dms-options-settings',
  imports: [MatButton, MatFormField, MatIcon, MatIconButton, MatInput, MatLabel],
  templateUrl: './options-settings.html',
})
export class OptionsSettings extends SettingsBase {
  readonly field = input.required<FormField>();
  protected readonly clamp = (event: Event) => clampInt(this.value(event), 0, 200);
  protected readonly options = computed(
    () => (this.field().settings['options'] ?? []) as FormOption[],
  );
  protected readonly multiple = computed(() =>
    ['multiselect', 'checkboxes'].includes(this.field().type),
  );

  protected add(): void {
    const options = this.options();
    const label = $localize`:@@options.new:Option ${options.length + 1}:n:`;
    // A value no option ever had, so it can never take over a removed published option's value (old documents hold those).
    const value = `opt_${crypto.randomUUID().replaceAll('-', '').slice(0, 10)}`;
    this.set({ options: [...options, { value, label }] });
  }

  /** The label changes; the value stays, so documents filled in before still match. */
  protected rename(index: number, event: Event): void {
    const label = this.value(event);
    this.set({ options: this.options().map((o, i) => (i === index ? { ...o, label } : o)) });
  }

  protected move(index: number, by: number): void {
    const options = [...this.options()];
    const [option] = options.splice(index, 1);
    options.splice(index + by, 0, option);
    this.set({ options });
  }

  protected remove(index: number): void {
    const removed = this.options()[index];
    this.set({ options: this.options().filter((_, i) => i !== index) });
    // A default that pointed at the removed option no longer makes sense.
    const field = this.field();
    if (field.default === removed.value) this.store.updateField(field.id, { default: null });
    if (Array.isArray(field.default) && field.default.includes(removed.value)) {
      this.store.updateField(field.id, {
        default: field.default.filter((v) => v !== removed.value),
      });
    }
  }

  protected removeLabel(option: FormOption): string {
    return $localize`:@@options.remove-aria:Remove option ${option.label}:label:`;
  }

  protected moveLabel(option: FormOption, up: boolean): string {
    return up
      ? $localize`:@@options.up-aria:Move option ${option.label}:label: up`
      : $localize`:@@options.down-aria:Move option ${option.label}:label: down`;
  }
}

/** File: the kinds of files accepted, the size and how many. */
@Component({
  selector: 'dms-file-settings',
  imports: [MatCheckbox, MatFormField, MatInput, MatLabel],
  templateUrl: './file-settings.html',
})
export class FileSettings extends SettingsBase {
  readonly field = input.required<FormField>();
  protected readonly kinds: readonly { kind: FileKind; label: string }[] = [
    { kind: 'pdf', label: 'PDF' },
    { kind: 'image', label: $localize`:@@file-kind.image:Images` },
    { kind: 'word', label: 'Word' },
    { kind: 'excel', label: 'Excel' },
    { kind: 'any', label: $localize`:@@file-kind.any:Any file` },
  ];
  protected readonly accept = computed(() => (this.field().settings['accept'] ?? []) as FileKind[]);
  protected readonly numberOrNull = numberOrNull;

  protected toggle(kind: FileKind, on: boolean): void {
    const next = on ? [...this.accept(), kind] : this.accept().filter((k) => k !== kind);
    // Keep the panel's order, so the same choice is always saved the same way.
    this.set({ accept: FILE_KINDS.filter((k) => next.includes(k)) });
  }

  /** Whole numbers within bounds; anything else keeps the previous value. */
  protected setCount(key: 'maxSizeMb' | 'maxFiles', event: Event, max: number): void {
    const n = numberOrNull(this.value(event));
    if (n !== null && Number.isInteger(n) && n >= 1 && n <= max) this.set({ [key]: n });
  }
}
