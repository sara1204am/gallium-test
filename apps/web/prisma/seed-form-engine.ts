// Form Engine seeders: singleton project + component, 14 field-type catalog,
// 7 form templates, 4 sample workbench forms, 3 project catalogs, 2 services,
// plus the runtime history (fe_form_version + fe_undo_log + fe_service_form).
// Drives /form-engine workbench + dashboard "Start from a template".

import { UR, type InputJsonValue, PrismaClient } from './seed-shared';

const prisma = new PrismaClient();

// Form Engine singleton bootstrap. PLAN §2.3 — one project per Gallium instance.
const FE_PROJECT_ID = 'seed-fe-project-0000000000000000';
const FE_COMPONENT_GENERAL_ID = 'seed-fe-cmp-general-00000000000000';
// 8-char hex form UID with valid XOR checksum (see uid.ts:validateFormUid).
const FE_GENERAL_INFO_FORM_UID = '01234567';

// ─── Field types (14 core leaf types — spec §6.6) ──────────────────────────────
const FORMS_FIELD_TYPES: Array<{ code: string; label: string; icon: string }> = [
  { code: 'text', label: 'Text', icon: 'pi pi-pencil' },
  { code: 'textarea', label: 'Text area', icon: 'pi pi-align-left' },
  { code: 'number', label: 'Number', icon: 'pi pi-hashtag' },
  { code: 'select', label: 'Dropdown (one)', icon: 'pi pi-chevron-circle-down' },
  { code: 'multiselect', label: 'Dropdown (multiple)', icon: 'pi pi-list-check' },
  { code: 'radio', label: 'Radio buttons', icon: 'pi pi-circle' },
  { code: 'checkbox', label: 'Checkbox', icon: 'pi pi-check-square' },
  { code: 'datetime', label: 'Date & time', icon: 'pi pi-calendar' },
  { code: 'rating', label: 'Rating', icon: 'pi pi-star' },
  { code: 'upload', label: 'File upload', icon: 'pi pi-upload' },
  { code: 'editor', label: 'Rich text', icon: 'pi pi-file-edit' },
  { code: 'message', label: 'Message', icon: 'pi pi-info-circle' },
  { code: 'calculate', label: 'Calculation', icon: 'pi pi-calculator' },
  { code: 'hidden', label: 'Hidden', icon: 'pi pi-eye-slash' },
];

const FORMS_FIELD_TYPE_CATALOG_ID = 'seed-catalog-fieldtype-0000000000';

// ─── Sample workbench forms (ported from the prototype SCHEMA) ───────────────
// Schema shape (the `fe_workbench_form.schema` JSON contract):
//   section sentinel: { type: 'title', text: <i18n key/label>, style: 'section' }
//   leaf field:       { type, key, uid?, label, validators?, catalogCode?, ... }
type SeedI18nMap = Record<string, string>;
type SeedSchemaElement = Record<string, unknown>;
type SeedSampleForm = {
  id: string;
  uid: string;
  formId: string;
  title: string;
  titleI18n: SeedI18nMap;
  fileName: string;
  fileSize: number;
  fileType: string;
  status: string;
  role: string;
  detectedType: string | null;
  detectedLanguages: string[] | null;
  confidence: number | null;
  schema: SeedSchemaElement[];
};

