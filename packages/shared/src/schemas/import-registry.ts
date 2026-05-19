export type ImportFieldType = 'string' | 'number' | 'date' | 'boolean';

export interface ImportFieldDef {
  name: string;
  label: string;
  type: ImportFieldType;
  required?: boolean;
  unique?: boolean;
  helpText?: string;
}

export interface ImportEntityDef {
  entityType: string;
  label: string;
  description?: string;
  fields: ImportFieldDef[];
}

export const IMPORTABLE_MODELS: string[] = [
  'beneficiary',
  'user',
  'office',
  'catalog_item',
  'address_book',
];

const ADDRESS_BOOK_FIELDS: ImportFieldDef[] = [
  { name: 'firstName',          label: 'First Name',          type: 'string',  required: true },
  { name: 'lastName',           label: 'Last Name',           type: 'string',  required: true },
  { name: 'email',              label: 'Email',               type: 'string',  unique: true,  helpText: 'Must be a valid email address' },
  { name: 'phone',              label: 'Phone',               type: 'string',  helpText: 'Primary phone number (E.164 recommended)' },
  { name: 'organization',       label: 'Organization',        type: 'string' },
  { name: 'address',            label: 'Address',             type: 'string',  helpText: 'Full street address; will be geocoded automatically' },
  { name: 'contactTypeCt',      label: 'Contact Type',        type: 'string',  helpText: 'Catalog code for contact type' },
  { name: 'jobCt',              label: 'Job / Role',          type: 'string',  helpText: 'Catalog code for job or role' },
  { name: 'officeId',           label: 'Office ID',           type: 'string' },
  { name: 'notes',              label: 'Notes',               type: 'string' },
  { name: 'tags',               label: 'Tags',                type: 'string',  helpText: 'Comma-separated list of tags' },
  { name: 'languagePref',       label: 'Language Preference', type: 'string',  helpText: 'BCP-47 language tag (e.g. es, en, fr)' },
  { name: 'accessibilityNotes', label: 'Accessibility Notes', type: 'string' },
  { name: 'consentGiven',       label: 'Consent Given',       type: 'boolean', helpText: 'true / false — whether the contact gave data consent' },
  { name: 'consentDate',        label: 'Consent Date',        type: 'date',    helpText: 'ISO 8601 date (YYYY-MM-DD)' },
  { name: 'followUpAt',         label: 'Follow-up Date',      type: 'date',    helpText: 'ISO 8601 date (YYYY-MM-DD)' },
];

const ENTITY_DEFS: ImportEntityDef[] = [
  {
    entityType: 'address_book',
    label: 'Address Book',
    description: 'Import contacts into the address book. Duplicate detection uses email as the unique key.',
    fields: ADDRESS_BOOK_FIELDS,
  },
];

const ENTITY_MAP = new Map<string, ImportEntityDef>(
  ENTITY_DEFS.map((d) => [d.entityType, d]),
);

export function getEntityDef(entityType: string): ImportEntityDef | undefined {
  return ENTITY_MAP.get(entityType);
}

export function getUniqueFields(entityType: string): ImportFieldDef[] {
  return ENTITY_MAP.get(entityType)?.fields.filter((f) => f.unique) ?? [];
}
