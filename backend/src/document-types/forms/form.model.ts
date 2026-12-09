/** The 26 field types of the form designer. `heading` is layout only and holds no value. */
export const FIELD_TYPES = [
  'boolean',
  'integer',
  'decimal',
  'money',
  'text',
  'textarea',
  'email',
  'url',
  'phone',
  'date',
  'time',
  'datetime',
  'daterange',
  'select',
  'radio',
  'multiselect',
  'checkboxes',
  'file',
  'heading',
  'country',
  'timezone',
  'language',
  'currency',
  'user',
  'rating',
  'list',
] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const FILE_KINDS = ['pdf', 'image', 'word', 'excel', 'any'] as const;

interface FormOption {
  /** Made from the label when the option is added; never changes once published. */
  value: string;
  label: string;
}

export interface FormField {
  /** Random and stable: identifies the field across versions (and, later, in conditions). */
  id: string;
  /** The value's name in a document; null only for a heading. Never changes once published, never reused. */
  key: string | null;
  type: FieldType;
  label: string;
  helpText: string | null;
  required: boolean;
  default: unknown;
  /** "Apply to created records": only meaningful for fields added since the last publish. */
  applyToCreated: boolean;
  settings: Record<string, unknown>;
}

interface FormTab {
  id: string;
  label: string;
  fields: FormField[];
}

/** The whole design of one version of a form, stored as jsonb. */
export interface FormDefinition {
  schemaVersion: 1;
  tabs: FormTab[];
  /** Second delivery; always empty for now. */
  conditions: unknown[];
}

/** Something that blocks Publish (or, for history problems, any save). `code` is what the frontend translates. */
export interface FormProblem {
  tabId?: string;
  fieldId?: string;
  code: FormProblemCode;
  message: string;
}

export type FormProblemCode =
  | 'label-empty'
  | 'tab-label-empty'
  | 'no-fields'
  | 'no-options'
  | 'duplicate-option'
  | 'min-max'
  | 'bad-default'
  | 'no-currency'
  | 'duplicate-key'
  | 'key-changed'
  | 'key-reused'
  | 'no-list'
  | 'list-unavailable';

/** One version of a form as the API returns it. */
export interface Form {
  id: string;
  version: number | null;
  status: 'draft' | 'published';
  definition: FormDefinition;
  updatedAt: Date;
  updatedByName: string | null;
  publishedAt: Date | null;
  publishedByName: string | null;
}

export interface FormVersionSummary {
  version: number;
  publishedAt: Date;
  publishedByName: string | null;
}

/** Why one value of a document cannot be saved. `code` is what the frontend translates. */
type ValueProblemCode = 'unknown-key' | 'required' | 'invalid' | 'not-fillable';

export interface ValueProblem {
  fieldKey: string;
  code: ValueProblemCode;
}