const ALL_TYPES_SCHEMA: SeedSchemaElement[] = [
  { type: 'title', text: 'Text inputs', style: 'section' },
  { type: 'text', key: 'f_text', label: 'Short text' },
  { type: 'textarea', key: 'f_textarea', label: 'Long text' },
  { type: 'number', key: 'f_number', label: 'Number' },
  { type: 'masked-text', key: 'f_masked', label: 'Masked text', settings: { mask: '(999) 999-9999' } },
  { type: 'datetime', key: 'f_datetime', label: 'Date & time', showTime: true },
  { type: 'time', key: 'f_time', label: 'Time' },

  { type: 'title', text: 'Choices', style: 'section' },
  { type: 'select', key: 'f_select', label: 'Dropdown', options: [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }] },
  { type: 'multiselect', key: 'f_multiselect', label: 'Multi-select', options: [{ value: 'x', label: 'X' }, { value: 'y', label: 'Y' }] },
  { type: 'radio', key: 'f_radio', label: 'Radio', options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] },
  { type: 'checkbox', key: 'f_checkbox', label: 'Checkbox' },
  { type: 'autocomplete', key: 'f_autocomplete', label: 'Autocomplete', options: [{ value: 'red', label: 'Red' }, { value: 'blue', label: 'Blue' }] },
  { type: 'select-input', key: 'f_select_input', label: 'Cascading select', options: [{ value: 'p', label: 'Parent' }, { value: 'c', label: 'Child' }] },
  { type: 'slider', key: 'f_slider', label: 'Slider', settings: { min: 0, max: 100, step: 5 } },
  { type: 'rating', key: 'f_rating', label: 'Rating' },

  { type: 'title', text: 'Media & special', style: 'section' },
  { type: 'upload', key: 'f_upload', label: 'File upload', formats: ['application/pdf', 'image/*'] },
  { type: 'multiple-upload', key: 'f_multi_upload', label: 'Multiple files' },
  { type: 'map', key: 'f_map', label: 'Location (map)', settings: { zoom: 13, geocode: true } },
  { type: 'editor', key: 'f_editor', label: 'Rich text' },
  { type: 'message', key: 'f_message', label: 'Note', text: 'This is an informational message block.', severity: 'info' },
  { type: 'calculate', key: 'f_calc', label: 'Computed (number × 2)', calculation: '{f_number} * 2' },
  { type: 'hidden', key: 'f_hidden', label: 'Hidden', default: 'kept-in-state' },

  { type: 'title', text: 'Layout containers', style: 'section' },
  { type: 'row', fields: [
    { type: 'text', key: 'c_city', label: 'City' },
    { type: 'text', key: 'c_zip', label: 'ZIP' },
  ] },
  { type: 'column', columns: [
    { fields: [{ type: 'text', key: 'c_col_a', label: 'Col A' }] },
    { fields: [{ type: 'text', key: 'c_col_b', label: 'Col B' }] },
  ] },
  { type: 'accordion', items: [
    { header: 'More details', fields: [{ type: 'text', key: 'c_nickname', label: 'Nickname' }] },
  ] },
  { type: 'tabs', tabs: [
    { key: 't1', header: 'Tab A', fields: [{ type: 'text', key: 'c_tab_a', label: 'In Tab A' }] },
    { key: 't2', header: 'Tab B', fields: [{ type: 'number', key: 'c_tab_b', label: 'In Tab B' }] },
  ] },
  { type: 'wizard', steps: [
    { key: 'w1', label: 'Step 1', fields: [{ type: 'text', key: 'c_wf1', label: 'Wizard 1' }] },
    { key: 'w2', label: 'Step 2', fields: [{ type: 'text', key: 'c_wf2', label: 'Wizard 2' }] },
  ] },
];

const JOB_APPLICATION_SCHEMA: SeedSchemaElement[] = [
  { type: 'title', text: 'Personal information', style: 'section' },
  { type: 'text', key: 'full_name', label: 'Full name', validators: { required: true } },
  { type: 'text', key: 'email', label: 'Email', validators: { required: true } },
  { type: 'masked-text', key: 'phone', label: 'Phone', settings: { mask: '(999) 999-9999' } },
  { type: 'title', text: 'Position', style: 'section' },
  { type: 'select', key: 'position', label: 'Position applying for', validators: { required: true }, options: [{ value: 'eng', label: 'Engineer' }, { value: 'des', label: 'Designer' }, { value: 'pm', label: 'Product Manager' }] },
  { type: 'slider', key: 'experience', label: 'Years of experience', settings: { min: 0, max: 30, step: 1 } },
  { type: 'datetime', key: 'start_date', label: 'Earliest start date', showTime: false },
  { type: 'time', key: 'available_from', label: 'Available from (time)' },
  { type: 'upload', key: 'resume', label: 'Résumé (PDF)', formats: ['application/pdf'] },
  { type: 'textarea', key: 'cover_letter', label: 'Cover letter' },
  { type: 'checkbox', key: 'certify', label: 'I certify the information is accurate', validators: { required: true } },
];

