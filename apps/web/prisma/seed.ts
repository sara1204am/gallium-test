// Tier 1 init seed — idempotent.
// Seeds the minimum needed for auth + Casbin + DMS read to function in dev:
//   1. Default admin user (admin@ga10.local / Admin123!Admin)
//   2. Default admin role + role_mapping
//   3. Default office (HQ) + user_office membership
//   4. Canonical Casbin policies
//   5. Default dms_def + 4 sample dms rows (with real MinIO objects)
//
// Stable seed IDs prefixed `seed-` so re-runs upsert the same rows.
import { type Prisma, PrismaClient } from '@prisma/client';
import type { InputJsonValue } from '@prisma/client/runtime/library';
import bcrypt from 'bcryptjs';
import { storage } from '../src/server/storage';

const prisma = new PrismaClient();

const ADMIN_USER_ID = 'seed-user-admin-0000000000000000';
const ADMIN_ROLE_ID = 'seed-role-admin-0000000000000000';
const VIEWER_ROLE_ID = 'seed-role-viewer-000000000000000';
const HQ_OFFICE_ID = 'seed-office-hq-00000000000000000';
const ADMIN_ROLE_MAPPING_ID = 'seed-rolemap-admin-00000000000000';
const ADMIN_USER_OFFICE_ID = 'seed-useroff-admin-00000000000000';
const DMS_DEF_GENERAL_ID = 'seed-dmsdef-general-0000000000000';

// Form Engine singleton bootstrap. PLAN §2.3 — one project per Gallium instance.
const FE_PROJECT_ID = 'seed-fe-project-0000000000000000';
const FE_COMPONENT_GENERAL_ID = 'seed-fe-cmp-general-00000000000000';
// 8-char hex form UID with valid XOR checksum (see uid.ts:validateFormUid).
const FE_GENERAL_INFO_FORM_UID = '01234567';

const ADMIN_EMAIL = 'admin@ga10.local';
const ADMIN_PASSWORD = 'Admin123!Admin';

// Canonical Casbin policies.
// ptype='p' policy rule: subject (v0), object (v1), action (v2).
const CASBIN_POLICIES: Array<[string, string, string]> = [
  // superadmin
  ['role:superadmin', '*', '*'],

  // admin (office-scoped)
  ['role:admin', 'user:*', 'admin'],
  ['role:admin', 'office:*', 'write'],
  ['role:admin', 'office:*', 'read'],
  ['role:admin', 'beneficiary:*', 'admin'],
  ['role:admin', 'catalog:*', 'admin'],
  ['role:admin', 'dms:*', 'admin'],
  ['role:admin', 'library:*', 'admin'],
  ['role:admin', 'address-book:*', 'admin'],
  ['role:admin', 'alert:*', 'admin'],
  ['role:admin', 'consent:*', 'admin'],
  ['role:admin', 'report:*', 'admin'],
  ['role:admin', 'audit:read', 'read'],
  ['role:admin', 'theme:manage', 'admin'],
  ['role:admin', 'feature-toggle:manage', 'admin'],
  ['role:admin', 'mcp:generate-key', 'admin'],
  ['role:admin', 'mcp', 'write'],
  ['role:admin', 'forge', 'run'],
  ['role:admin', 'ai:*', 'admin'],
  ['role:admin', 'log:*', 'read'],
  ['role:admin', 'bug-report:*', 'read'],
  ['role:admin', 'bug-report:*', 'write'],
  ['role:admin', 'i18n:*', 'read'],
  ['role:admin', 'i18n:*', 'write'],
  // Translation Manager (greenfield i18n admin module mounted at /admin/translations).
  // Actions: read, write, publish, import, manage_languages, manage_glossary.
  ['role:admin', 'translations:*', 'read'],
  ['role:admin', 'translations:*', 'write'],
  ['role:admin', 'translations:*', 'publish'],
  ['role:admin', 'translations:*', 'import'],
  ['role:admin', 'translations:*', 'manage_languages'],
  ['role:admin', 'translations:*', 'manage_glossary'],
  ['role:developer', 'translations:*', 'read'],
  ['role:developer', 'translations:*', 'write'],
  ['role:developer', 'translations:*', 'publish'],
  ['role:developer', 'translations:*', 'import'],
  ['role:developer', 'translations:*', 'manage_languages'],
  ['role:developer', 'translations:*', 'manage_glossary'],
  ['role:admin', 'admin:*', 'read'],
  ['role:admin', 'admin:*', 'write'],
  ['role:admin', 'form:*', 'read'],
  ['role:admin', 'form:*', 'update'],
  // Form Engine authoring (SD-1: split read / author / publish).
  // superadmin is covered by the wildcard above.
  ['role:admin', 'form-engine', 'read'],
  ['role:admin', 'form-engine', 'author'],
  ['role:admin', 'form-engine', 'publish'],
  ['role:admin', 'form-engine:export', 'write'],
  ['role:admin', 'form:response:amend', 'write'],
  ['role:admin', 'form-engine:profile-config', 'admin'],
  ['role:editor', 'form-engine:export', 'write'],

  // editor
  ['role:editor', 'user:self', 'write'],
  ['role:editor', 'beneficiary:*', 'write'],
  ['role:editor', 'beneficiary:*', 'delete'],
  ['role:editor', 'catalog:*', 'read'],
  ['role:editor', 'dms:*', 'write'],
  ['role:editor', 'library:*', 'write'],
  ['role:editor', 'address-book:*', 'write'],
  ['role:editor', 'consent:*', 'write'],
  ['role:editor', 'report:*', 'write'],
  ['role:editor', 'theme:read', 'read'],
  ['role:editor', 'ai:*', 'read'],
  ['role:editor', 'mcp:generate-key', 'write'],

  // viewer
  ['role:viewer', 'user:self', 'write'],
  ['role:viewer', 'beneficiary:*', 'read'],
  ['role:viewer', 'catalog:*', 'read'],
  ['role:viewer', 'dms:*', 'read'],
  ['role:viewer', 'library:*', 'read'],
  ['role:viewer', 'address-book:*', 'read'],
  ['role:viewer', 'report:*', 'read'],
  ['role:viewer', 'ai:semantic-search', 'read'],
  ['role:viewer', 'theme:read', 'read'],

  // auditor
  ['role:auditor', 'user:self', 'read'],
  ['role:auditor', 'beneficiary:*', 'read'],
  ['role:auditor', 'audit:read', 'read'],
  ['role:auditor', 'theme:read', 'read'],

  // beneficiary (portal)
  ['role:beneficiary', 'user:self', 'write'],
  ['role:beneficiary', 'beneficiary:self', 'read'],
  ['role:beneficiary', 'consent:self', 'write'],
  ['role:beneficiary', 'library:assigned', 'read'],
];

async function seedAdminUser() {
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  await prisma.user.upsert({
    where: { id: ADMIN_USER_ID },
    update: { password: passwordHash, updatedAt: Date.now() },
    create: {
      id: ADMIN_USER_ID,
      email: ADMIN_EMAIL,
      username: 'admin',
      password: passwordHash,
      firstName: 'Admin',
      lastName: 'Local',
      emailVerified: true,
      status: 'active',
      updatedAt: Date.now(),
    },
  });
}

async function seedAdminRoleAndMapping() {
  await prisma.role.upsert({
    where: { id: ADMIN_ROLE_ID },
    update: { updatedAt: Date.now() },
    create: { id: ADMIN_ROLE_ID, name: 'admin', status: true, updatedAt: Date.now() },
  });
  // Viewer role — assigned to users created via /signup.
  await prisma.role.upsert({
    where: { id: VIEWER_ROLE_ID },
    update: { updatedAt: Date.now() },
    create: { id: VIEWER_ROLE_ID, name: 'viewer', status: true, updatedAt: Date.now() },
  });
  await prisma.role_mapping.upsert({
    where: { id: ADMIN_ROLE_MAPPING_ID },
    update: { updatedAt: Date.now() },
    create: {
      id: ADMIN_ROLE_MAPPING_ID,
      roleId: ADMIN_ROLE_ID,
      userId: ADMIN_USER_ID,
      status: true,
      updatedAt: Date.now(),
    },
  });
}

async function seedHQOffice() {
  await prisma.office.upsert({
    where: { id: HQ_OFFICE_ID },
    update: { updatedAt: Date.now() },
    create: {
      id: HQ_OFFICE_ID,
      name: 'Headquarters',
      code: 'HQ',
      status: true,
      updatedAt: Date.now(),
    },
  });
  await prisma.user_office.upsert({
    where: { id: ADMIN_USER_OFFICE_ID },
    update: { updatedAt: Date.now() },
    create: {
      id: ADMIN_USER_OFFICE_ID,
      userId: ADMIN_USER_ID,
      officeId: HQ_OFFICE_ID,
      status: true,
      updatedAt: Date.now(),
    },
  });
}

async function seedCasbinPolicies() {
  // Clear canonical policy rows (ptype='p') then re-insert. Group bindings
  // (ptype='g') and runtime-added rows are untouched.
  await prisma.casbin_rule.deleteMany({ where: { ptype: 'p' } });
  await prisma.casbin_rule.createMany({
    data: CASBIN_POLICIES.map(([v0, v1, v2]) => ({ ptype: 'p', v0, v1, v2 })),
  });
}

// Sample DMS documents. Each row has a real MinIO object so the download
// flow works end-to-end in dev. Keys follow the convention from
// .claude/rules/storage.md: `{tenant}/{entity}/{entityId}/{uuid}-{filename}`.
const SAMPLE_DMS: Array<{
  id: string;
  name: string;
  fileName: string;
  fileMime: string;
  categoryCt: string;
  description: string;
  body: string;
}> = [
  {
    id: 'seed-dms-welcome-0000000000000000',
    name: 'Welcome to Gallium',
    fileName: 'welcome.txt',
    fileMime: 'text/plain',
    categoryCt: 'onboarding',
    description: 'A short intro to the platform.',
    body: 'Welcome to Gallium — this is a seed document so you can see the DMS list and download flow at work in dev.\n',
  },
  {
    id: 'seed-dms-handbook-000000000000000',
    name: 'Operations handbook (v1)',
    fileName: 'handbook-v1.txt',
    fileMime: 'text/plain',
    categoryCt: 'handbook',
    description: 'Internal operations guidance — placeholder.',
    body: 'OPERATIONS HANDBOOK\nSection 1: Setup\n...\n(Real content lands in Tier 2.)\n',
  },
  {
    id: 'seed-dms-policy-00000000000000000',
    name: 'Privacy policy (draft)',
    fileName: 'privacy-policy-draft.txt',
    fileMime: 'text/plain',
    categoryCt: 'policy',
    description: 'Draft privacy notice for legal review.',
    body: 'DRAFT — Privacy policy. To be reviewed by legal before publication.\n',
  },
  {
    id: 'seed-dms-readme-00000000000000000',
    name: 'README for DMS demo',
    fileName: 'README.txt',
    fileMime: 'text/plain',
    categoryCt: 'onboarding',
    description: 'README explaining the DMS demo files.',
    body: 'These four files are seeded so the /dms list and the download presign work in dev.\n',
  },
];

async function seedDms() {
  await prisma.dms_def.upsert({
    where: { id: DMS_DEF_GENERAL_ID },
    update: { updatedAt: Date.now() },
    create: {
      id: DMS_DEF_GENERAL_ID,
      name: 'General document',
      description: 'Default document type for Tier 1.',
      updatedAt: Date.now(),
    },
  });

  for (const doc of SAMPLE_DMS) {
    const key = `default/user/${ADMIN_USER_ID}/${doc.id}-${doc.fileName}`;
    const body = Buffer.from(doc.body, 'utf8');
    await storage.put(key, body, doc.fileMime);
    await prisma.dms.upsert({
      where: { id: doc.id },
      update: { updatedAt: Date.now(), officeId: HQ_OFFICE_ID },
      create: {
        id: doc.id,
        userId: ADMIN_USER_ID,
        dmsDefId: DMS_DEF_GENERAL_ID,
        model: 'user',
        modelId: ADMIN_USER_ID,
        // Office scope (multitenancy) — without it a non-admin would not see
        // these seed documents in the office-scoped DMS list.
        officeId: HQ_OFFICE_ID,
        name: doc.name,
        categoryCt: doc.categoryCt,
        description: doc.description,
        fileName: doc.fileName,
        filePath: key,
        fileSize: body.length,
        fileMime: doc.fileMime,
        scanStatus: 'CLEAN',
        updatedAt: Date.now(),
      },
    });
  }
}

