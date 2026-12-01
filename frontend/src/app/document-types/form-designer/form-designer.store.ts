import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, InjectionToken, signal } from '@angular/core';
import type { LoadState } from '../../shared/load-state.model';
import { FormsApi } from './forms-api';
import type { FieldType, Form, FormDefinition, FormField, FormTab } from './form.model';
import { newField, newId, publishProblems } from './form-rules';

/** How long autosave waits after the last change. */
export const SAVE_DELAY = new InjectionToken<number>('SAVE_DELAY', { factory: () => 800 });
const RETRY_DELAY = 5000;

/** `invalid`: the backend refused the draft itself (400); retrying cannot help, the next change is saved again. */
export type SaveState = 'saved' | 'unsaved' | 'saving' | 'error' | 'invalid' | 'conflict';
export type PublishResult = 'ok' | 'problems' | 'conflict' | 'error';

const isChangedElsewhere = (error: unknown) =>
  error instanceof HttpErrorResponse &&
  error.status === 409 &&
  (error.error as { errors?: { errorCode?: string }[] } | null)?.errors?.some(
    (e) => e.errorCode === 'changed-elsewhere',
  ) === true;

const emptyForm = (): FormDefinition => ({
  schemaVersion: 1,
  tabs: [{ id: newId('t'), label: $localize`:@@form-designer.first-tab:General`, fields: [] }],
  conditions: [],
});

const allFields = (def: FormDefinition) => def.tabs.flatMap((t) => t.fields);

/** The state of one form designer page: the draft being edited, the selection, and autosave. Provided by the page. */
@Injectable()
export class FormDesignerStore {
  private readonly api = inject(FormsApi);
  private readonly delay = inject(SAVE_DELAY);

  readonly state = signal<LoadState>('loading');
  readonly definition = signal<FormDefinition>(emptyForm());
  readonly currentTabId = signal('');
  readonly selectedFieldId = signal<string | null>(null);
  readonly saveState = signal<SaveState>('saved');
  readonly hasDraft = signal(false);
  private readonly published = signal<Form | null>(null);

  readonly publishedVersion = computed(() => this.published()?.version ?? null);
  /** The fields of the last published version that the draft no longer has (shown before publishing). */
  readonly removedFields = computed(() => {
    const published = this.published();
    if (!published) return [];
    const kept = new Set(allFields(this.definition()).map((f) => f.id));
    return allFields(published.definition).filter((f) => !kept.has(f.id));
  });
  readonly problems = computed(() => publishProblems(this.definition()));
  readonly selectedField = computed(
    () => allFields(this.definition()).find((f) => f.id === this.selectedFieldId()) ?? null,
  );
  /** True while something is not saved yet: the page warns before leaving. */
  readonly hasUnsavedChanges = computed(() => !['saved', 'conflict'].includes(this.saveState()));

  private typeId = '';
  private usedKeys = new Set<string>();
  /** The `updatedAt` of the version the draft is based on (the draft itself, or the published version it started from). */
  private base: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private saving: Promise<void> | null = null;
  private changedDuringSave = false;

  async load(typeId: string): Promise<void> {
    this.typeId = typeId;
    this.state.set('loading');
    try {
      const { draft, published, usedKeys } = await this.api.get(typeId);
      const start = draft ?? published;
      this.usedKeys = new Set(usedKeys);
      this.published.set(published);
      this.hasDraft.set(draft !== null);
      this.base = start?.updatedAt ?? null;
      this.definition.set(start ? structuredClone(start.definition) : emptyForm());
      this.currentTabId.set(this.definition().tabs[0].id);
      this.selectedFieldId.set(null);
      this.saveState.set('saved');
      this.state.set('ready');
    } catch (error) {
      this.state.set(
        error instanceof HttpErrorResponse && error.status === 404 ? 'not-found' : 'error',
      );
    }
  }

  /** True for a field that is not in the last published version (only those get "Apply to created records"). */
  isNew(fieldId: string): boolean {
    const published = this.published();
    return !published || !allFields(published.definition).some((f) => f.id === fieldId);
  }

  /** The published field with this id, for the type-change warning; null for a new field. */
  publishedField(fieldId: string): FormField | null {
    const published = this.published();
    return published
      ? (allFields(published.definition).find((f) => f.id === fieldId) ?? null)
      : null;
  }

  // ---- Fields ----

  addField(type: FieldType, label: string, tabId: string, index?: number): FormField {
    const taken = new Set([
      ...this.usedKeys,
      ...allFields(this.definition()).flatMap((f) => (f.key ? [f.key] : [])),
    ]);
    const field = newField(type, taken, label);
    this.change((def) =>
      this.withTab(def, tabId, (fields) => {
        const at = index ?? fields.length;
        return [...fields.slice(0, at), field, ...fields.slice(at)];
      }),
    );
    this.selectedFieldId.set(field.id);
    return field;
  }