const EVENT_REGISTRATION_SCHEMA: SeedSchemaElement[] = [
  { type: 'title', text: 'Attendee', style: 'section' },
  { type: 'text', key: 'name', label: 'Name', validators: { required: true } },
  { type: 'text', key: 'email', label: 'Email', validators: { required: true } },
  { type: 'radio', key: 'ticket', label: 'Ticket type', validators: { required: true }, options: [{ value: 'std', label: 'Standard' }, { value: 'vip', label: 'VIP' }] },
  { type: 'number', key: 'guests', label: 'Number of guests' },
  { type: 'multiselect', key: 'dietary', label: 'Dietary restrictions', options: [{ value: 'veg', label: 'Vegetarian' }, { value: 'vegan', label: 'Vegan' }, { value: 'gf', label: 'Gluten-free' }] },
  { type: 'time', key: 'arrival', label: 'Expected arrival time' },
  { type: 'map', key: 'pickup', label: 'Pickup location', settings: { zoom: 12, geocode: true } },
  { type: 'textarea', key: 'requests', label: 'Special requests' },
];

const CUSTOMER_FEEDBACK_SCHEMA: SeedSchemaElement[] = [
  { type: 'title', text: 'Your feedback', style: 'section' },
  { type: 'text', key: 'name', label: 'Name' },
  { type: 'select', key: 'product', label: 'Which product?', options: [{ value: 'a', label: 'Product A' }, { value: 'b', label: 'Product B' }] },
  { type: 'rating', key: 'satisfaction', label: 'Overall satisfaction', validators: { required: true } },
  { type: 'slider', key: 'nps', label: 'How likely to recommend? (0-10)', settings: { min: 0, max: 10, step: 1 } },
  { type: 'radio', key: 'recommend', label: 'Would you recommend us?', options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] },
  { type: 'autocomplete', key: 'source', label: 'How did you hear about us?', options: [{ value: 'web', label: 'Web search' }, { value: 'friend', label: 'A friend' }, { value: 'ad', label: 'Advertisement' }] },
  { type: 'textarea', key: 'comments', label: 'Comments' },
  { type: 'checkbox', key: 'follow_up', label: 'OK to follow up with me' },
];

const SAMPLE_WORKBENCH_FORMS: SeedSampleForm[] = [
  {
    id: 'seed-fe-form-alltypes-0000000000',
    uid: 'a11f1e1d',
    formId: 'all_field_types',
    title: 'All Field Types',
    titleI18n: { en: 'All Field Types' },
    fileName: 'all_field_types_seed.json',
    fileSize: 0,
    fileType: 'application/json',
    status: 'ready',
    role: 'data-collection',
    detectedType: 'sample',
    detectedLanguages: ['en'],
    confidence: 1.0,
    schema: ALL_TYPES_SCHEMA,
  },
  {
    id: 'seed-fe-form-jobapp-00000000000',
    uid: 'b0b00b01',
    formId: 'job_application',
    title: 'Job Application',
    titleI18n: { en: 'Job Application' },
    fileName: 'job_application_seed.json',
    fileSize: 0,
    fileType: 'application/json',
    status: 'ready',
    role: 'data-collection',
    detectedType: 'application',
    detectedLanguages: ['en'],
    confidence: 1.0,
    schema: JOB_APPLICATION_SCHEMA,
  },
  {
    id: 'seed-fe-form-eventreg-000000000',
    uid: 'e0e0e002',
    formId: 'event_registration',
    title: 'Event Registration',
    titleI18n: { en: 'Event Registration' },
    fileName: 'event_registration_seed.json',
    fileSize: 0,
    fileType: 'application/json',
    status: 'ready',
    role: 'data-collection',
    detectedType: 'registration',
    detectedLanguages: ['en'],
    confidence: 1.0,
    schema: EVENT_REGISTRATION_SCHEMA,
  },
  {
    id: 'seed-fe-form-feedback-000000000',
    uid: FE_GENERAL_INFO_FORM_UID,
    formId: 'customer_feedback',
    title: 'Customer Feedback',
    titleI18n: { en: 'Customer Feedback' },
    fileName: 'customer_feedback_seed.json',
    fileSize: 0,
    fileType: 'application/json',
    status: 'ready',
    role: 'data-collection',
    detectedType: 'survey',
    detectedLanguages: ['en'],
    confidence: 1.0,
    schema: CUSTOMER_FEEDBACK_SCHEMA,
  },
];