// Sample forms — minimal Tier 1 surface. Field shapes match
// `packages/shared/src/types/forms.ts` FormField.
const SAMPLE_FORMS: Array<{
  id: string;
  slug: string;
  name: string;
  description: string;
  fields: Array<Record<string, unknown>>;
}> = [
  {
    id: 'seed-form-contact-0000000000000000',
    slug: 'contact-information',
    name: 'Contact information',
    description: 'Basic contact details — collected once per beneficiary.',
    fields: [
      { name: 'full_name', type: 'text', label: 'Full name', required: true },
      { name: 'email', type: 'text', label: 'Email', required: true, placeholder: 'name@example.org' },
      { name: 'phone', type: 'text', label: 'Phone', required: false },
      { name: 'notes', type: 'textarea', label: 'Notes', help: 'Anything else we should know?' },
    ],
  },
  {
    id: 'seed-form-feedback-000000000000000',
    slug: 'feedback-survey',
    name: 'Feedback survey',
    description: 'Tell us how the platform is working for you.',
    fields: [
      {
        name: 'overall_rating',
        type: 'select',
        label: 'Overall, how would you rate Gallium?',
        required: true,
        options: [
          { value: '1', label: '1 — Poor' },
          { value: '2', label: '2 — Below average' },
          { value: '3', label: '3 — Average' },
          { value: '4', label: '4 — Good' },
          { value: '5', label: '5 — Excellent' },
        ],
      },
      { name: 'hours_per_week', type: 'number', label: 'How many hours per week do you use it?' },
      { name: 'started_on', type: 'date', label: 'When did you start using it?' },
      { name: 'comment', type: 'textarea', label: 'Comments', help: 'Optional — anything you want us to know.' },
      { name: 'contact_back', type: 'checkbox', label: 'Yes, the team can contact me about my feedback.' },
    ],
  },
];

async function seedForms() {
  for (const form of SAMPLE_FORMS) {
    await prisma.form_definition.upsert({
      where: { id: form.id },
      update: { updatedAt: Date.now() },
      create: {
        id: form.id,
        slug: form.slug,
        name: form.name,
        description: form.description,
        fields: form.fields as InputJsonValue,
        status: 'active',
        updatedAt: Date.now(),
      },
    });
  }
}

const AI_CAPABILITIES = [
  { key: 'ai.command-palette',  tier: 1, defaultEnabled: true,  visibility: 'hidden',           description: 'Cmd-K natural-language navigation' },
  { key: 'ai.form-suggestions', tier: 1, defaultEnabled: true,  visibility: 'hidden',           description: 'Smart defaults / autocomplete in forms' },
  { key: 'ai.translator',       tier: 1, defaultEnabled: true,  visibility: 'disabled-message', description: 'LLM i18n translator button in admin' },
  { key: 'ai.semantic-search',  tier: 2, defaultEnabled: true,  visibility: 'hidden',           description: 'pgvector global search re-ranking' },
  { key: 'ai.form-assistant',   tier: 2, defaultEnabled: true,  visibility: 'hidden',           description: 'Smart Defaults + anomaly detection on save' },
  { key: 'ai.explain-record',   tier: 2, defaultEnabled: true,  visibility: 'disabled-message', description: '"Explain this record" button on detail pages' },
  { key: 'ai.library-summary',  tier: 2, defaultEnabled: true,  visibility: 'hidden',           description: 'Auto-generated summary card on library items' },
  { key: 'ai.library-qa',       tier: 2, defaultEnabled: true,  visibility: 'disabled-message', description: '"Ask this document" RAG Q&A button' },
  { key: 'ai.library-paths',    tier: 2, defaultEnabled: true,  visibility: 'hidden',           description: 'AI-generated learning paths' },
  { key: 'ai.library-search',  tier: 2, defaultEnabled: true,  visibility: 'hidden',           description: 'pgvector NL search on library items' },
  { key: 'ai.agent',            tier: 3, defaultEnabled: false, visibility: 'disabled-message', description: 'Full AI Agent chat panel' },
  { key: 'ai.voice-fill',       tier: 3, defaultEnabled: false, visibility: 'disabled-message', description: 'Voice Form Fill (Whisper → field extraction)' },
  { key: 'ai.support-bot',      tier: 3, defaultEnabled: true,  visibility: 'disabled-message', description: 'Support Bot bug-reporting assistant' },
  { key: 'ai.report-summary',   tier: 3, defaultEnabled: false, visibility: 'hidden',           description: 'LLM paragraph after report render' },
  { key: 'ai.contextual-help',  tier: 3, defaultEnabled: false, visibility: 'disabled-message', description: '? RAG panel over module docs' },
  { key: 'ai.form-builder-nl',  tier: 3, defaultEnabled: false, visibility: 'disabled-message', description: 'NL field generator in Form Builder' },
  { key: 'ai.anonymizer',       tier: 3, defaultEnabled: false, visibility: 'disabled-message', description: 'AI-powered anonymizer on beneficiary records' },
  { key: 'ai.mcp-runtime',      tier: 3, defaultEnabled: false, visibility: 'disabled-message', description: 'Runtime MCP server (SSE endpoint active)' },
  { key: 'ai.databrowser',      tier: 3, defaultEnabled: false, visibility: 'hidden',           description: 'DataBrowser AI: NL filter, smart columns, summary, anomaly markers' },
] as const;

async function seedAiCapabilities() {
  for (const cap of AI_CAPABILITIES) {
    await prisma.ai_capability.upsert({
      where: { key: cap.key },
      update: { tier: cap.tier, defaultEnabled: cap.defaultEnabled, visibility: cap.visibility, description: cap.description },
      create: { key: cap.key, tier: cap.tier, defaultEnabled: cap.defaultEnabled, visibility: cap.visibility, description: cap.description },
    });
  }
}

// ─── Form Engine field types catalog ─────────────────────────────────────────
// The 14 core leaf-field types the engine renders (spec §6.6). Seeded as a
// shared `catalog` (code FORMS_FIELD_TYPE) so the editor's type pickers can bind
// to it like any other option list.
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

const ARIZONA_BARBER_SCHEMA: SeedSchemaElement[] = [
  { type: 'title', text: 'Section I — Applicant Information', style: 'section' },
  {
    type: 'text',
    key: 'applicant_name',
    label: "Applicant's name",
    validators: { required: true },
    default: '',
  },
  { type: 'datetime', key: 'application_date', label: 'Date', validators: { required: true }, showTime: false },
  {
    type: 'radio',
    key: 'application_type',
    label: 'Type of application',
    validators: { required: true },
    // feUid for the APPLICATION_TYPES catalog — the editor binds by uid, not SQL code.
    catalogCode: 'e4f50617',
  },
  { type: 'text', key: 'license_type', label: 'Type of license', validators: { required: true } },
  { type: 'text', key: 'license_number', label: 'License #' },
  { type: 'title', text: 'Section II — Citizenship or Nationality', style: 'section' },
  {
    type: 'message',
    key: 'citizenship_notice',
    label: 'Read carefully before answering',
    text: 'Under Arizona law, only US citizens, nationals, or qualified aliens may be issued a license.',
    severity: 'info',
  },
  {
    type: 'radio',
    key: 'is_us_citizen',
    label: 'Are you a US citizen or national?',
    validators: { required: true },
    // feUid for the YES_NO catalog.
    catalogCode: 'a1b2c3d0',
  },
  { type: 'title', text: 'Section III — Documentation', style: 'section' },
  {
    type: 'select',
    key: 'document_type',
    label: 'Documentation type',
    validators: { required: true },
    // feUid for the ID_DOCUMENTS catalog.
    catalogCode: '2c4e6a80',
  },
  { type: 'title', text: 'Section IV — Proof of legal presence', style: 'section' },
  {
    type: 'radio',
    key: 'received_work_auth',
    label: 'Have you been issued a work authorization?',
    validators: { required: true },
    // feUid for the YES_NO catalog.
    catalogCode: 'a1b2c3d0',
  },
  {
    type: 'upload',
    key: 'work_auth_doc',
    label: 'If yes, attach copy of front and back',
    validators: { relevant: '${received_work_auth} = "yes"' },
    formats: ['application/pdf', 'image/*'],
    maxSize: 8388608,
  },
  { type: 'title', text: 'Section V — Declaration', style: 'section' },
  {
    type: 'message',
    key: 'declaration_text',
    label: 'Declaration under penalty of perjury',
    text: 'All applicants must declare under penalty of perjury that the information given on this form is true and correct.',
    severity: 'warn',
  },
  { type: 'upload', key: 'signature', label: "Applicant's signature", validators: { required: true } },
  { type: 'datetime', key: 'today_date', label: "Today's date", validators: { required: true }, showTime: false },
];

const SUBSTITUTE_CERT_SCHEMA: SeedSchemaElement[] = [
  { type: 'title', text: 'Substitute Information', style: 'section' },
  { type: 'text', key: 'full_name', label: 'Full name', validators: { required: true } },
  { type: 'text', key: 'employee_id', label: 'Employee ID' },
  { type: 'datetime', key: 'cert_date', label: 'Certification date', validators: { required: true }, showTime: false },
  {
    type: 'select',
    key: 'cert_level',
    label: 'Certification level',
    validators: { required: true },
    // feUid for the YES_NO catalog.
    catalogCode: 'a1b2c3d0',
  },
  { type: 'textarea', key: 'subjects', label: 'Subjects qualified to teach' },
  { type: 'rating', key: 'self_rating', label: 'Self-assessed readiness (1-5)' },
  { type: 'upload', key: 'cert_doc', label: 'Attach certification document', formats: ['application/pdf'] },
  {
    type: 'message',
    key: 'cert_attest',
    label: 'Attestation',
    text: 'I certify that the information provided is accurate.',
    severity: 'info',
  },
  { type: 'upload', key: 'signature', label: 'Signature', validators: { required: true } },
];

const GENERAL_INFO_SCHEMA: SeedSchemaElement[] = [
  { type: 'title', text: 'General Information', style: 'section' },
  { type: 'text', key: 'first_name', label: 'First name', validators: { required: true } },
  { type: 'text', key: 'last_name', label: 'Last name', validators: { required: true } },
  { type: 'datetime', key: 'date_of_birth', label: 'Date of birth', showTime: false },
  { type: 'text', key: 'email', label: 'Email' },
  { type: 'text', key: 'phone', label: 'Phone' },
  { type: 'textarea', key: 'address', label: 'Address' },
  { type: 'select', key: 'gender', label: 'Gender', catalogCode: 'a1b2c3d0' },
];

const SAMPLE_WORKBENCH_FORMS: SeedSampleForm[] = [
  {
    id: 'seed-fe-form-arizona-barber-00000',
    uid: '1da64114',
    formId: 'arizona_barber_citizenship',
    title: 'Arizona Barber Citizenship Form',
    titleI18n: { en: 'Arizona Barber Citizenship Form' },
    fileName: 'Arizona Barber Citizenship Form - Jul 2018.pdf',
    fileSize: 95232,
    fileType: 'application/pdf',
    status: 'ready',
    role: 'data-collection',
    detectedType: 'registration',
    detectedLanguages: ['en'],
    confidence: 0.92,
    schema: ARIZONA_BARBER_SCHEMA,
  },
  {
    id: 'seed-fe-form-substitute-cert-0000',
    uid: '57e325b3',
    formId: 'substitute_certification',
    title: 'Substitute Certification Form',
    titleI18n: { en: 'Substitute Certification Form' },
    fileName: 'Substitute Certification - 2025.pdf',
    fileSize: 145408,
    fileType: 'application/pdf',
    status: 'ready',
    role: 'data-collection',
    detectedType: 'certification',
    detectedLanguages: ['en', 'es'],
    confidence: 0.87,
    schema: SUBSTITUTE_CERT_SCHEMA,
  },
  {
    // role='common-fields' form. Deterministic id keyed by component so a
    // re-run (or runtime sync) is a no-op.
    id: `wf_gi_${FE_COMPONENT_GENERAL_ID}`,
    uid: FE_GENERAL_INFO_FORM_UID,
    formId: `general_information_${FE_COMPONENT_GENERAL_ID}`,
    title: 'General Information',
    titleI18n: { en: 'General Information' },
    fileName: 'general_information_seed.json',
    fileSize: 0,
    fileType: 'application/json',
    status: 'analyzed',
    role: 'common-fields',
    detectedType: 'common',
    detectedLanguages: ['en'],
    confidence: 1.0,
    schema: GENERAL_INFO_SCHEMA,
  },
];

