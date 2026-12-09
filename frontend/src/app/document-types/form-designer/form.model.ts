/** The 26 field types of the form designer. `heading` holds no value. */
export type FieldType =
  | 'boolean'
  | 'select'
  | 'radio'
  | 'multiselect'
  | 'checkboxes'
  | 'integer'
  | 'decimal'
  | 'money'
  | 'text'
  | 'textarea'
  | 'email'
  | 'url'
  | 'phone'
  | 'date'
  | 'time'
  | 'datetime'
  | 'daterange'
  | 'file'
  | 'heading'
  | 'country'
  | 'timezone'
  | 'language'
  | 'currency'
  | 'user'
  | 'rating'
  | 'list';

export const FILE_KINDS = ['pdf', 'image', 'word', 'excel', 'any'] as const;
export type FileKind = (typeof FILE_KINDS)[number];

export interface FormOption {
  /** Made from the label when the option is added; never changes once published. */
  value: string;
  label: string;
}

export interface FormField {
  id: string;
  /** null only for a heading. Never changes once published, never reused. */
  key: string | null;
  type: FieldType;
  label: string;
  helpText: string | null;
  required: boolean;
  default: unknown;
  applyToCreated: boolean;
  settings: Record<string, unknown>;
}

export interface FormTab {
  id: string;
  label: string;
  fields: FormField[];
}

/** The whole design of one version of a form (the backend stores it as jsonb). */
export interface FormDefinition {
  schemaVersion: 1;
  tabs: FormTab[];
  conditions: unknown[];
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

export interface FormProblem {
  tabId?: string;
  fieldId?: string;
  code: FormProblemCode;
  message: string;
}

/** One version of a form as the API returns it. */
export interface Form {
  id: string;
  version: number | null;
  status: 'draft' | 'published';
  definition: FormDefinition;
  updatedAt: string;
  updatedByName: string | null;
  publishedAt: string | null;
  publishedByName: string | null;
}

/** An active item of a custom list, as someone filling in a form can pick it. */
export interface ListChoice {
  id: string;
  name: string;
  code: string | null;
}

/** Someone a user field can pick. */
export interface UserOption {
  id: string;
  name: string;
}

/** What GET /document-types/:id/form answers. */
export interface FormState {
  draft: Form | null;
  published: Form | null;
  /** Every key a published version used: new keys must avoid them. */
  usedKeys: string[];
}

/** Why one value of a document cannot be saved. `code` is what the frontend translates. */
type ValueProblemCode = 'unknown-key' | 'required' | 'invalid' | 'not-fillable';

export interface ValueProblem {
  fieldKey: string;
  code: ValueProblemCode;
}