// ─── Project-scope catalogs referenced by seeded form schemas ──────────────────
type SeedCatalogOption = { code: string; labelEn: string; labelEs?: string };
type SeedProjectCatalog = {
  id: string;
  code: string;
  name: string;
  description: string;
  feUid: string;
  items: SeedCatalogOption[];
};

const FE_PROJECT_CATALOGS: SeedProjectCatalog[] = [
  {
    id: 'seed-cat-yesno-00000000000000000',
    code: 'YES_NO',
    name: 'Yes / No',
    description: 'Standard yes/no answer set.',
    feUid: 'a1b2c3d0',
    items: [
      { code: 'yes', labelEn: 'Yes', labelEs: 'Sí' },
      { code: 'no', labelEn: 'No', labelEs: 'No' },
    ],
  },
  {
    id: 'seed-cat-application-types-000000',
    code: 'APPLICATION_TYPES',
    name: 'Application Types',
    description: 'New, renewal, replacement, change of name/address.',
    feUid: 'e4f50617',
    items: [
      { code: 'new', labelEn: 'New license' },
      { code: 'renewal', labelEn: 'Renewal' },
      { code: 'replacement', labelEn: 'Replacement of lost / stolen license' },
      { code: 'change_name', labelEn: 'Change of name' },
      { code: 'change_address', labelEn: 'Change of address' },
    ],
  },
  {
    id: 'seed-cat-id-documents-0000000000',
    code: 'ID_DOCUMENTS',
    name: 'ID Documents',
    description: 'US-recognized identification documents.',
    feUid: '2c4e6a80',
    items: [
      { code: 'passport', labelEn: 'US Passport' },
      { code: 'birth_cert', labelEn: 'Birth certificate' },
      { code: 'state_id', labelEn: 'State-issued ID' },
      { code: 'permanent_resident', labelEn: 'Permanent resident card' },
      { code: 'naturalization', labelEn: 'Certificate of naturalization' },
      { code: 'consular_report', labelEn: 'Consular report of birth abroad' },
    ],
  },
];

// ─── Template gallery (Dashboard "Start from a template") ──────────────────────
type SeedTemplateCategory = {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
};

const FE_TEMPLATE_CATEGORIES: SeedTemplateCategory[] = [
  { id: 'seed-tplcat-basics-00000000000000', name: 'Intake', slug: 'basics', sortOrder: 10 },
  { id: 'seed-tplcat-hr-000000000000000000', name: 'Operations', slug: 'hr', sortOrder: 20 },
  { id: 'seed-tplcat-surveys-0000000000000', name: 'Surveys', slug: 'surveys', sortOrder: 30 },
  { id: 'seed-tplcat-events-00000000000000', name: 'Events', slug: 'events', sortOrder: 40 },
  { id: 'seed-tplcat-operations-000000000', name: 'Safety', slug: 'operations', sortOrder: 50 },
  { id: 'seed-tplcat-health-00000000000000', name: 'Health', slug: 'health', sortOrder: 60 },
];

type SeedTemplate = {
  id: string;
  slug: string;
  name: string;
  description: string;
  categoryId: string;
  fields: SeedSchemaElement[];
};

const TPL_GENERAL_INFO: SeedSchemaElement[] = [
  { type: 'title', text: 'Identity', style: 'section' },
  { type: 'text', key: 'first_name', label: 'First name', validators: { required: true } },
  { type: 'text', key: 'last_name', label: 'Last name', validators: { required: true } },
  { type: 'datetime', key: 'date_of_birth', label: 'Date of birth', showTime: false },
  { type: 'title', text: 'Contact', style: 'section' },
  { type: 'text', key: 'email', label: 'Email' },
  { type: 'text', key: 'phone', label: 'Phone' },
  { type: 'textarea', key: 'address', label: 'Address' },
];

const TPL_EMPLOYEE_ONBOARDING: SeedSchemaElement[] = [
  { type: 'title', text: 'New Hire', style: 'section' },
  { type: 'text', key: 'full_name', label: 'Full name', validators: { required: true } },
  { type: 'text', key: 'position', label: 'Position', validators: { required: true } },
  { type: 'datetime', key: 'start_date', label: 'Start date', validators: { required: true }, showTime: false },
  { type: 'text', key: 'department', label: 'Department' },
  { type: 'text', key: 'manager', label: 'Manager' },
  { type: 'upload', key: 'id_document', label: 'ID document', formats: ['application/pdf', 'image/*'] },
];