async function seedFormEngine() {
  // Singleton project.
  await prisma.fe_project.upsert({
    where: { id: FE_PROJECT_ID },
    update: { updatedAt: Date.now() },
    create: {
      id: FE_PROJECT_ID,
      name: 'Gallium Forms',
      code: 'gallium',
      description: 'Default Form Engine project (singleton).',
      languages: ['en'],
      defaultLanguage: 'en',
      activeComponentId: FE_COMPONENT_GENERAL_ID,
      updatedAt: Date.now(),
    },
  });

  // "General" component.
  await prisma.fe_component.upsert({
    where: { id: FE_COMPONENT_GENERAL_ID },
    update: { updatedAt: Date.now() },
    create: {
      id: FE_COMPONENT_GENERAL_ID,
      projectId: FE_PROJECT_ID,
      name: 'General',
      description: 'Default component bundled with the seed project.',
      icon: '',
      color: '',
      commonFields: [],
      active: true,
      updatedAt: Date.now(),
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
      id: FORMS_FIELD_TYPE_CATALOG_ID,
      code: 'FORMS_FIELD_TYPE',
      name: 'Form field types',
      description: 'The core leaf-field types the Form Engine can render.',
      feEditable: false,
      updatedAt: Date.now(),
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
        catalogId: FORMS_FIELD_TYPE_CATALOG_ID,
        code: ft.code,
        label: ft.label,
        sortOrder: i,
        objectField: { icon: ft.icon },
        updatedAt: Date.now(),
      },
    });
  }

  // The 3 sample workbench forms.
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
        id: form.id,
        projectId: FE_PROJECT_ID,
        componentId: FE_COMPONENT_GENERAL_ID,
        formId: form.formId,
        title: form.title,
        titleI18n: form.titleI18n as InputJsonValue,
        uid: form.uid,
        fileName: form.fileName,
        fileSize: form.fileSize,
        fileType: form.fileType,
        status: form.status,
        role: form.role,
        detectedType: form.detectedType,
        detectedLanguages: (form.detectedLanguages ?? undefined) as InputJsonValue | undefined,
        confidence: form.confidence,
        fieldCount: form.schema.filter((el) => el.type !== 'title').length,
        schema: form.schema as InputJsonValue,
        columns: [],
        choiceLists: {},
        choiceListMeta: {},
        updatedAt: Date.now(),
      },
    });
  }

  await seedFormEngineCatalogs();
  await seedFormEngineTemplates();
  await seedFormEngineServices();
}

// ─── Form Engine: project-scope catalogs referenced by seeded form schemas ────
// The 3 sample workbench forms reference these catalog codes via the field
// `catalogCode` property — they MUST exist for the editor's CatalogPicker to
// resolve the binding pill. `scope='project'` and `projectId=FE_PROJECT_ID`
// per the unified catalog model.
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

async function seedFormEngineCatalogs() {
  for (const cat of FE_PROJECT_CATALOGS) {
    // `feOptions` is the authoring source of truth read by the FE catalog
    // repository — without it, the picker + preview show "No options" even
    // though `catalog_item` rows exist. Mirror items here so listCatalogs +
    // getCatalog return real authoring options.
    const feOptions = cat.items.map((opt, idx) => ({
      value: opt.code,
      label: opt.labelEs
        ? { en: opt.labelEn, es: opt.labelEs }
        : { en: opt.labelEn },
      // Deterministic 8-hex per option (catalog feUid + 2-hex index slot) so
      // re-running the seed doesn't churn ids. Padded `idx` keeps it unique.
      uid: `${cat.feUid.slice(0, 6)}${String(idx).padStart(2, '0')}`,
    }));
    await prisma.catalog.upsert({
      where: { id: cat.id },
      update: {
        name: cat.name,
        description: cat.description,
        feOptions: feOptions as InputJsonValue,
        updatedAt: Date.now(),
      },
      create: {
        id: cat.id,
        code: cat.code,
        name: cat.name,
        description: cat.description,
        scope: 'project',
        projectId: FE_PROJECT_ID,
        feUid: cat.feUid,
        feEditable: true,
        feComponentId: FE_COMPONENT_GENERAL_ID,
        feTitle: cat.name,
        feOptions: feOptions as InputJsonValue,
        updatedAt: Date.now(),
      },
    });

    for (let i = 0; i < cat.items.length; i++) {
      const opt = cat.items[i]!;
      const labelTranslations: Record<string, string> = { en: opt.labelEn };
      if (opt.labelEs) labelTranslations.es = opt.labelEs;
      // Compose a deterministic VARCHAR(50)-safe id: `seed-ci-<catUid>-<idx>`.
      // Using the index (not the option code) keeps it short and unique even
      // when option codes are long (e.g. `change_address` / `change_name`).
      const itemId = `seed-ci-${cat.feUid}-${String(i).padStart(2, '0')}`;
      await prisma.catalog_item.upsert({
        where: { catalogId_code: { catalogId: cat.id, code: opt.code } },
        update: {
          label: opt.labelEn,
          labelTranslations: labelTranslations as InputJsonValue,
          sortOrder: i,
          updatedAt: Date.now(),
        },
        create: {
          id: itemId,
          catalogId: cat.id,
          code: opt.code,
          label: opt.labelEn,
          labelTranslations: labelTranslations as InputJsonValue,
          sortOrder: i,
          active: true,
          updatedAt: Date.now(),
        },
      });
    }
  }
}

// ─── Form Engine: template gallery (Dashboard "Start from a template") ───────
// Backs `useTemplates()` (via `listTemplates` service → `form_template`). Each
// template carries a small but valid FieldElement[] in `fields` (3-6 leaf
// fields per template). Category slugs MUST match the per-category accent map
// in TemplatesSection.tsx (basics / hr / surveys / events / operations /
// health / education) so the dashboard cards render with the right icon+color.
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

// FieldElement[] starter schemas. Every leaf is a known FormEngineFieldType
// (`text`/`textarea`/`number`/`select`/`radio`/`datetime`/`rating`/`upload`/
// `multiselect`) and section sentinels use `{type:'title', style:'section'}`.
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
  {
    id: 'seed-tpl-general-info-000000000000',
    slug: 'general-information',
    name: 'General Information',
    description: 'Basic personal information collection — name, contact, address.',
    categoryId: 'seed-tplcat-basics-00000000000000',
    fields: TPL_GENERAL_INFO,
  },
  {
    id: 'seed-tpl-employee-onboarding-0000',
    slug: 'employee-onboarding',
    name: 'Employee Onboarding',
    description: 'New-hire intake with role, start date, and supporting documents.',
    categoryId: 'seed-tplcat-hr-000000000000000000',
    fields: TPL_EMPLOYEE_ONBOARDING,
  },
  {
    id: 'seed-tpl-customer-feedback-000000',
    slug: 'customer-feedback',
    name: 'Customer Feedback',
    description: 'Satisfaction survey with NPS and free-form comments.',
    categoryId: 'seed-tplcat-surveys-0000000000000',
    fields: TPL_CUSTOMER_FEEDBACK,
  },
  {
    id: 'seed-tpl-event-registration-00000',
    slug: 'event-registration',
    name: 'Event Registration',
    description: 'Conference / workshop attendee registration with preferences.',
    categoryId: 'seed-tplcat-events-00000000000000',
    fields: TPL_EVENT_REGISTRATION,
  },
  {
    id: 'seed-tpl-incident-report-00000000',
    slug: 'incident-report',
    name: 'Incident Report',
    description: 'Detailed incident logging — what, when, where, who, attachments.',
    categoryId: 'seed-tplcat-operations-000000000',
    fields: TPL_INCIDENT_REPORT,
  },
  {
    id: 'seed-tpl-medical-intake-0000000000',
    slug: 'medical-intake',
    name: 'Medical Intake',
    description: 'Patient intake with history, allergies, medications, consent.',
    categoryId: 'seed-tplcat-health-00000000000000',
    fields: TPL_MEDICAL_INTAKE,
  },
  {
    id: 'seed-tpl-visit-log-00000000000000',
    slug: 'visit-log',
    name: 'Visit Log',
    description: 'Short follow-up visit log with notes and progress rating.',
    categoryId: 'seed-tplcat-basics-00000000000000',
    fields: TPL_VISIT_LOG,
  },
];

async function seedFormEngineTemplates() {
  for (const cat of FE_TEMPLATE_CATEGORIES) {
    await prisma.form_template_category.upsert({
      where: { id: cat.id },
      update: { name: cat.name, sortOrder: cat.sortOrder },
      create: {
        id: cat.id,
        name: cat.name,
        slug: cat.slug,
        sortOrder: cat.sortOrder,
      },
    });
  }

  for (const tpl of FE_TEMPLATES) {
    await prisma.form_template.upsert({
      where: { id: tpl.id },
      update: {
        name: tpl.name,
        description: tpl.description,
        categoryId: tpl.categoryId,
        fields: tpl.fields as InputJsonValue,
        updatedAt: Date.now(),
      },
      create: {
        id: tpl.id,
        slug: tpl.slug,
        name: tpl.name,
        description: tpl.description,
        categoryId: tpl.categoryId,
        fields: tpl.fields as InputJsonValue,
        catalogs: {},
        columns: [],
        updatedAt: Date.now(),
      },
    });
  }
}

// ─── Form Engine: services (runtime distribution metadata) ───────────────────
// The Services screen was removed in R4 but `fe_service` is kept so a
// published package can carry tab grouping metadata. Seed 2 services on the
// default component; leave `fe_service_form` empty.
type SeedFeService = {
  id: string;
  name: string;
  tabLabel: string;
  color: string;
  icon: string;
  isDefault: boolean;
};

const FE_SERVICES: SeedFeService[] = [
  {
    id: 'seed-fe-service-intake-0000000000',
    name: 'Intake',
    tabLabel: 'Intake',
    color: '#4f46e5',
    icon: 'pi pi-user-plus',
    isDefault: true,
  },
  {
    id: 'seed-fe-service-followup-00000000',
    name: 'Follow-up',
    tabLabel: 'Follow-up',
    color: '#0f766e',
    icon: 'pi pi-replay',
    isDefault: false,
  },
];

async function seedFormEngineServices() {
  for (const svc of FE_SERVICES) {
    await prisma.fe_service.upsert({
      where: { id: svc.id },
      update: {
        name: svc.name,
        tabLabel: svc.tabLabel,
        color: svc.color,
        icon: svc.icon,
        isDefault: svc.isDefault,
        updatedAt: Date.now(),
      },
      create: {
        id: svc.id,
        projectId: FE_PROJECT_ID,
        componentId: FE_COMPONENT_GENERAL_ID,
        name: svc.name,
        tabLabel: svc.tabLabel,
        color: svc.color,
        icon: svc.icon,
        isDefault: svc.isDefault,
        updatedAt: Date.now(),
      },
    });
  }
}