  updateField(id: string, patch: Partial<Omit<FormField, 'id' | 'key' | 'type'>>): void {
    this.change((def) => ({
      ...def,
      tabs: def.tabs.map((t) => ({
        ...t,
        fields: t.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)),
      })),
    }));
  }

  removeField(id: string): void {
    this.change((def) => ({
      ...def,
      tabs: def.tabs.map((t) => ({ ...t, fields: t.fields.filter((f) => f.id !== id) })),
    }));
    if (this.selectedFieldId() === id) this.selectedFieldId.set(null);
  }

  /** Moves a field to a position in a tab (the same or another); the field object itself is untouched. */
  moveField(id: string, toTabId: string, toIndex: number): void {
    const field = allFields(this.definition()).find((f) => f.id === id);
    if (!field) return;
    this.change((def) => {
      const without = {
        ...def,
        tabs: def.tabs.map((t) => ({ ...t, fields: t.fields.filter((f) => f.id !== id) })),
      };
      return this.withTab(without, toTabId, (fields) => {
        const at = Math.max(0, Math.min(toIndex, fields.length));
        return [...fields.slice(0, at), field, ...fields.slice(at)];
      });
    });
  }

  select(id: string | null): void {
    this.selectedFieldId.set(id);
  }

  // ---- Tabs ----

  addTab(label: string): string {
    const tab: FormTab = { id: newId('t'), label, fields: [] };
    this.change((def) => ({ ...def, tabs: [...def.tabs, tab] }));
    this.currentTabId.set(tab.id);
    return tab.id;
  }

  renameTab(id: string, label: string): void {
    this.change((def) => ({
      ...def,
      tabs: def.tabs.map((t) => (t.id === id ? { ...t, label } : t)),
    }));
  }

  /** Removes a tab and its fields. A form keeps at least one tab: false when this is the last one. */
  removeTab(id: string): boolean {
    const tabs = this.definition().tabs;
    if (tabs.length <= 1) return false;
    const removed = tabs.find((t) => t.id === id);
    this.change((def) => ({ ...def, tabs: def.tabs.filter((t) => t.id !== id) }));
    if (this.currentTabId() === id) this.currentTabId.set(this.definition().tabs[0].id);
    if (removed?.fields.some((f) => f.id === this.selectedFieldId()))
      this.selectedFieldId.set(null);
    return true;
  }

  moveTab(from: number, to: number): void {
    this.change((def) => {
      const tabs = [...def.tabs];
      const [tab] = tabs.splice(from, 1);
      tabs.splice(to, 0, tab);
      return { ...def, tabs };
    });
  }

  // ---- Saving and publishing ----

  /** Saves what is pending (if anything), then publishes. */
  async publish(): Promise<PublishResult> {
    await this.flush();
    if (this.saveState() === 'conflict') return 'conflict';
    if (this.saveState() !== 'saved') return 'error';
    if (this.problems().length > 0) return 'problems';
    try {
      const published = await this.api.publish(this.typeId);
      this.published.set(published);
      this.hasDraft.set(false);
      this.base = published.updatedAt;
      return 'ok';
    } catch (error) {
      if (isChangedElsewhere(error)) {
        this.saveState.set('conflict');
        return 'conflict';
      }
      return error instanceof HttpErrorResponse && error.status === 409 ? 'problems' : 'error';
    }
  }

  /** Runs any scheduled save now and waits for every save to finish. */
  async flush(): Promise<void> {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
      void this.save();
    }
    while (this.saving) await this.saving;
  }

  private change(update: (def: FormDefinition) => FormDefinition): void {
    this.definition.update(update);
    if (this.saveState() === 'conflict') return;
    this.saveState.set('unsaved');
    if (this.saving) {
      this.changedDuringSave = true;
      return;
    }
    this.schedule(this.delay);
  }

  private schedule(delay: number): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.save();
    }, delay);
  }

  private save(): Promise<void> {
    if (this.saving) {
      this.changedDuringSave = true;
      return this.saving;
    }
    this.changedDuringSave = false;
    this.saveState.set('saving');
    this.saving = this.api
      .saveDraft(this.typeId, this.definition(), this.base)
      .then((draft) => {
        this.base = draft.updatedAt;
        this.hasDraft.set(true);
        this.saveState.set('saved');
      })
      .catch((error: unknown) => {
        this.saveState.set(
          isChangedElsewhere(error)
            ? 'conflict'
            : error instanceof HttpErrorResponse && error.status === 400
              ? 'invalid'
              : 'error',
        );
      })
      .finally(() => {
        this.saving = null;
        if (this.saveState() === 'conflict') return;
        if (this.saveState() === 'error') this.schedule(RETRY_DELAY);
        else if (this.changedDuringSave) {
          this.saveState.set('unsaved');
          void this.save();
        }
      });
    return this.saving;
  }

  private withTab(
    def: FormDefinition,
    tabId: string,
    update: (fields: FormField[]) => FormField[],
  ): FormDefinition {
    return {
      ...def,
      tabs: def.tabs.map((t) => (t.id === tabId ? { ...t, fields: update(t.fields) } : t)),
    };
  }
}