const TPL_CUSTOMER_FEEDBACK: SeedSchemaElement[] = [
  { type: 'title', text: 'Your experience', style: 'section' },
  { type: 'rating', key: 'overall_satisfaction', label: 'Overall satisfaction', validators: { required: true } },
  { type: 'number', key: 'nps_score', label: 'How likely are you to recommend us? (0-10)', step: 1 },
  { type: 'textarea', key: 'what_worked_well', label: 'What worked well?' },
  { type: 'textarea', key: 'what_to_improve', label: 'What could we improve?' },
  { type: 'radio', key: 'contact_me', label: 'May we contact you to follow up?', catalogCode: 'a1b2c3d0' },
  { type: 'text', key: 'contact_email', label: 'Email', validators: { relevant: '${contact_me} = "yes"' } },
];

const TPL_EVENT_REGISTRATION: SeedSchemaElement[] = [
  { type: 'title', text: 'Attendee', style: 'section' },
  { type: 'text', key: 'attendee_name', label: 'Attendee name', validators: { required: true } },
  { type: 'text', key: 'email', label: 'Email', validators: { required: true } },
  { type: 'text', key: 'company', label: 'Company / organization' },
  { type: 'title', text: 'Preferences', style: 'section' },
  { type: 'textarea', key: 'dietary_restrictions', label: 'Dietary restrictions' },
  { type: 'textarea', key: 'accessibility_needs', label: 'Accessibility needs' },
];

const TPL_INCIDENT_REPORT: SeedSchemaElement[] = [
  { type: 'title', text: 'When & where', style: 'section' },
  { type: 'datetime', key: 'incident_date', label: 'Incident date & time', validators: { required: true } },
  { type: 'text', key: 'location', label: 'Location', validators: { required: true } },
  { type: 'title', text: 'Details', style: 'section' },
  { type: 'text', key: 'reporter_name', label: 'Reporter name', validators: { required: true } },
  { type: 'rating', key: 'severity', label: 'Severity (1-5)' },
  { type: 'textarea', key: 'description', label: 'Description', validators: { required: true } },
  { type: 'upload', key: 'photos', label: 'Photos', formats: ['image/*'] },
];

const TPL_MEDICAL_INTAKE: SeedSchemaElement[] = [
  { type: 'title', text: 'Patient', style: 'section' },
  { type: 'text', key: 'patient_name', label: 'Patient name', validators: { required: true } },
  { type: 'datetime', key: 'dob', label: 'Date of birth', validators: { required: true }, showTime: false },
  { type: 'title', text: 'Medical history', style: 'section' },
  { type: 'textarea', key: 'allergies', label: 'Known allergies' },
  { type: 'textarea', key: 'medications', label: 'Current medications' },
  { type: 'textarea', key: 'symptoms', label: 'Current symptoms' },
  { type: 'radio', key: 'consent_treatment', label: 'I consent to treatment', validators: { required: true }, catalogCode: 'a1b2c3d0' },
];

const TPL_VISIT_LOG: SeedSchemaElement[] = [
  { type: 'title', text: 'Visit', style: 'section' },
  { type: 'datetime', key: 'visit_date', label: 'Visit date', validators: { required: true } },
  { type: 'text', key: 'visited_by', label: 'Visited by', validators: { required: true } },
  { type: 'textarea', key: 'notes', label: 'Notes' },
  { type: 'rating', key: 'progress', label: 'Progress (1-5)' },
];