// i18n translations for new catalogs
const CATALOG_TRANSLATIONS = {
  en: {
    industryName: 'Industry Sectors',
    industryDesc: 'Major industry and business sectors',
    industrySubName: 'Industry Sub-sectors',
    industrySubDesc: 'Specialized sub-sectors within industries',
    industryRoleName: 'Industry Roles',
    industryRoleDesc: 'Professional roles within industry sub-sectors',
    certTypeName: 'Certification Types',
    certTypeDesc: 'Categories of professional certifications',
    certLevelName: 'Certification Levels',
    certLevelDesc: 'Qualification levels for certifications',
    locationsName: 'Locations',
    locationsDesc: 'Geographic locations and jurisdictions',
    departmentName: 'Departments',
    departmentDesc: 'Organizational departments and divisions',
    projectsName: 'Projects',
    projectsDesc: 'Business projects and initiatives',
    serviceTypeName: 'Service Types',
    serviceTypeDesc: 'Categories of services provided',
  },
  es: {
    industryName: 'Sectores Industriales',
    industryDesc: 'Principales sectores industriales y empresariales',
    industrySubName: 'Sub-sectores Industriales',
    industrySubDesc: 'Sub-sectores especializados dentro de industrias',
    industryRoleName: 'Roles Industriales',
    industryRoleDesc: 'Roles profesionales dentro de sub-sectores industriales',
    certTypeName: 'Tipos de Certificación',
    certTypeDesc: 'Categorías de certificaciones profesionales',
    certLevelName: 'Niveles de Certificación',
    certLevelDesc: 'Niveles de calificación para certificaciones',
    locationsName: 'Ubicaciones',
    locationsDesc: 'Ubicaciones geográficas y jurisdicciones',
    departmentName: 'Departamentos',
    departmentDesc: 'Departamentos y divisiones organizativas',
    projectsName: 'Proyectos',
    projectsDesc: 'Proyectos e iniciativas empresariales',
    serviceTypeName: 'Tipos de Servicio',
    serviceTypeDesc: 'Categorías de servicios prestados',
  },
  fr: {
    industryName: 'Secteurs Industriels',
    industryDesc: 'Principaux secteurs industriels et commerciaux',
    industrySubName: 'Sous-secteurs Industriels',
    industrySubDesc: 'Sous-secteurs spécialisés au sein des industries',
    industryRoleName: 'Rôles Industriels',
    industryRoleDesc: 'Rôles professionnels dans les sous-secteurs industriels',
    certTypeName: 'Types de Certification',
    certTypeDesc: 'Catégories de certifications professionnelles',
    certLevelName: 'Niveaux de Certification',
    certLevelDesc: 'Niveaux de qualification pour les certifications',
    locationsName: 'Emplacements',
    locationsDesc: 'Emplacements géographiques et juridictions',
    departmentName: 'Départements',
    departmentDesc: 'Départements et divisions organisationnels',
    projectsName: 'Projets',
    projectsDesc: 'Projets et initiatives commerciaux',
    serviceTypeName: 'Types de Service',
    serviceTypeDesc: 'Catégories de services fournis',
  },
  de: {
    industryName: 'Industriesektoren',
    industryDesc: 'Wichtigste Industrie- und Wirtschaftssektoren',
    industrySubName: 'Industrie-Untersektoren',
    industrySubDesc: 'Spezialisierte Untersektoren innerhalb der Industrien',
    industryRoleName: 'Industrierollen',
    industryRoleDesc: 'Berufliche Rollen in Industrie-Untersektoren',
    certTypeName: 'Zertifizierungstypen',
    certTypeDesc: 'Kategorien von Berufszertifizierungen',
    certLevelName: 'Zertifizierungsstufen',
    certLevelDesc: 'Qualifikationsstufen für Zertifizierungen',
    locationsName: 'Standorte',
    locationsDesc: 'Geografische Standorte und Gerichtsbarkeiten',
    departmentName: 'Abteilungen',
    departmentDesc: 'Organisatorische Abteilungen und Divisionen',
    projectsName: 'Projekte',
    projectsDesc: 'Geschäftsprojekte und Initiativen',
    serviceTypeName: 'Servicetypen',
    serviceTypeDesc: 'Kategorien bereitgestellter Dienstleistungen',
  },
  it: {
    industryName: 'Settori Industriali',
    industryDesc: 'Principali settori industriali e commerciali',
    industrySubName: 'Sottosettori Industriali',
    industrySubDesc: 'Sottosettori specializzati all\'interno delle industrie',
    industryRoleName: 'Ruoli Industriali',
    industryRoleDesc: 'Ruoli professionali nei sottosettori industriali',
    certTypeName: 'Tipi di Certificazione',
    certTypeDesc: 'Categorie di certificazioni professionali',
    certLevelName: 'Livelli di Certificazione',
    certLevelDesc: 'Livelli di qualificazione per le certificazioni',
    locationsName: 'Ubicazioni',
    locationsDesc: 'Ubicazioni geografiche e giurisdizioni',
    departmentName: 'Dipartimenti',
    departmentDesc: 'Dipartimenti e divisioni organizzativi',
    projectsName: 'Progetti',
    projectsDesc: 'Progetti e iniziative commerciali',
    serviceTypeName: 'Tipi di Servizio',
    serviceTypeDesc: 'Categorie di servizi forniti',
  },
  pt: {
    industryName: 'Setores Industriais',
    industryDesc: 'Principais setores industriais e comerciais',
    industrySubName: 'Subsetores Industriais',
    industrySubDesc: 'Subsetores especializados dentro das indústrias',
    industryRoleName: 'Funções Industriais',
    industryRoleDesc: 'Funções profissionais em subsetores industriais',
    certTypeName: 'Tipos de Certificação',
    certTypeDesc: 'Categorias de certificações profissionais',
    certLevelName: 'Níveis de Certificação',
    certLevelDesc: 'Níveis de qualificação para certificações',
    locationsName: 'Locais',
    locationsDesc: 'Locais geográficos e jurisdições',
    departmentName: 'Departamentos',
    departmentDesc: 'Departamentos e divisões organizacionais',
    projectsName: 'Projetos',
    projectsDesc: 'Projetos e iniciativas comerciais',
    serviceTypeName: 'Tipos de Serviço',
    serviceTypeDesc: 'Categorias de serviços fornecidos',
  },
  ar: {
    industryName: 'القطاعات الصناعية',
    industryDesc: 'القطاعات الصناعية والتجارية الرئيسية',
    industrySubName: 'القطاعات الفرعية الصناعية',
    industrySubDesc: 'القطاعات الفرعية المتخصصة داخل الصناعات',
    industryRoleName: 'الأدوار الصناعية',
    industryRoleDesc: 'الأدوار المهنية في القطاعات الفرعية الصناعية',
    certTypeName: 'أنواع الشهادات',
    certTypeDesc: 'فئات الشهادات المهنية',
    certLevelName: 'مستويات الشهادات',
    certLevelDesc: 'مستويات التأهيل للشهادات',
    locationsName: 'المواقع',
    locationsDesc: 'المواقع الجغرافية والاختصاصات',
    departmentName: 'الأقسام',
    departmentDesc: 'الأقسام والفروع التنظيمية',
    projectsName: 'المشاريع',
    projectsDesc: 'المشاريع والمبادرات التجارية',
    serviceTypeName: 'أنواع الخدمات',
    serviceTypeDesc: 'فئات الخدمات المقدمة',
  },
};

