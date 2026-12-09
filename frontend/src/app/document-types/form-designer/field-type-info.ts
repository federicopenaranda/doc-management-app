import type { FieldType } from './form.model';

export type FieldGroup = 'choices' | 'numbers' | 'text' | 'dates' | 'lists' | 'other';

export interface FieldTypeInfo {
  type: FieldType;
  label: string;
  icon: string;
  group: FieldGroup;
}

/** The field panel's entries, in panel order. Labels are translated (they are not RiC terms). */
export const FIELD_TYPE_INFO: readonly FieldTypeInfo[] = [
  {
    type: 'boolean',
    label: $localize`:@@field-type.boolean:Yes/No`,
    icon: 'toggle_on',
    group: 'choices',
  },
  {
    type: 'select',
    label: $localize`:@@field-type.select:Select box`,
    icon: 'arrow_drop_down_circle',
    group: 'choices',
  },
  {
    type: 'radio',
    label: $localize`:@@field-type.radio:Radio buttons`,
    icon: 'radio_button_checked',
    group: 'choices',
  },
  {
    type: 'multiselect',
    label: $localize`:@@field-type.multiselect:Multi-select`,
    icon: 'checklist',
    group: 'choices',
  },
  {
    type: 'checkboxes',
    label: $localize`:@@field-type.checkboxes:Checkbox group`,
    icon: 'check_box',
    group: 'choices',
  },
  {
    type: 'integer',
    label: $localize`:@@field-type.integer:Whole number`,
    icon: 'pin',
    group: 'numbers',
  },
  {
    type: 'decimal',
    label: $localize`:@@field-type.decimal:Decimal number`,
    icon: 'calculate',
    group: 'numbers',
  },
  {
    type: 'money',
    label: $localize`:@@field-type.money:Money`,
    icon: 'payments',
    group: 'numbers',
  },
  { type: 'text', label: $localize`:@@field-type.text:Text`, icon: 'short_text', group: 'text' },
  {
    type: 'textarea',
    label: $localize`:@@field-type.textarea:Text area`,
    icon: 'notes',
    group: 'text',
  },
  {
    type: 'email',
    label: $localize`:@@field-type.email:Email`,
    icon: 'alternate_email',
    group: 'text',
  },
  { type: 'url', label: $localize`:@@field-type.url:URL`, icon: 'link', group: 'text' },
  { type: 'phone', label: $localize`:@@field-type.phone:Phone`, icon: 'call', group: 'text' },
  {
    type: 'date',
    label: $localize`:@@field-type.date:Date`,
    icon: 'calendar_today',
    group: 'dates',
  },
  { type: 'time', label: $localize`:@@field-type.time:Time`, icon: 'schedule', group: 'dates' },
  {
    type: 'datetime',
    label: $localize`:@@field-type.datetime:Date + time`,
    icon: 'event',
    group: 'dates',
  },
  {
    type: 'daterange',
    label: $localize`:@@field-type.daterange:Date range`,
    icon: 'date_range',
    group: 'dates',
  },
  {
    type: 'country',
    label: $localize`:@@field-type.country:Country`,
    icon: 'flag',
    group: 'lists',
  },
  {
    type: 'timezone',
    label: $localize`:@@field-type.timezone:Timezone`,
    icon: 'public',
    group: 'lists',
  },
  {
    type: 'language',
    label: $localize`:@@field-type.language:Language`,
    icon: 'translate',
    group: 'lists',
  },
  {
    type: 'currency',
    label: $localize`:@@field-type.currency:Currency`,
    icon: 'currency_exchange',
    group: 'lists',
  },
  {
    type: 'user',
    label: $localize`:@@field-type.user:User`,
    icon: 'person',
    group: 'lists',
  },
  {
    type: 'rating',
    label: $localize`:@@field-type.rating:Rating`,
    icon: 'star',
    group: 'numbers',
  },
  {
    type: 'list',
    label: $localize`:@@field-type.list:Custom list`,
    icon: 'list_alt',
    group: 'lists',
  },
  { type: 'file', label: $localize`:@@field-type.file:File`, icon: 'attach_file', group: 'other' },
  {
    type: 'heading',
    label: $localize`:@@field-type.heading:Heading text`,
    icon: 'title',
    group: 'other',
  },
];

export const FIELD_GROUPS: readonly { group: FieldGroup; label: string }[] = [
  { group: 'choices', label: $localize`:@@field-group.choices:Choices` },
  { group: 'numbers', label: $localize`:@@field-group.numbers:Numbers` },
  { group: 'text', label: $localize`:@@field-group.text:Text` },
  { group: 'dates', label: $localize`:@@field-group.dates:Dates` },
  { group: 'lists', label: $localize`:@@field-group.lists:Predefined lists` },
  { group: 'other', label: $localize`:@@field-group.other:Other` },
];

export const fieldTypeInfo = (type: FieldType): FieldTypeInfo =>
  FIELD_TYPE_INFO.find((i) => i.type === type) ?? FIELD_TYPE_INFO[0];