const FE_TEMPLATES: SeedTemplate[] = [
  { id: 'seed-tpl-general-info-000000000000', slug: 'general-information', name: 'General Information', description: 'Basic personal information collection — name, contact, address.', categoryId: 'seed-tplcat-basics-00000000000000', fields: TPL_GENERAL_INFO },
  { id: 'seed-tpl-employee-onboarding-0000', slug: 'employee-onboarding', name: 'Employee Onboarding', description: 'New-hire intake with role, start date, and supporting documents.', categoryId: 'seed-tplcat-hr-000000000000000000', fields: TPL_EMPLOYEE_ONBOARDING },
  { id: 'seed-tpl-customer-feedback-000000', slug: 'customer-feedback', name: 'Customer Feedback', description: 'Satisfaction survey with NPS and free-form comments.', categoryId: 'seed-tplcat-surveys-0000000000000', fields: TPL_CUSTOMER_FEEDBACK },
  { id: 'seed-tpl-event-registration-00000', slug: 'event-registration', name: 'Event Registration', description: 'Conference / workshop attendee registration with preferences.', categoryId: 'seed-tplcat-events-00000000000000', fields: TPL_EVENT_REGISTRATION },
  { id: 'seed-tpl-incident-report-00000000', slug: 'incident-report', name: 'Incident Report', description: 'Detailed incident logging — what, when, where, who, attachments.', categoryId: 'seed-tplcat-operations-000000000', fields: TPL_INCIDENT_REPORT },
  { id: 'seed-tpl-medical-intake-0000000000', slug: 'medical-intake', name: 'Medical Intake', description: 'Patient intake with history, allergies, medications, consent.', categoryId: 'seed-tplcat-health-00000000000000', fields: TPL_MEDICAL_INTAKE },
  { id: 'seed-tpl-visit-log-00000000000000', slug: 'visit-log', name: 'Visit Log', description: 'Short follow-up visit log with notes and progress rating.', categoryId: 'seed-tplcat-basics-00000000000000', fields: TPL_VISIT_LOG },
];

// ─── Services (runtime distribution metadata) ──────────────────────────────────
// The Services screen was removed in R4 but `fe_service` is kept so a
// published package can carry tab grouping metadata. Seed 2 services on the
// default component; leave `fe_service_form` empty (populated by seedFormEngineRuntime).
type SeedFeService = {
  id: string;
  name: string;
  tabLabel: string;
  color: string;
  icon: string;
  isDefault: boolean;
};

const FE_SERVICES: SeedFeService[] = [
  { id: 'seed-fe-service-intake-0000000000', name: 'Intake',     tabLabel: 'Intake',     color: '#4f46e5', icon: 'pi pi-user-plus', isDefault: true  },
  { id: 'seed-fe-service-followup-00000000', name: 'Follow-up',  tabLabel: 'Follow-up',  color: '#0f766e', icon: 'pi pi-replay',    isDefault: false },
];

async function seedFormEngineCatalogs(): Promise<void> {
  for (const cat of FE_PROJECT_CATALOGS) {
    const feOptions = cat.items.map((opt, idx) => ({
      value: opt.code,
      label: opt.labelEs ? { en: opt.labelEn, es: opt.labelEs } : { en: opt.labelEn },
      // Deterministic 8-hex per option (catalog feUid + 2-hex index slot) so
      // re-running the seed doesn't churn ids. Padded `idx` keeps it unique.
      uid: `${cat.feUid.slice(0, 6)}${String(idx).padStart(2, '0')}`,
    }));
    await prisma.catalog.upsert({
      where: { id: cat.id },
      update: { name: cat.name, description: cat.description, feOptions: feOptions as InputJsonValue, updatedAt: Date.now() },
      create: {
        id: cat.id, code: cat.code, name: cat.name, description: cat.description,
        scope: 'project', projectId: FE_PROJECT_ID, feUid: cat.feUid, feEditable: true,
        feComponentId: FE_COMPONENT_GENERAL_ID, feTitle: cat.name,
        feOptions: feOptions as InputJsonValue, updatedAt: Date.now(),
      },
    });

    for (let i = 0; i < cat.items.length; i++) {
      const opt = cat.items[i]!;
      const labelTranslations: Record<string, string> = { en: opt.labelEn };
      if (opt.labelEs) labelTranslations.es = opt.labelEs;
      const itemId = `seed-ci-${cat.feUid}-${String(i).padStart(2, '0')}`;
      await prisma.catalog_item.upsert({
        where: { catalogId_code: { catalogId: cat.id, code: opt.code } },
        update: { label: opt.labelEn, labelTranslations: labelTranslations as InputJsonValue, sortOrder: i, updatedAt: Date.now() },
        create: {
          id: itemId, catalogId: cat.id, code: opt.code, label: opt.labelEn,
          labelTranslations: labelTranslations as InputJsonValue, sortOrder: i, active: true, updatedAt: Date.now(),
        },
      });
    }
  }
}