async function seedDemoData() {
  // Nested offices: create 2 regional branches under HQ
  const regionaNorth = await prisma.office.upsert({
    where: { id: 'seed-office-north-00000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-office-north-00000000000000',
      name: 'Regional Office - North',
      code: 'NORTH',
      officeDependencyId: HQ_OFFICE_ID,
      status: true,
      updatedAt: Date.now(),
    },
  });

  const regionaSouth = await prisma.office.upsert({
    where: { id: 'seed-office-south-00000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-office-south-00000000000000',
      name: 'Regional Office - South',
      code: 'SOUTH',
      officeDependencyId: HQ_OFFICE_ID,
      status: true,
      updatedAt: Date.now(),
    },
  });

  // Demo beneficiaries (~25) distributed across offices
  const firstNames = [
    'Sofia', 'Maria', 'Juan', 'Carlos', 'Angela', 'Luis', 'Rosa', 'Miguel', 'Isabel', 'Diego',
    'Ana', 'Pedro', 'Carmen', 'Rafael', 'Elena', 'Jorge', 'Lucia', 'David', 'Patricia', 'Francisco',
    'Gabriela', 'Alberto', 'Magdalena', 'Ricardo', 'Veronica',
  ];
  const lastNames = [
    'Garcia', 'Rodriguez', 'Martinez', 'Hernandez', 'Lopez', 'Gonzalez', 'Perez', 'Sanchez',
    'Ramirez', 'Torres', 'Rivera', 'Cruz', 'Morales', 'Gutierrez', 'Ortiz', 'Jimenez',
  ];
  const cities = ['Madrid', 'Barcelona', 'Valencia', 'Seville', 'Malaga', 'Bilbao', 'Alicante'];

  for (let i = 0; i < 25; i++) {
    const firstName = firstNames[i % firstNames.length]!;
    const lastName = lastNames[i % lastNames.length]!;
    const city = cities[i % cities.length]!;
    const officeId = i % 2 === 0 ? regionaNorth.id : regionaSouth.id;

    await prisma.beneficiary.upsert({
      where: { id: `seed-beneficiary-${String(i).padStart(2, '0')}-00000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-beneficiary-${String(i).padStart(2, '0')}-00000000000000`,
        firstName,
        lastName,
        email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}@demo.local`,
        cityCt: city,
        status: 'active',
        officeId,
        updatedAt: Date.now(),
      },
    });
  }

  // Demo catalogs: Skills, Education levels
  const skillsCatalog = await prisma.catalog.upsert({
    where: { id: 'seed-catalog-skills-0000000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-catalog-skills-0000000000000000',
      code: 'SKILLS',
      name: 'Professional Skills',
      description: 'Catalog of professional skills',
      officeId: HQ_OFFICE_ID,
      updatedAt: Date.now(),
    },
  });

  const educationCatalog = await prisma.catalog.upsert({
    where: { id: 'seed-catalog-education-00000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-catalog-education-00000000000000',
      code: 'EDUCATION',
      name: 'Education Levels',
      description: 'Academic education levels',
      officeId: HQ_OFFICE_ID,
      updatedAt: Date.now(),
    },
  });

  // Skills catalog items
  const skills = ['Communication', 'Leadership', 'Problem Solving', 'Time Management', 'Teamwork'];
  for (let i = 0; i < skills.length; i++) {
    await prisma.catalog_item.upsert({
      where: { id: `seed-item-skill-${i}-00000000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-skill-${i}-00000000000000000`,
        catalogId: skillsCatalog.id,
        code: `SKILL_${i + 1}`,
        label: skills[i],
        sortOrder: i,
        updatedAt: Date.now(),
      },
    });
  }

  // Education levels catalog items
  const levels = ['Primary', 'Secondary', 'High School', 'Vocational', 'University'];
  for (let i = 0; i < levels.length; i++) {
    await prisma.catalog_item.upsert({
      where: { id: `seed-item-education-${i}-00000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-education-${i}-00000000000000`,
        catalogId: educationCatalog.id,
        code: `EDU_${i + 1}`,
        label: levels[i],
        sortOrder: i,
        updatedAt: Date.now(),
      },
    });
  }

  // ── Demo catalogs ported from the design prototype (tmp/catalog editor) ──
  // Geographic chain (Continents → Countries → Cities → Cantons), Products
  // (Categories → Subcategories + Brands), Order statuses, and 100 World cities.
  // Mirrors the prototype sample data: a rich tree with parent/child cascades,
  // multilingual labels, and intentional gaps (to exercise AI fill / translate).
  {
    const protoCatalogs = [
      { key: 'continents',     code: 'continents',     name: 'Continents',     description: 'Continental subdivisions of the planet.',           parentKey: null,         icon: 'pi-globe',      sortOrder: 10 },
      { key: 'countries',      code: 'countries',      name: 'Countries',      description: 'Sovereign states grouped by continent.',            parentKey: 'continents', icon: 'pi-flag',       sortOrder: 20 },
      { key: 'cities',         code: 'cities',         name: 'Cities',         description: 'Main cities of each country.',                       parentKey: 'countries',  icon: 'pi-building',   sortOrder: 30 },
      { key: 'cantons',        code: 'cantons',        name: 'Cantons',        description: 'Administrative subdivision within a city.',          parentKey: 'cities',     icon: 'pi-map-marker', sortOrder: 40 },
      { key: 'categories',     code: 'categories',     name: 'Categories',     description: 'Top-level product categories for an online store.', parentKey: null,         icon: 'pi-th-large',   sortOrder: 50 },
      { key: 'subcategories',  code: 'subcategories',  name: 'Subcategories',  description: 'Subdivision of each product category.',             parentKey: 'categories', icon: 'pi-list',       sortOrder: 60 },
      { key: 'brands',         code: 'brands',         name: 'Brands',         description: 'Brands associated with a product category.',        parentKey: 'categories', icon: 'pi-bookmark',   sortOrder: 70 },
      { key: 'order-statuses', code: 'order-statuses', name: 'Order statuses', description: 'Possible states in the order lifecycle.',           parentKey: null,         icon: 'pi-bolt',       sortOrder: 80 },
      { key: 'world-cities',   code: 'world-cities',   name: 'World cities',   description: 'Top global cities — large catalog for ordering.',    parentKey: null,         icon: 'pi-map',        sortOrder: 90 },
    ];

    const protoCatId = (key: string) => `seed-proto-cat-${key}`;
    const protoItemId = (catKey: string, code: string) => `seed-proto-it-${catKey}-${code}`.slice(0, 50);

    for (const c of protoCatalogs) {
      const parentCatalogId = c.parentKey ? protoCatId(c.parentKey) : null;
      await prisma.catalog.upsert({
        where: { id: protoCatId(c.key) },
        update: { name: c.name, description: c.description, parentCatalogId, sortOrder: c.sortOrder, icon: c.icon, updatedAt: Date.now() },
        create: { id: protoCatId(c.key), code: c.code, name: c.name, description: c.description, parentCatalogId, sortOrder: c.sortOrder, icon: c.icon, officeId: HQ_OFFICE_ID, updatedAt: Date.now() },
      });
    }

    // Mirror the structural parent into catalog_dependency (runtime cascade).
    for (const c of protoCatalogs) {
      if (!c.parentKey) continue;
      await prisma.catalog_dependency.upsert({
        where: { childId_parentId: { childId: protoCatId(c.key), parentId: protoCatId(c.parentKey) } },
        update: {},
        create: { childId: protoCatId(c.key), parentId: protoCatId(c.parentKey) },
      });
    }

    type ProtoItem = { cat: string; code: string; parent: string | null; sort: number; l: Record<string, string> };
    const protoItems: ProtoItem[] = [
      // Continents
      { cat: 'continents', code: 'americas', parent: null, sort: 10, l: { es: 'América', en: 'Americas', pt: 'Américas', it: 'Americhe', ar: 'الأمريكتان' } },
      { cat: 'continents', code: 'europe', parent: null, sort: 20, l: { es: 'Europa', en: 'Europe', fr: 'Europe', pt: 'Europa', de: 'Europa', it: 'Europa', ar: 'أوروبا' } },
      { cat: 'continents', code: 'asia', parent: null, sort: 30, l: { es: 'Asia', en: 'Asia', fr: 'Asie', pt: 'Ásia', de: 'Asien', it: 'Asia', ar: 'آسيا' } },
      { cat: 'continents', code: 'africa', parent: null, sort: 40, l: { es: 'África', en: 'Africa', pt: 'África', de: 'Afrika', it: 'Africa' } },
      { cat: 'continents', code: 'oceania', parent: null, sort: 50, l: { es: 'Oceanía', en: 'Oceania', fr: 'Océanie', pt: 'Oceania', de: 'Ozeanien', it: 'Oceania', ar: 'أوقيانوسيا' } },
      // Countries
      { cat: 'countries', code: 'bolivia', parent: 'americas', sort: 10, l: { es: 'Bolivia', en: 'Bolivia', fr: 'Bolivie', pt: 'Bolívia', de: 'Bolivien', it: 'Bolivia', ar: 'بوليفيا' } },
      { cat: 'countries', code: 'peru', parent: 'americas', sort: 20, l: { es: 'Perú', en: 'Peru', fr: 'Pérou', pt: 'Peru', de: 'Peru', it: 'Perù', ar: 'بيرو' } },
      { cat: 'countries', code: 'colombia', parent: 'americas', sort: 30, l: { es: 'Colombia', en: 'Colombia', fr: 'Colombie', pt: 'Colômbia', de: 'Kolumbien', it: 'Colombia', ar: 'كولومبيا' } },
      { cat: 'countries', code: 'brazil', parent: 'americas', sort: 40, l: { es: 'Brasil', en: 'Brazil', pt: 'Brasil', it: 'Brasile' } },
      { cat: 'countries', code: 'france', parent: 'europe', sort: 50, l: { es: 'Francia', en: 'France', fr: 'France', pt: 'França', de: 'Frankreich', it: 'Francia', ar: 'فرنسا' } },
      { cat: 'countries', code: 'germany', parent: 'europe', sort: 60, l: { es: 'Alemania', en: 'Germany', fr: 'Allemagne' } },
      { cat: 'countries', code: 'japan', parent: 'asia', sort: 70, l: { es: 'Japón', en: 'Japan', fr: 'Japon', pt: 'Japão', de: 'Japan', it: 'Giappone', ar: 'اليابان' } },
      { cat: 'countries', code: 'egypt', parent: 'africa', sort: 80, l: { es: 'Egipto', en: 'Egypt', pt: 'Egito', it: 'Egitto', ar: 'مصر' } },
      { cat: 'countries', code: 'australia', parent: 'oceania', sort: 90, l: { en: 'Australia', de: 'Australien', it: 'Australia' } },
      // Cities
      { cat: 'cities', code: 'la-paz', parent: 'bolivia', sort: 10, l: { es: 'La Paz', en: 'La Paz', fr: 'La Paz', pt: 'La Paz', de: 'La Paz', it: 'La Paz', ar: 'لاباز' } },
      { cat: 'cities', code: 'santa-cruz', parent: 'bolivia', sort: 20, l: { es: 'Santa Cruz', en: 'Santa Cruz', fr: 'Santa Cruz', pt: 'Santa Cruz', de: 'Santa Cruz', it: 'Santa Cruz', ar: 'سانتا كروز' } },
      { cat: 'cities', code: 'lima', parent: 'peru', sort: 30, l: { es: 'Lima', en: 'Lima', fr: 'Lima', pt: 'Lima', de: 'Lima', it: 'Lima', ar: 'ليما' } },
      { cat: 'cities', code: 'cusco', parent: 'peru', sort: 40, l: { es: 'Cusco', en: 'Cusco', fr: 'Cuzco', pt: 'Cuzco', de: 'Cusco', it: 'Cuzco' } },
      { cat: 'cities', code: 'bogota', parent: 'colombia', sort: 50, l: { es: 'Bogotá', en: 'Bogotá', fr: 'Bogota', pt: 'Bogotá', de: 'Bogotá', it: 'Bogotà', ar: 'بوغوتا' } },
      { cat: 'cities', code: 'medellin', parent: 'colombia', sort: 60, l: { es: 'Medellín', en: 'Medellín', fr: 'Medellín', pt: 'Medellín' } },
      { cat: 'cities', code: 'paris', parent: 'france', sort: 70, l: { es: 'París', en: 'Paris', fr: 'Paris', pt: 'Paris', de: 'Paris', it: 'Parigi', ar: 'باريس' } },
      { cat: 'cities', code: 'berlin', parent: 'germany', sort: 80, l: { es: 'Berlín', en: 'Berlin', fr: 'Berlin', pt: 'Berlim', de: 'Berlin', it: 'Berlino', ar: 'برلين' } },
      { cat: 'cities', code: 'tokyo', parent: 'japan', sort: 90, l: { es: 'Tokio', en: 'Tokyo' } },
      { cat: 'cities', code: 'cairo', parent: 'egypt', sort: 100, l: { es: 'El Cairo', en: 'Cairo', fr: 'Le Caire', pt: 'Cairo', de: 'Kairo', it: 'Il Cairo', ar: 'القاهرة' } },
      // Cantons
      { cat: 'cantons', code: 'sopocachi', parent: 'la-paz', sort: 10, l: { es: 'Sopocachi', en: 'Sopocachi', fr: 'Sopocachi', pt: 'Sopocachi', de: 'Sopocachi', it: 'Sopocachi' } },
      { cat: 'cantons', code: 'calacoto', parent: 'la-paz', sort: 20, l: { es: 'Calacoto', en: 'Calacoto', fr: 'Calacoto', pt: 'Calacoto', de: 'Calacoto', it: 'Calacoto' } },
      { cat: 'cantons', code: 'miraflores', parent: 'la-paz', sort: 30, l: { es: 'Miraflores', en: 'Miraflores', fr: 'Miraflores', pt: 'Miraflores', de: 'Miraflores', it: 'Miraflores' } },
      { cat: 'cantons', code: 'plan-autopista', parent: 'la-paz', sort: 40, l: { es: 'Plan Autopista' } },
      { cat: 'cantons', code: 'el-equipetrol', parent: 'santa-cruz', sort: 50, l: { es: 'Equipetrol', en: 'Equipetrol' } },
      { cat: 'cantons', code: 'primer-anillo', parent: 'santa-cruz', sort: 60, l: { es: 'Primer Anillo', en: 'First Ring' } },
      // Categories
      { cat: 'categories', code: 'electronics', parent: null, sort: 10, l: { es: 'Electrónica', en: 'Electronics', fr: 'Électronique', pt: 'Eletrônicos', de: 'Elektronik', it: 'Elettronica', ar: 'إلكترونيات' } },
      { cat: 'categories', code: 'clothing', parent: null, sort: 20, l: { es: 'Ropa', en: 'Clothing', fr: 'Vêtements', pt: 'Roupas', de: 'Bekleidung', it: 'Abbigliamento', ar: 'ملابس' } },
      { cat: 'categories', code: 'food', parent: null, sort: 30, l: { es: 'Alimentos', en: 'Food', de: 'Lebensmittel' } },
      { cat: 'categories', code: 'home', parent: null, sort: 40, l: { es: 'Hogar', en: 'Home', fr: 'Maison', pt: 'Casa', de: 'Haushalt', it: 'Casa' } },
      { cat: 'categories', code: 'books', parent: null, sort: 50, l: { en: 'Books' } },
      // Subcategories
      { cat: 'subcategories', code: 'phones', parent: 'electronics', sort: 10, l: { es: 'Teléfonos', en: 'Phones', fr: 'Téléphones', pt: 'Telefones', de: 'Telefone', it: 'Telefoni', ar: 'هواتف' } },
      { cat: 'subcategories', code: 'laptops', parent: 'electronics', sort: 20, l: { es: 'Portátiles', en: 'Laptops', fr: 'Ordinateurs portables', pt: 'Notebooks', de: 'Laptops', it: 'Portatili' } },
      { cat: 'subcategories', code: 'tvs', parent: 'electronics', sort: 30, l: { es: 'Televisores', en: 'TVs', fr: 'Téléviseurs', pt: 'TVs', de: 'Fernseher', it: 'TV' } },
      { cat: 'subcategories', code: 'shirts', parent: 'clothing', sort: 40, l: { en: 'Shirts' } },
      { cat: 'subcategories', code: 'pants', parent: 'clothing', sort: 50, l: { es: 'Pantalones', en: 'Pants' } },
      { cat: 'subcategories', code: 'snacks', parent: 'food', sort: 60, l: { es: 'Snacks', en: 'Snacks', fr: 'Snacks', pt: 'Snacks', de: 'Snacks', it: 'Snack' } },
      { cat: 'subcategories', code: 'beverages', parent: 'food', sort: 70, l: { es: 'Bebidas', en: 'Beverages', fr: 'Boissons', pt: 'Bebidas', de: 'Getränke', it: 'Bevande' } },
      { cat: 'subcategories', code: 'fiction', parent: 'books', sort: 80, l: { es: 'Ficción', en: 'Fiction', fr: 'Fiction', pt: 'Ficção', de: 'Belletristik', it: 'Narrativa' } },
      // Brands
      { cat: 'brands', code: 'apple', parent: 'electronics', sort: 10, l: { es: 'Apple', en: 'Apple', fr: 'Apple', pt: 'Apple', de: 'Apple', it: 'Apple', ar: 'آبل' } },
      { cat: 'brands', code: 'samsung', parent: 'electronics', sort: 20, l: { es: 'Samsung', en: 'Samsung', fr: 'Samsung', pt: 'Samsung', de: 'Samsung', it: 'Samsung', ar: 'سامسونغ' } },
      { cat: 'brands', code: 'sony', parent: 'electronics', sort: 30, l: { es: 'Sony', en: 'Sony', fr: 'Sony', pt: 'Sony', de: 'Sony', it: 'Sony' } },
      { cat: 'brands', code: 'nike', parent: 'clothing', sort: 40, l: { es: 'Nike', en: 'Nike', fr: 'Nike', pt: 'Nike', de: 'Nike', it: 'Nike', ar: 'نايكي' } },
      { cat: 'brands', code: 'adidas', parent: 'clothing', sort: 50, l: { es: 'Adidas', en: 'Adidas', fr: 'Adidas', pt: 'Adidas', de: 'Adidas', it: 'Adidas' } },
      { cat: 'brands', code: 'zara', parent: 'clothing', sort: 60, l: { en: 'Zara', fr: 'Zara' } },
      { cat: 'brands', code: 'nestle', parent: 'food', sort: 70, l: { es: 'Nestlé', en: 'Nestlé', fr: 'Nestlé', pt: 'Nestlé', de: 'Nestlé', it: 'Nestlé' } },
      // Order statuses
      { cat: 'order-statuses', code: 'pending', parent: null, sort: 10, l: { es: 'Pendiente', en: 'Pending', fr: 'En attente', pt: 'Pendente', de: 'Ausstehend', it: 'In attesa', ar: 'قيد الانتظار' } },
      { cat: 'order-statuses', code: 'paid', parent: null, sort: 20, l: { es: 'Pagado', en: 'Paid', fr: 'Payé', pt: 'Pago', de: 'Bezahlt', it: 'Pagato', ar: 'مدفوع' } },
      { cat: 'order-statuses', code: 'shipped', parent: null, sort: 30, l: { es: 'Enviado', en: 'Shipped' } },
      { cat: 'order-statuses', code: 'delivered', parent: null, sort: 40, l: { es: 'Entregado', en: 'Delivered', pt: 'Entregue' } },
      { cat: 'order-statuses', code: 'returned', parent: null, sort: 50, l: { en: 'Returned' } },
      { cat: 'order-statuses', code: 'cancelled', parent: null, sort: 60, l: { es: 'Cancelado', en: 'Cancelled', fr: 'Annulé' } },
    ];

    // World cities (catalog 9): 100 entries; English filled, others sparse.
    const WORLD_CITIES = [
      'tokyo', 'delhi', 'shanghai', 'sao-paulo', 'mexico-city', 'cairo', 'mumbai',
      'beijing', 'dhaka', 'osaka', 'new-york', 'karachi', 'buenos-aires', 'chongqing',
      'istanbul', 'kolkata', 'manila', 'lagos', 'rio-de-janeiro', 'tianjin', 'kinshasa',
      'guangzhou', 'los-angeles', 'moscow', 'shenzhen', 'lahore', 'bangalore', 'paris',
      'bogota', 'jakarta', 'chennai', 'lima', 'bangkok', 'seoul', 'nagoya',
      'hyderabad', 'london', 'tehran', 'chicago', 'chengdu', 'nanjing', 'wuhan',
      'ho-chi-minh-city', 'luanda', 'ahmedabad', 'kuala-lumpur', 'xian', 'hong-kong',
      'dongguan', 'hangzhou', 'foshan', 'shenyang', 'riyadh', 'baghdad', 'santiago',
      'surat', 'madrid', 'suzhou', 'pune', 'harbin', 'houston', 'dallas',
      'toronto', 'dar-es-salaam', 'miami', 'belo-horizonte', 'singapore', 'philadelphia',
      'atlanta', 'fukuoka', 'khartoum', 'barcelona', 'johannesburg', 'saint-petersburg',
      'qingdao', 'dalian', 'washington-dc', 'yangon', 'alexandria', 'jinan', 'guadalajara',
      'sydney', 'melbourne', 'nairobi', 'hanoi', 'cape-town', 'changsha', 'urumqi',
      'jiddah', 'kunming', 'ankara', 'kabul', 'hefei', 'shantou', 'changchun', 'addis-ababa',
      'new-taipei', 'nanchang', 'taipei', 'tel-aviv', 'monterrey',
    ];
    const CITY_OVERRIDES: Record<string, Record<string, string>> = {
      'tokyo': { es: 'Tokio', fr: 'Tokyo', pt: 'Tóquio', de: 'Tokio', it: 'Tokyo', ar: 'طوكيو' },
      'mexico-city': { es: 'Ciudad de México', fr: 'Mexico', pt: 'Cidade do México', de: 'Mexiko-Stadt', it: 'Città del Messico', ar: 'مكسيكو سيتي' },
      'cairo': { es: 'El Cairo', fr: 'Le Caire', pt: 'Cairo', de: 'Kairo', it: 'Il Cairo', ar: 'القاهرة' },
      'beijing': { es: 'Pekín', fr: 'Pékin', pt: 'Pequim', de: 'Peking', it: 'Pechino', ar: 'بكين' },
      'moscow': { es: 'Moscú', fr: 'Moscou', pt: 'Moscou', de: 'Moskau', it: 'Mosca', ar: 'موسكو' },
      'paris': { es: 'París', fr: 'Paris', pt: 'Paris', de: 'Paris', it: 'Parigi', ar: 'باريس' },
      'london': { es: 'Londres', fr: 'Londres', pt: 'Londres', de: 'London', it: 'Londra', ar: 'لندن' },
      'new-york': { es: 'Nueva York', fr: 'New York', pt: 'Nova Iorque', de: 'New York', it: 'New York', ar: 'نيويورك' },
      'sao-paulo': { es: 'São Paulo', fr: 'São Paulo', pt: 'São Paulo', de: 'São Paulo', it: 'San Paolo' },
      'rio-de-janeiro': { es: 'Río de Janeiro', fr: 'Rio de Janeiro', pt: 'Rio de Janeiro', de: 'Rio de Janeiro', it: 'Rio de Janeiro' },
      'buenos-aires': { es: 'Buenos Aires', fr: 'Buenos Aires', pt: 'Buenos Aires', de: 'Buenos Aires', it: 'Buenos Aires' },
      'istanbul': { es: 'Estambul', fr: 'Istanbul', pt: 'Istambul', de: 'Istanbul', it: 'Istanbul', ar: 'إسطنبول' },
      'lima': { es: 'Lima', fr: 'Lima', pt: 'Lima', de: 'Lima', it: 'Lima', ar: 'ليما' },
      'madrid': { es: 'Madrid', fr: 'Madrid', pt: 'Madri', de: 'Madrid', it: 'Madrid', ar: 'مدريد' },
      'singapore': { es: 'Singapur', fr: 'Singapour', pt: 'Singapura', de: 'Singapur', it: 'Singapore', ar: 'سنغافورة' },
      'jakarta': { es: 'Yakarta', fr: 'Jakarta', pt: 'Jacarta', de: 'Jakarta', it: 'Giacarta', ar: 'جاكرتا' },
      'seoul': { es: 'Seúl', fr: 'Séoul', pt: 'Seul', de: 'Seoul', it: 'Seul', ar: 'سيول' },
      'bangkok': { es: 'Bangkok', fr: 'Bangkok', pt: 'Banguecoque', de: 'Bangkok', it: 'Bangkok', ar: 'بانكوك' },
      'sydney': { es: 'Sídney', fr: 'Sydney', pt: 'Sydney', de: 'Sydney', it: 'Sydney', ar: 'سيدني' },
      'cape-town': { es: 'Ciudad del Cabo', fr: 'Le Cap', pt: 'Cidade do Cabo', de: 'Kapstadt', it: 'Città del Capo', ar: 'كيب تاون' },
    };
    const humanize = (s: string) => s.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    WORLD_CITIES.forEach((code, i) => {
      const ov = CITY_OVERRIDES[code] ?? {};
      const l: Record<string, string> = { en: humanize(code) };
      for (const k of ['es', 'fr', 'pt', 'de', 'it', 'ar'] as const) {
        const v = ov[k];
        if (v) l[k] = v;
      }
      protoItems.push({ cat: 'world-cities', code, parent: null, sort: (i + 1) * 10, l });
    });

    // Resolve item ids up-front so cross-catalog parent links resolve regardless
    // of order. Parent-catalog items are created before children (array order).
    const parentKeyByCat: Record<string, string | null> = Object.fromEntries(
      protoCatalogs.map((c) => [c.key, c.parentKey]),
    );
    const protoItemIds: Record<string, string> = {};
    for (const it of protoItems) protoItemIds[`${it.cat}:${it.code}`] = protoItemId(it.cat, it.code);

    for (const it of protoItems) {
      const pKey = parentKeyByCat[it.cat];
      const parentItemId = it.parent && pKey ? protoItemIds[`${pKey}:${it.parent}`] : undefined;
      const label = it.l.es || it.l.en || Object.values(it.l).find(Boolean) || it.code;
      await prisma.catalog_item.upsert({
        where: { id: protoItemId(it.cat, it.code) },
        update: { code: it.code, label, labelTranslations: it.l, parentItemId: parentItemId ?? null, sortOrder: it.sort, updatedAt: Date.now() },
        create: { id: protoItemId(it.cat, it.code), catalogId: protoCatId(it.cat), code: it.code, label, labelTranslations: it.l, parentItemId, sortOrder: it.sort, updatedAt: Date.now() },
      });
    }

    console.log(`  ✓ Seeded ${protoCatalogs.length} prototype catalogs and ${protoItems.length} items (catalog workbench demo)`);
  }

  // Multi-level hierarchical catalog: Organization Structure
  const orgCatalog = await prisma.catalog.upsert({
    where: { id: 'seed-catalog-org-structure-00000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-catalog-org-structure-00000000000000',
      code: 'ORG_STRUCTURE',
      name: 'Organization Structure',
      description: 'Hierarchical organization departments and teams',
      officeId: HQ_OFFICE_ID,
      updatedAt: Date.now(),
    },
  });

  // Create multi-level organization structure
  // Level 1: Departments
  const departments = [
    { code: 'DEPT_ADMIN', label: 'Administration' },
    { code: 'DEPT_OPS', label: 'Operations' },
    { code: 'DEPT_TECH', label: 'Technology' },
  ];

  const deptItems: Record<string, string> = {};
  for (let i = 0; i < departments.length; i++) {
    const dept = departments[i]!;
    const item = await prisma.catalog_item.upsert({
      where: { id: `seed-item-dept-${i}-00000000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-dept-${i}-00000000000000000`,
        catalogId: orgCatalog.id,
        code: dept.code,
        label: dept.label,
        sortOrder: i,
        updatedAt: Date.now(),
      },
    });
    deptItems[dept.code] = item.id;
  }

  // Level 2: Teams under departments
  const teams = [
    { code: 'TEAM_HR', label: 'HR Team', parentCode: 'DEPT_ADMIN' },
    { code: 'TEAM_FINANCE', label: 'Finance Team', parentCode: 'DEPT_ADMIN' },
    { code: 'TEAM_LOGISTICS', label: 'Logistics Team', parentCode: 'DEPT_OPS' },
    { code: 'TEAM_SUPPORT', label: 'Support Team', parentCode: 'DEPT_OPS' },
    { code: 'TEAM_BACKEND', label: 'Backend Team', parentCode: 'DEPT_TECH' },
    { code: 'TEAM_FRONTEND', label: 'Frontend Team', parentCode: 'DEPT_TECH' },
  ];

  const teamItems: Record<string, string> = {};
  for (let i = 0; i < teams.length; i++) {
    const team = teams[i]!;
    const parentId = deptItems[team.parentCode];
    const item = await prisma.catalog_item.upsert({
      where: { id: `seed-item-team-${i}-00000000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-team-${i}-00000000000000000`,
        catalogId: orgCatalog.id,
        code: team.code,
        label: team.label,
        parentItemId: parentId,
        sortOrder: i,
        updatedAt: Date.now(),
      },
    });
    teamItems[team.code] = item.id;
  }

  // Level 3: Roles within teams
  const roles = [
    { code: 'ROLE_HR_MANAGER', label: 'HR Manager', parentCode: 'TEAM_HR' },
    { code: 'ROLE_HR_SPECIALIST', label: 'HR Specialist', parentCode: 'TEAM_HR' },
    { code: 'ROLE_ACCOUNTANT', label: 'Accountant', parentCode: 'TEAM_FINANCE' },
    { code: 'ROLE_AUDITOR', label: 'Auditor', parentCode: 'TEAM_FINANCE' },
    { code: 'ROLE_LOGISTICS_MGR', label: 'Logistics Manager', parentCode: 'TEAM_LOGISTICS' },
    { code: 'ROLE_COURIER', label: 'Courier', parentCode: 'TEAM_LOGISTICS' },
    { code: 'ROLE_SUPPORT_LEAD', label: 'Support Lead', parentCode: 'TEAM_SUPPORT' },
    { code: 'ROLE_SUPPORT_AGENT', label: 'Support Agent', parentCode: 'TEAM_SUPPORT' },
    { code: 'ROLE_BACKEND_LEAD', label: 'Backend Lead', parentCode: 'TEAM_BACKEND' },
    { code: 'ROLE_BACKEND_DEV', label: 'Backend Developer', parentCode: 'TEAM_BACKEND' },
    { code: 'ROLE_FRONTEND_LEAD', label: 'Frontend Lead', parentCode: 'TEAM_FRONTEND' },
    { code: 'ROLE_FRONTEND_DEV', label: 'Frontend Developer', parentCode: 'TEAM_FRONTEND' },
  ];

  for (let i = 0; i < roles.length; i++) {
    const role = roles[i]!;
    const parentId = teamItems[role.parentCode];
    await prisma.catalog_item.upsert({
      where: { id: `seed-item-role-${i}-00000000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-role-${i}-00000000000000000`,
        catalogId: orgCatalog.id,
        code: role.code,
        label: role.label,
        parentItemId: parentId,
        sortOrder: i,
        updatedAt: Date.now(),
      },
    });
  }

  // Multi-level hierarchical catalog: Product Categories
  const productCatalog = await prisma.catalog.upsert({
    where: { id: 'seed-catalog-products-00000000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-catalog-products-00000000000000000',
      code: 'PRODUCT_CATEGORIES',
      name: 'Product Categories',
      description: 'Multi-level product classification system',
      officeId: HQ_OFFICE_ID,
      updatedAt: Date.now(),
    },
  });

  // Level 1: Main categories
  const categories = [
    { code: 'CAT_ELECTRONICS', label: 'Electronics' },
    { code: 'CAT_CLOTHING', label: 'Clothing' },
    { code: 'CAT_FOOD', label: 'Food & Beverages' },
  ];

  const categoryItems: Record<string, string> = {};
  for (let i = 0; i < categories.length; i++) {
    const cat = categories[i]!;
    const item = await prisma.catalog_item.upsert({
      where: { id: `seed-item-cat-${i}-00000000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-cat-${i}-00000000000000000`,
        catalogId: productCatalog.id,
        code: cat.code,
        label: cat.label,
        sortOrder: i,
        updatedAt: Date.now(),
      },
    });
    categoryItems[cat.code] = item.id;
  }

  // Level 2: Subcategories
  const subcategories = [
    { code: 'SUBCAT_COMPUTERS', label: 'Computers', parentCode: 'CAT_ELECTRONICS' },
    { code: 'SUBCAT_PHONES', label: 'Mobile Phones', parentCode: 'CAT_ELECTRONICS' },
    { code: 'SUBCAT_MEN', label: 'Men\'s Clothing', parentCode: 'CAT_CLOTHING' },
    { code: 'SUBCAT_WOMEN', label: 'Women\'s Clothing', parentCode: 'CAT_CLOTHING' },
    { code: 'SUBCAT_FRESH', label: 'Fresh Produce', parentCode: 'CAT_FOOD' },
    { code: 'SUBCAT_BEVERAGE', label: 'Beverages', parentCode: 'CAT_FOOD' },
  ];

  const subcatItems: Record<string, string> = {};
  for (let i = 0; i < subcategories.length; i++) {
    const subcat = subcategories[i]!;
    const parentId = categoryItems[subcat.parentCode];
    const item = await prisma.catalog_item.upsert({
      where: { id: `seed-item-subcat-${i}-00000000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-subcat-${i}-00000000000000000`,
        catalogId: productCatalog.id,
        code: subcat.code,
        label: subcat.label,
        parentItemId: parentId,
        sortOrder: i,
        updatedAt: Date.now(),
      },
    });
    subcatItems[subcat.code] = item.id;
  }

  // Level 3: Specific products
  const products = [
    { code: 'PROD_LAPTOP', label: 'Laptops', parentCode: 'SUBCAT_COMPUTERS' },
    { code: 'PROD_DESKTOP', label: 'Desktop Computers', parentCode: 'SUBCAT_COMPUTERS' },
    { code: 'PROD_SMARTPHONE', label: 'Smartphones', parentCode: 'SUBCAT_PHONES' },
    { code: 'PROD_MENS_SHIRTS', label: 'Men\'s Shirts', parentCode: 'SUBCAT_MEN' },
    { code: 'PROD_MENS_PANTS', label: 'Men\'s Pants', parentCode: 'SUBCAT_MEN' },
    { code: 'PROD_WOMENS_DRESSES', label: 'Women\'s Dresses', parentCode: 'SUBCAT_WOMEN' },
    { code: 'PROD_VEGETABLES', label: 'Vegetables', parentCode: 'SUBCAT_FRESH' },
    { code: 'PROD_FRUITS', label: 'Fruits', parentCode: 'SUBCAT_FRESH' },
    { code: 'PROD_COFFEE', label: 'Coffee', parentCode: 'SUBCAT_BEVERAGE' },
    { code: 'PROD_JUICE', label: 'Juice', parentCode: 'SUBCAT_BEVERAGE' },
  ];

  for (let i = 0; i < products.length; i++) {
    const prod = products[i]!;
    const parentId = subcatItems[prod.parentCode];
    await prisma.catalog_item.upsert({
      where: { id: `seed-item-prod-${i}-00000000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-prod-${i}-00000000000000000`,
        catalogId: productCatalog.id,
        code: prod.code,
        label: prod.label,
        parentItemId: parentId,
        sortOrder: i,
        updatedAt: Date.now(),
      },
    });
  }

  // Additional 6 catalogs to reach 10 total — with 4 in dependency chain
  const translations = CATALOG_TRANSLATIONS;

  // Catalog 5: Industry Sectors (root in dependency chain)
  const industrySectorsCatalog = await prisma.catalog.upsert({
    where: { id: 'seed-catalog-industries-000000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-catalog-industries-000000000000000',
      code: 'INDUSTRY_SECTORS',
      name: translations.en.industryName,
      description: translations.en.industryDesc,
      nameTranslations: {
        es: translations.es.industryName,
        fr: translations.fr.industryName,
        de: translations.de.industryName,
        it: translations.it.industryName,
        pt: translations.pt.industryName,
        ar: translations.ar.industryName,
      },
      descriptionTranslations: {
        es: translations.es.industryDesc,
        fr: translations.fr.industryDesc,
        de: translations.de.industryDesc,
        it: translations.it.industryDesc,
        pt: translations.pt.industryDesc,
        ar: translations.ar.industryDesc,
      },
      officeId: HQ_OFFICE_ID,
      updatedAt: Date.now(),
    },
  });

  // Sample industry items
  const industries = [
    { code: 'IND_TECH', label_en: 'Technology', label_es: 'Tecnología', label_fr: 'Technologie', label_de: 'Technologie', label_it: 'Tecnologia', label_pt: 'Tecnologia', label_ar: 'التكنولوجيا' },
    { code: 'IND_HEALTH', label_en: 'Healthcare', label_es: 'Salud', label_fr: 'Santé', label_de: 'Gesundheitswesen', label_it: 'Sanità', label_pt: 'Saúde', label_ar: 'الرعاية الصحية' },
    { code: 'IND_FINANCE', label_en: 'Finance', label_es: 'Finanzas', label_fr: 'Finance', label_de: 'Finanzen', label_it: 'Finanza', label_pt: 'Finanças', label_ar: 'التمويل' },
  ];

  const industryIds: Record<string, string> = {};
  for (let i = 0; i < industries.length; i++) {
    const ind = industries[i]!;
    const item = await prisma.catalog_item.upsert({
      where: { id: `seed-item-ind-${i}-0000000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-ind-${i}-0000000000000000`,
        catalogId: industrySectorsCatalog.id,
        code: ind.code,
        label: ind.label_en,
        labelTranslations: {
          es: ind.label_es,
          fr: ind.label_fr,
          de: ind.label_de,
          it: ind.label_it,
          pt: ind.label_pt,
          ar: ind.label_ar,
        },
        sortOrder: i,
        updatedAt: Date.now(),
      },
    });
    industryIds[ind.code] = item.id;
  }

  // Catalog 6: Industry Sub-sectors (depends on Industry Sectors)
  const industrySubCatalog = await prisma.catalog.upsert({
    where: { id: 'seed-catalog-industry-sub-00000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-catalog-industry-sub-00000000000000',
      code: 'INDUSTRY_SUBSECTORS',
      name: translations.en.industrySubName,
      description: translations.en.industrySubDesc,
      nameTranslations: {
        es: translations.es.industrySubName,
        fr: translations.fr.industrySubName,
        de: translations.de.industrySubName,
        it: translations.it.industrySubName,
        pt: translations.pt.industrySubName,
        ar: translations.ar.industrySubName,
      },
      descriptionTranslations: {
        es: translations.es.industrySubDesc,
        fr: translations.fr.industrySubDesc,
        de: translations.de.industrySubDesc,
        it: translations.it.industrySubDesc,
        pt: translations.pt.industrySubDesc,
        ar: translations.ar.industrySubDesc,
      },
      officeId: HQ_OFFICE_ID,
      updatedAt: Date.now(),
    },
  });

  // Create dependency: Industry Subsectors depends on Industry Sectors
  await prisma.catalog_dependency.upsert({
    where: {
      childId_parentId: {
        childId: industrySubCatalog.id,
        parentId: industrySectorsCatalog.id,
      },
    },
    update: {},
    create: {
      childId: industrySubCatalog.id,
      parentId: industrySectorsCatalog.id,
    },
  });

  // Sample sub-sector items
  const subSectors = [
    { code: 'SUBSECT_SOFTWARE', parentCode: 'IND_TECH', label_en: 'Software Development', label_es: 'Desarrollo de Software', label_fr: 'Développement de Logiciels', label_de: 'Softwareentwicklung', label_it: 'Sviluppo Software', label_pt: 'Desenvolvimento de Software', label_ar: 'تطوير البرمجيات' },
    { code: 'SUBSECT_HARDWARE', parentCode: 'IND_TECH', label_en: 'Hardware & Infrastructure', label_es: 'Hardware e Infraestructura', label_fr: 'Matériel et Infrastructure', label_de: 'Hardware und Infrastruktur', label_it: 'Hardware e Infrastruttura', label_pt: 'Hardware e Infraestrutura', label_ar: 'الأجهزة والبنية التحتية' },
    { code: 'SUBSECT_CLINICAL', parentCode: 'IND_HEALTH', label_en: 'Clinical Services', label_es: 'Servicios Clínicos', label_fr: 'Services Cliniques', label_de: 'Klinische Dienstleistungen', label_it: 'Servizi Clinici', label_pt: 'Serviços Clínicos', label_ar: 'الخدمات السريرية' },
    { code: 'SUBSECT_BANKING', parentCode: 'IND_FINANCE', label_en: 'Banking', label_es: 'Banca', label_fr: 'Banque', label_de: 'Banking', label_it: 'Banca', label_pt: 'Bancos', label_ar: 'الخدمات المصرفية' },
  ];

  const subSectorIds: Record<string, string> = {};
  for (let i = 0; i < subSectors.length; i++) {
    const sub = subSectors[i]!;
    const parentId = industryIds[sub.parentCode];
    const item = await prisma.catalog_item.upsert({
      where: { id: `seed-item-subsect-${i}-00000000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-subsect-${i}-00000000000000000`,
        catalogId: industrySubCatalog.id,
        code: sub.code,
        label: sub.label_en,
        labelTranslations: {
          es: sub.label_es,
          fr: sub.label_fr,
          de: sub.label_de,
          it: sub.label_it,
          pt: sub.label_pt,
          ar: sub.label_ar,
        },
        parentItemId: parentId,
        sortOrder: i,
        updatedAt: Date.now(),
      },
    });
    subSectorIds[sub.code] = item.id;
  }

  // Catalog 7: Industry Roles (depends on Industry Sub-sectors)
  const industryRolesCatalog = await prisma.catalog.upsert({
    where: { id: 'seed-catalog-industry-roles-000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-catalog-industry-roles-000000000000',
      code: 'INDUSTRY_ROLES',
      name: translations.en.industryRoleName,
      description: translations.en.industryRoleDesc,
      nameTranslations: {
        es: translations.es.industryRoleName,
        fr: translations.fr.industryRoleName,
        de: translations.de.industryRoleName,
        it: translations.it.industryRoleName,
        pt: translations.pt.industryRoleName,
        ar: translations.ar.industryRoleName,
      },
      descriptionTranslations: {
        es: translations.es.industryRoleDesc,
        fr: translations.fr.industryRoleDesc,
        de: translations.de.industryRoleDesc,
        it: translations.it.industryRoleDesc,
        pt: translations.pt.industryRoleDesc,
        ar: translations.ar.industryRoleDesc,
      },
      officeId: HQ_OFFICE_ID,
      updatedAt: Date.now(),
    },
  });

  // Create dependency: Industry Roles depends on Industry Subsectors
  await prisma.catalog_dependency.upsert({
    where: {
      childId_parentId: {
        childId: industryRolesCatalog.id,
        parentId: industrySubCatalog.id,
      },
    },
    update: {},
    create: {
      childId: industryRolesCatalog.id,
      parentId: industrySubCatalog.id,
    },
  });

  // Sample roles
  const industryRoles = [
    { code: 'ROLE_DEV', parentCode: 'SUBSECT_SOFTWARE', label_en: 'Developer', label_es: 'Desarrollador', label_fr: 'Développeur', label_de: 'Entwickler', label_it: 'Sviluppatore', label_pt: 'Desenvolvedor', label_ar: 'مطور' },
    { code: 'ROLE_INFRA', parentCode: 'SUBSECT_HARDWARE', label_en: 'Infrastructure Engineer', label_es: 'Ingeniero de Infraestructura', label_fr: 'Ingénieur Infrastructure', label_de: 'Infrastruktur-Ingenieur', label_it: 'Ingegnere Infrastrutturale', label_pt: 'Engenheiro de Infraestrutura', label_ar: 'مهندس البنية التحتية' },
    { code: 'ROLE_DOCTOR', parentCode: 'SUBSECT_CLINICAL', label_en: 'Physician', label_es: 'Médico', label_fr: 'Médecin', label_de: 'Arzt', label_it: 'Medico', label_pt: 'Médico', label_ar: 'طبيب' },
    { code: 'ROLE_BANKER', parentCode: 'SUBSECT_BANKING', label_en: 'Bank Manager', label_es: 'Gerente de Banco', label_fr: 'Directeur Bancaire', label_de: 'Bankmanager', label_it: 'Direttore Bancario', label_pt: 'Gerente Bancário', label_ar: 'مدير البنك' },
  ];

  for (let i = 0; i < industryRoles.length; i++) {
    const role = industryRoles[i]!;
    const parentId = subSectorIds[role.parentCode];
    await prisma.catalog_item.upsert({
      where: { id: `seed-item-indrole-${i}-000000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-indrole-${i}-000000000000000`,
        catalogId: industryRolesCatalog.id,
        code: role.code,
        label: role.label_en,
        labelTranslations: {
          es: role.label_es,
          fr: role.label_fr,
          de: role.label_de,
          it: role.label_it,
          pt: role.label_pt,
          ar: role.label_ar,
        },
        parentItemId: parentId,
        sortOrder: i,
        updatedAt: Date.now(),
      },
    });
  }

  // Catalog 8: Certification Types (independent root)
  const certTypeCatalog = await prisma.catalog.upsert({
    where: { id: 'seed-catalog-cert-types-00000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-catalog-cert-types-00000000000000',
      code: 'CERTIFICATION_TYPES',
      name: translations.en.certTypeName,
      description: translations.en.certTypeDesc,
      nameTranslations: {
        es: translations.es.certTypeName,
        fr: translations.fr.certTypeName,
        de: translations.de.certTypeName,
        it: translations.it.certTypeName,
        pt: translations.pt.certTypeName,
        ar: translations.ar.certTypeName,
      },
      descriptionTranslations: {
        es: translations.es.certTypeDesc,
        fr: translations.fr.certTypeDesc,
        de: translations.de.certTypeDesc,
        it: translations.it.certTypeDesc,
        pt: translations.pt.certTypeDesc,
        ar: translations.ar.certTypeDesc,
      },
      officeId: HQ_OFFICE_ID,
      updatedAt: Date.now(),
    },
  });

  const certTypes = [
    { code: 'CERT_PROFESSIONAL', label_en: 'Professional', label_es: 'Profesional', label_fr: 'Professionnel', label_de: 'Beruflich', label_it: 'Professionale', label_pt: 'Profissional', label_ar: 'احترافي' },
    { code: 'CERT_ACADEMIC', label_en: 'Academic', label_es: 'Académico', label_fr: 'Académique', label_de: 'Akademisch', label_it: 'Accademico', label_pt: 'Acadêmico', label_ar: 'أكاديمي' },
  ];

  const certTypeIds: Record<string, string> = {};
  for (let i = 0; i < certTypes.length; i++) {
    const cert = certTypes[i]!;
    const item = await prisma.catalog_item.upsert({
      where: { id: `seed-item-certtype-${i}-000000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-certtype-${i}-000000000000000`,
        catalogId: certTypeCatalog.id,
        code: cert.code,
        label: cert.label_en,
        labelTranslations: {
          es: cert.label_es,
          fr: cert.label_fr,
          de: cert.label_de,
          it: cert.label_it,
          pt: cert.label_pt,
          ar: cert.label_ar,
        },
        sortOrder: i,
        updatedAt: Date.now(),
      },
    });
    certTypeIds[cert.code] = item.id;
  }

  // Catalog 9: Certification Levels (depends on Certification Types)
  const certLevelCatalog = await prisma.catalog.upsert({
    where: { id: 'seed-catalog-cert-levels-00000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-catalog-cert-levels-00000000000000',
      code: 'CERTIFICATION_LEVELS',
      name: translations.en.certLevelName,
      description: translations.en.certLevelDesc,
      nameTranslations: {
        es: translations.es.certLevelName,
        fr: translations.fr.certLevelName,
        de: translations.de.certLevelName,
        it: translations.it.certLevelName,
        pt: translations.pt.certLevelName,
        ar: translations.ar.certLevelName,
      },
      descriptionTranslations: {
        es: translations.es.certLevelDesc,
        fr: translations.fr.certLevelDesc,
        de: translations.de.certLevelDesc,
        it: translations.it.certLevelDesc,
        pt: translations.pt.certLevelDesc,
        ar: translations.ar.certLevelDesc,
      },
      officeId: HQ_OFFICE_ID,
      updatedAt: Date.now(),
    },
  });

  // Create dependency: Certification Levels depends on Certification Types
  await prisma.catalog_dependency.upsert({
    where: {
      childId_parentId: {
        childId: certLevelCatalog.id,
        parentId: certTypeCatalog.id,
      },
    },
    update: {},
    create: {
      childId: certLevelCatalog.id,
      parentId: certTypeCatalog.id,
    },
  });

  const certLevels = [
    { code: 'LEVEL_ENTRY', parentCode: 'CERT_PROFESSIONAL', label_en: 'Entry Level', label_es: 'Nivel de Entrada', label_fr: 'Niveau Débutant', label_de: 'Anfängerstufe', label_it: 'Livello Iniziale', label_pt: 'Nível Inicial', label_ar: 'مستوى الدخول' },
    { code: 'LEVEL_INTERMEDIATE', parentCode: 'CERT_PROFESSIONAL', label_en: 'Intermediate', label_es: 'Intermedio', label_fr: 'Intermédiaire', label_de: 'Mittelstufe', label_it: 'Intermedio', label_pt: 'Intermediário', label_ar: 'مستوى متوسط' },
    { code: 'LEVEL_ADVANCED', parentCode: 'CERT_PROFESSIONAL', label_en: 'Advanced', label_es: 'Avanzado', label_fr: 'Avancé', label_de: 'Fortgeschrittene', label_it: 'Avanzato', label_pt: 'Avançado', label_ar: 'مستوى متقدم' },
    { code: 'LEVEL_MASTER', parentCode: 'CERT_ACADEMIC', label_en: 'Master\'s Degree', label_es: 'Maestría', label_fr: 'Master', label_de: 'Magister', label_it: 'Laurea Magistrale', label_pt: 'Mestrado', label_ar: 'درجة الماجستير' },
  ];

  for (let i = 0; i < certLevels.length; i++) {
    const level = certLevels[i]!;
    const parentId = certTypeIds[level.parentCode];
    await prisma.catalog_item.upsert({
      where: { id: `seed-item-certlevel-${i}-0000000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-certlevel-${i}-0000000000000000`,
        catalogId: certLevelCatalog.id,
        code: level.code,
        label: level.label_en,
        labelTranslations: {
          es: level.label_es,
          fr: level.label_fr,
          de: level.label_de,
          it: level.label_it,
          pt: level.label_pt,
          ar: level.label_ar,
        },
        parentItemId: parentId,
        sortOrder: i,
        updatedAt: Date.now(),
      },
    });
  }

  // Catalog 10: Locations (independent)
  await prisma.catalog.upsert({
    where: { id: 'seed-catalog-locations-000000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-catalog-locations-000000000000000',
      code: 'LOCATIONS',
      name: translations.en.locationsName,
      description: translations.en.locationsDesc,
      nameTranslations: {
        es: translations.es.locationsName,
        fr: translations.fr.locationsName,
        de: translations.de.locationsName,
        it: translations.it.locationsName,
        pt: translations.pt.locationsName,
        ar: translations.ar.locationsName,
      },
      descriptionTranslations: {
        es: translations.es.locationsDesc,
        fr: translations.fr.locationsDesc,
        de: translations.de.locationsDesc,
        it: translations.it.locationsDesc,
        pt: translations.pt.locationsDesc,
        ar: translations.ar.locationsDesc,
      },
      officeId: HQ_OFFICE_ID,
      updatedAt: Date.now(),
    },
  });
}

async function seedCompleteDemoData() {
  // Address book entries (directory/contacts) with detailed information
  const contacts = [
    {
      firstName: 'John',
      lastName: 'Smith',
      email: 'john.smith@acme.com',
      emails: ['john.smith@acme.com', 'john.personal@gmail.com'],
      phones: ['+34 91 123 4567', '+34 91 555 1234'],
      organization: 'ACME Corporation',
      type: 'staff',
    },
    {
      firstName: 'María',
      lastName: 'García',
      email: 'maria.garcia@partners.es',
      emails: ['maria.garcia@partners.es'],
      phones: ['+34 93 456 7890', '+34 93 800 2000'],
      organization: 'Partners España SL',
      type: 'partner',
    },
    {
      firstName: 'James',
      lastName: 'Wilson',
      email: 'james.wilson@org.local',
      emails: ['james.wilson@org.local'],
      phones: ['+34 91 234 5678'],
      organization: 'Internal Organization',
      type: 'staff',
    },
    {
      firstName: 'Ana',
      lastName: 'López',
      email: 'ana.lopez@supplies.com',
      emails: ['ana.lopez@supplies.com', 'direct@supplies.com'],
      phones: ['+34 93 345 6789', '+1 415 555 0123'],
      organization: 'Global Supplies Inc',
      type: 'vendor',
    },
    {
      firstName: 'Support',
      lastName: 'Team',
      email: 'support@org.local',
      emails: ['support@org.local', 'emergency@org.local'],
      phones: ['+34 900 123456', '+34 900 654321'],
      organization: 'Internal Support',
      type: 'internal',
    },
  ];

  for (let i = 0; i < contacts.length; i++) {
    const contact = contacts[i]!;
    await prisma.address_book.upsert({
      where: { id: `seed-contact-${i}-00000000000000000000000000` },
      update: {},
      create: {
        id: `seed-contact-${i}-00000000000000000000000000`,
        firstName: contact.firstName,
        lastName: contact.lastName,
        email: contact.email,
        emails: contact.emails as InputJsonValue,
        phones: contact.phones as InputJsonValue,
        organization: contact.organization,
        contactTypeCt: contact.type,
        createdBy: ADMIN_USER_ID,
      },
    });
  }

  // Notifications for admin user
  const notificationTitles = [
    'Welcome to Gallium',
    'Profile updated successfully',
    'New document published',
    'Form response received',
    'System maintenance completed',
  ];

  for (let i = 0; i < notificationTitles.length; i++) {
    await prisma.notification.upsert({
      where: { id: `seed-notif-${i}-0000000000000000000000000000` },
      update: {},
      create: {
        id: `seed-notif-${i}-0000000000000000000000000000`,
        userId: ADMIN_USER_ID,
        title: notificationTitles[i]!,
        body: 'Demo notification content',
        type: 1,
        read: false,
      },
    });
  }

  // Report definitions
  const reports = [
    { name: 'Activity Summary', description: 'Overview of system activities', queryKey: 'activity' },
    { name: 'User Engagement Report', description: 'User activity and engagement metrics', queryKey: 'engagement' },
    { name: 'Data Export Report', description: 'Full exportable data snapshot', queryKey: 'export' },
  ];

  for (let i = 0; i < reports.length; i++) {
    const report = reports[i]!;
    await prisma.report_definition.upsert({
      where: { id: `seed-report-${i}-00000000000000000000000000000` },
      update: {},
      create: {
        id: `seed-report-${i}-00000000000000000000000000000`,
        name: report.name,
        description: report.description,
        queryKey: report.queryKey,
        createdBy: ADMIN_USER_ID,
        status: 'draft',
      },
    });
  }
}

async function main() {
  await seedAdminUser();
  await seedAdminRoleAndMapping();
  await seedHQOffice();
  await seedCasbinPolicies();
  await seedDms();
  await seedForms();
  await seedDemoData();
  await seedCompleteDemoData();
  await seedAiCapabilities();
  await seedFormEngine();
}

main()
  .catch((_e) => { process.exit(1); })
  .finally(() => prisma.$disconnect());
