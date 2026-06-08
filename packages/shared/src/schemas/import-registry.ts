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

// ─── Multi-level import ──────────────────────────────────────────────────────
export type ImportLevel = 'SINGLE' | 'MULTI';
export type FkLookupStrategy = 'byId' | 'bySlug' | 'byCode';
export type DuplicateStrategy = 'skip' | 'overwrite' | 'merge' | 'error';
export type FileEncoding = 'utf-8' | 'latin1' | 'windows-1252';
export type ValidationStatus = 'PENDING' | 'VALIDATED' | 'FAILED';

export interface ImportChildDef {
  entityType: string;
  label: string;
  cardinality: '1:1' | '1:N';
  fkColumn: string;
  parentLookup: 'id';
  fkRequiresExistingRecord: boolean;
  fkLookupStrategy?: FkLookupStrategy;
}

export interface ImportParentChildDef {
  parent: { entityType: string; keyColumn: string };
  child: ImportChildDef;
  label: string;
}

export const IMPORT_PARENT_CHILD_PAIRS: ImportParentChildDef[] = [
  {
    parent: { entityType: 'beneficiary', keyColumn: 'email' },
    child: {
      entityType: 'person_account', label: 'Portal account', cardinality: '1:1',
      fkColumn: 'beneficiaryId', parentLookup: 'id',
      fkRequiresExistingRecord: false,
    },
    label: 'Beneficiario + cuenta de portal',
  },
  {
    parent: { entityType: 'beneficiary', keyColumn: 'email' },
    child: {
      entityType: 'beneficiary_form_assignment', label: 'Form assignment', cardinality: '1:N',
      fkColumn: 'formDefinitionId', parentLookup: 'id',
      fkRequiresExistingRecord: true,
      fkLookupStrategy: 'bySlug',
    },
    label: 'Beneficiario + asignación de formulario',
  },
  {
    parent: { entityType: 'office', keyColumn: 'code' },
    child: {
      entityType: 'user_office', label: 'Staff assignment', cardinality: '1:N',
      fkColumn: 'officeId', parentLookup: 'id',
      fkRequiresExistingRecord: false,
    },
    label: 'Oficina + asignación de personal',
  },
];

// ─── AI feature toggles (admin settings) ─────────────────────────────────────
export interface DataImportAiSettings {
  headerNormalization: boolean;
  qualityReport: boolean;
  errorExplanation: boolean;
  maxInputSampleSize: number;
  optOutPii: boolean;
}

export const DEFAULT_AI_SETTINGS: DataImportAiSettings = {
  headerNormalization: true,
  qualityReport: true,
  errorExplanation: true,
  maxInputSampleSize: 50,
  optOutPii: false,
};

// ─── Wizard state machine ───────────────────────────────────────────────────
export type WizardStep = 'select' | 'upload' | 'mapping' | 'preview' | 'done';
export type FileFormat = 'csv' | 'xlsx';

// ─── Service contracts (DTOs, shared between web route handlers and worker via JSON) ──
export interface DataImportRowError {
  field: string;
  message: string;
  code: string;
}

export interface DataImportRowResult {
  rowIndex: number;
  status: 'PENDING' | 'VALIDATED' | 'INVALID' | 'DONE' | 'FAILED';
  operation?: 'CREATE' | 'UPDATE';
  entityId?: string;
  error?: string;
  fieldErrors?: DataImportRowError[];
  rawData?: Record<string, unknown> | null;
  diffJson?: Record<string, { from: unknown; to: unknown }>;
}

export interface DataImportValidationReport {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  sampleErrors: DataImportRowError[];
}

export interface DataImportQualityReport {
  completeness: Record<string, number>;
  anomalies: Array<{
    field: string;
    type: 'wrong_format' | 'unusual_value' | 'outlier' | 'enum_violation';
    count: number;
    examples: string[];
    suggestion: string;
  }>;
  typeCoercion?: Array<{
    field: string;
    detectedType: string;
    sampleValues: string[];
    suggestedFormat: string;
  }>;
  summary: string;
}

export interface DataImportErrorExplanation {
  explanations: Array<{
    pattern: string;
    affectedRows: number;
    examples: Array<{
      rowIndex: number;
      problematicValue: string;
      explanation: string;
      suggestion?: string;
    }>;
    fixableAutomatically: boolean;
    fixSuggestion?: string;
  }>;
  overallSummary: string;
}