async function seedFormEngineTemplates(): Promise<void> {
  for (const cat of FE_TEMPLATE_CATEGORIES) {
    await prisma.form_template_category.upsert({
      where: { id: cat.id },
      update: { name: cat.name, sortOrder: cat.sortOrder },
      create: { id: cat.id, name: cat.name, slug: cat.slug, sortOrder: cat.sortOrder },
    });
  }

  for (const tpl of FE_TEMPLATES) {
    await prisma.form_template.upsert({
      where: { id: tpl.id },
      update: { name: tpl.name, description: tpl.description, categoryId: tpl.categoryId, fields: tpl.fields as InputJsonValue, updatedAt: Date.now() },
      create: {
        id: tpl.id, slug: tpl.slug, name: tpl.name, description: tpl.description, categoryId: tpl.categoryId,
        fields: tpl.fields as InputJsonValue, catalogs: {}, columns: [], updatedAt: Date.now(),
      },
    });
  }
}

async function seedFormEngineServices(): Promise<void> {
  for (const svc of FE_SERVICES) {
    await prisma.fe_service.upsert({
      where: { id: svc.id },
      update: { name: svc.name, tabLabel: svc.tabLabel, color: svc.color, icon: svc.icon, isDefault: svc.isDefault, updatedAt: Date.now() },
      create: {
        id: svc.id, projectId: FE_PROJECT_ID, componentId: FE_COMPONENT_GENERAL_ID,
        name: svc.name, tabLabel: svc.tabLabel, color: svc.color, icon: svc.icon, isDefault: svc.isDefault, updatedAt: Date.now(),
      },
    });
  }
}

export async function seedFormEngine(): Promise<void> {
  // Singleton project.
  await prisma.fe_project.upsert({
    where: { id: FE_PROJECT_ID },
    update: { updatedAt: Date.now() },
    create: {
      id: FE_PROJECT_ID, name: 'Gallium Forms', code: 'gallium',
      description: 'Default Form Engine project (singleton).',
      languages: ['en'], defaultLanguage: 'en',
      activeComponentId: FE_COMPONENT_GENERAL_ID, updatedAt: Date.now(),
    },
  });

  // "General" component.
  await prisma.fe_component.upsert({
    where: { id: FE_COMPONENT_GENERAL_ID },
    update: { updatedAt: Date.now() },
    create: {
      id: FE_COMPONENT_GENERAL_ID, projectId: FE_PROJECT_ID, name: 'General',
      description: 'Default component bundled with the seed project.',
      icon: '', color: '', commonFields: [], active: true, updatedAt: Date.now(),
    },
  });

  // Ensure activeComponentId points at the seeded component (in case it was
  // cleared by a previous run before the component existed).
  await prisma.fe_project.update({
    where: { id: FE_PROJECT_ID },
    data: { activeComponentId: FE_COMPONENT_GENERAL_ID, updatedAt: Date.now() },
  });

  // Field-type catalog (14 core types — spec §6.6).
  await prisma.catalog.upsert({
    where: { id: FORMS_FIELD_TYPE_CATALOG_ID },
    update: { updatedAt: Date.now() },
    create: {
      id: FORMS_FIELD_TYPE_CATALOG_ID, code: 'FORMS_FIELD_TYPE',
      name: 'Form field types',
      description: 'The core leaf-field types the Form Engine can render.',
      feEditable: false, updatedAt: Date.now(),
    },
  });
  for (let i = 0; i < FORMS_FIELD_TYPES.length; i++) {
    const ft = FORMS_FIELD_TYPES[i];
    if (!ft) continue;
    await prisma.catalog_item.upsert({
      where: { catalogId_code: { catalogId: FORMS_FIELD_TYPE_CATALOG_ID, code: ft.code } },
      update: { label: ft.label, sortOrder: i, objectField: { icon: ft.icon }, updatedAt: Date.now() },
      create: {
        id: `seed-item-fieldtype-${ft.code}`.padEnd(34, '0').slice(0, 34),
        catalogId: FORMS_FIELD_TYPE_CATALOG_ID, code: ft.code, label: ft.label,
        sortOrder: i, objectField: { icon: ft.icon }, updatedAt: Date.now(),
      },
    });
  }

  // Clean ALL existing example/workbench forms for the project (fresh slate) so
  // re-seeding replaces — not accumulates — the samples. Child rows
  // (versions / drafts / service-form links) cascade on delete.
  const existingForms = await prisma.fe_workbench_form.findMany({
    where: { projectId: FE_PROJECT_ID }, select: { id: true },
  });
  if (existingForms.length > 0) {
    await prisma.fe_workbench_form.deleteMany({
      where: { id: { in: existingForms.map((f) => f.id) } },
    });
  }

  // The 4 sample workbench forms (one exercises every field type + container).
  for (const form of SAMPLE_WORKBENCH_FORMS) {
    await prisma.fe_workbench_form.upsert({
      where: { id: form.id },
      // Refresh the schema on every seed run so updates to the seeded forms
      // (e.g. fixing `catalogCode` to use the catalog's feUid) actually
      // propagate to the existing dev DB on re-run.
      update: {
        schema: form.schema as InputJsonValue,
        title: form.title,
        titleI18n: form.titleI18n as InputJsonValue,
        fieldCount: form.schema.filter((el) => el.type !== 'title').length,
        updatedAt: Date.now(),
      },
      create: {
        id: form.id, projectId: FE_PROJECT_ID, componentId: FE_COMPONENT_GENERAL_ID,
        formId: form.formId, title: form.title, titleI18n: form.titleI18n as InputJsonValue,
        uid: form.uid, fileName: form.fileName, fileSize: form.fileSize, fileType: form.fileType,
        status: form.status, role: form.role,
        detectedType: form.detectedType,
        detectedLanguages: (form.detectedLanguages ?? undefined) as InputJsonValue | undefined,
        confidence: form.confidence,
        fieldCount: form.schema.filter((el) => el.type !== 'title').length,
        schema: form.schema as InputJsonValue,
        columns: [], choiceLists: {}, choiceListMeta: {}, updatedAt: Date.now(),
      },
    });
  }

  await seedFormEngineCatalogs();
  await seedFormEngineTemplates();
  await seedFormEngineServices();
}

// Runtime history: fe_form_version (v1 snapshot) + fe_undo_log (publish op) +
// fe_service_form (workbench→service links). Idempotent.
export async function seedFormEngineRuntime(): Promise<void> {
  const workbenchForms = await prisma.fe_workbench_form.findMany({ select: { id: true, schema: true } });
  const services = await prisma.fe_service.findMany({ select: { id: true } });
  if (workbenchForms.length === 0 || services.length === 0) {
    console.log('  ⚠ skip FE runtime (no workbench forms or services)');
    return;
  }

  for (let i = 0; i < workbenchForms.length; i++) {
    const f = workbenchForms[i]!;
    const versionId = `seed-fev-${i.toString().padStart(2, '0')}-00000000000000000000`.slice(0, 50);
    await prisma.fe_form_version.upsert({
      where: { id: versionId },
      update: {},
      create: {
        id: versionId, formId: f.id, version: 1,
        schema: f.schema as InputJsonValue,
        columns: [] as InputJsonValue, choiceLists: {} as InputJsonValue,
        label: 'Initial version', notes: 'Auto-seeded baseline version.',
        changeSummary: { changedFields: [] } as InputJsonValue,
        createdBy: UR.admin,
      },
    });

    const undoId = `seed-feul-${i.toString().padStart(2, '0')}-00000000000000000000`.slice(0, 50);
    await prisma.fe_undo_log.upsert({
      where: { id: undoId },
      update: {},
      create: {
        id: undoId, formId: f.id, userId: UR.admin, userName: 'Admin Local',
        opType: 'publish', description: 'Initial publish of seeded form.', isUndone: false,
      },
    });
  }

  // fe_service_form: link the first 2 workbench forms to FE_SERVICES.
  const intake = services.find((s) => s.id === 'seed-fe-service-intake-0000000000');
  const followup = services.find((s) => s.id === 'seed-fe-service-followup-00000000');
  const links: Array<{ serviceId: string; formId: string }> = [];
  if (intake && workbenchForms[0])   links.push({ serviceId: intake.id,   formId: workbenchForms[0]!.id });
  if (followup && workbenchForms[1]) links.push({ serviceId: followup.id, formId: workbenchForms[1]!.id });
  for (const l of links) {
    await prisma.fe_service_form.upsert({
      where: { serviceId_formId: { serviceId: l.serviceId, formId: l.formId } },
      update: {},
      create: l,
    });
  }
}
