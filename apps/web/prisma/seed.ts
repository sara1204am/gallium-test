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
  ['role:admin', 'admin:*', 'read'],
  ['role:admin', 'admin:*', 'write'],
  ['role:admin', 'form:*', 'read'],
  ['role:admin', 'form:*', 'update'],
  // Form Engine authoring (SD-1: split read / author / publish).
  // superadmin is covered by the wildcard above.
  ['role:admin', 'form-engine', 'read'],
  ['role:admin', 'form-engine', 'author'],
  ['role:admin', 'form-engine', 'publish'],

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

  // reports module
  ['role:editor', 'report:schedule',    'write'],
  ['role:admin',  'report:broadcast',   'write'],
  ['role:editor', 'report:marketplace', 'read' ],
  ['role:admin',  'report:publish',     'write'],
  ['role:admin',  'report:public',      'admin'],
  ['role:admin',  'report:pki',         'admin'],
  ['role:admin',  'report:apikey',      'admin'],
  ['role:admin',  'datasource:*',       'admin'],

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

async function seedFormEngine() {
  await prisma.form_engine_project.upsert({
    where: { id: FE_PROJECT_ID },
    update: { updatedAt: new Date() },
    create: {
      id: FE_PROJECT_ID,
      name: 'Gallium Forms',
      code: 'gallium',
      description: 'Default Form Engine project (singleton).',
      languages: ['en'],
      defaultLanguage: 'en',
      activeComponentId: FE_COMPONENT_GENERAL_ID,
    },
  });

  await prisma.form_engine_component.upsert({
    where: { id: FE_COMPONENT_GENERAL_ID },
    update: { updatedAt: new Date() },
    create: {
      id: FE_COMPONENT_GENERAL_ID,
      projectId: FE_PROJECT_ID,
      name: 'General',
      description: 'Default component bundled with the seed project.',
      icon: '',
      color: '',
      commonFields: [],
    },
  });

  // Ensure activeComponentId points at the seeded component (in case it was
  // cleared by a previous run before the component existed).
  await prisma.form_engine_project.update({
    where: { id: FE_PROJECT_ID },
    data: { activeComponentId: FE_COMPONENT_GENERAL_ID },
  });

  // The role='common-fields' workbench form mirrors `component.commonFields`.
  // syncGeneralInfoForm at runtime is keyed by (projectId, componentId, role)
  // and uses a deterministic id of `wf_gi_<componentId>` — match it here so
  // re-running the seed (or a runtime sync) is a no-op.
  const generalInfoFormId = `wf_gi_${FE_COMPONENT_GENERAL_ID}`;
  await prisma.form_engine_workbench_form.upsert({
    where: { id: generalInfoFormId },
    update: { updatedAt: new Date() },
    create: {
      id: generalInfoFormId,
      projectId: FE_PROJECT_ID,
      componentId: FE_COMPONENT_GENERAL_ID,
      serviceId: null,
      formId: `general_information_${FE_COMPONENT_GENERAL_ID}`,
      title: 'General Information',
      titleI18n: { en: 'General Information' },
      uid: FE_GENERAL_INFO_FORM_UID,
      fileName: 'general-information.json',
      fileType: 'application/json',
      status: 'analyzed',
      fields: [],
      choiceLists: {},
      choiceListMeta: {},
      columns: [],
      role: 'common-fields',
    },
  });
}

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

}

async function seedReportTemplates() {
  const templates = [
    {
      id: 'seed-rpt-ficha-beneficiario-00000',
      name: 'Beneficiary Fact Sheet',
      slug: 'ficha-beneficiario',
      description: 'Individual beneficiary detail report with personal data and enrollment information.',
      category: 'beneficiary',
      engine: 'chromium',
      parameters: [
        { name: 'id', type: 'String', required: true, description: 'Beneficiary UUID' },
      ] as InputJsonValue,
      datasources: [
        { name: 'beneficiary', type: 'internal', config: { queryName: 'beneficiary-detail' } },
      ] as InputJsonValue,
      canvasJson: { type: 'html', html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:sans-serif;padding:2rem;color:#1a1a1a}h1{font-size:1.5rem;border-bottom:2px solid #4f46e5;padding-bottom:.5rem}.field{display:flex;gap:1rem;padding:.5rem 0;border-bottom:1px solid #e5e7eb}.label{color:#6b7280;width:10rem;flex-shrink:0}</style></head><body><h1>Beneficiary Fact Sheet</h1>{{#with beneficiary.[0]}}<div class="field"><span class="label">Name</span><span>{{firstName}} {{lastName}}</span></div><div class="field"><span class="label">Email</span><span>{{email}}</span></div><div class="field"><span class="label">Status</span><span>{{status}}</span></div><div class="field"><span class="label">Grade</span><span>{{gradeLevel}}</span></div>{{/with}}</body></html>` } as InputJsonValue,
      ownerId: ADMIN_USER_ID,
      isPublished: false,
    },
    {
      id: 'seed-rpt-roster-beneficiarios-000',
      name: 'Beneficiary Roster',
      slug: 'roster-beneficiarios-oficina',
      description: 'Full list of beneficiaries for a given office, suitable for roster printing.',
      category: 'beneficiary',
      engine: 'chromium',
      parameters: [
        { name: 'officeId', type: 'String', required: false, description: 'Office ID (defaults to user office)' },
        { name: 'status', type: 'String', required: false, description: 'Filter by status (active/inactive)' },
      ] as InputJsonValue,
      datasources: [
        { name: 'beneficiaries', type: 'internal', config: { queryName: 'beneficiary-list' } },
      ] as InputJsonValue,
      canvasJson: { type: 'html', html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:sans-serif;padding:2rem;color:#1a1a1a}h1{font-size:1.5rem;border-bottom:2px solid #4f46e5;padding-bottom:.5rem;margin-bottom:1rem}table{width:100%;border-collapse:collapse}th{text-align:left;padding:.5rem;background:#f3f4f6;font-size:.85rem;color:#6b7280}td{padding:.5rem;border-bottom:1px solid #e5e7eb;font-size:.9rem}</style></head><body><h1>Beneficiary Roster</h1><table><thead><tr><th>#</th><th>Name</th><th>Email</th><th>Status</th></tr></thead><tbody>{{#each beneficiaries}}<tr><td>{{@index}}</td><td>{{firstName}} {{lastName}}</td><td>{{email}}</td><td>{{status}}</td></tr>{{/each}}</tbody></table></body></html>` } as InputJsonValue,
      ownerId: ADMIN_USER_ID,
      isPublished: false,
    },
    {
      id: 'seed-rpt-constancia-beneficiario0',
      name: 'Enrollment Certificate',
      slug: 'constancia-beneficiario',
      description: 'Formal enrollment certificate for a beneficiary, suitable for official use.',
      category: 'certificate',
      engine: 'chromium',
      parameters: [
        { name: 'id', type: 'String', required: true, description: 'Beneficiary UUID' },
      ] as InputJsonValue,
      datasources: [
        { name: 'beneficiary', type: 'internal', config: { queryName: 'beneficiary-detail' } },
      ] as InputJsonValue,
      canvasJson: { type: 'html', html: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:Georgia,serif;padding:3rem;color:#1a1a1a;text-align:center}.border{border:4px solid #4f46e5;padding:2rem;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.5rem}h1{font-size:2rem;color:#4f46e5;margin:0}p{font-size:1.1rem;line-height:1.8;max-width:32rem}.name{font-size:1.5rem;font-weight:bold;border-bottom:2px solid #4f46e5;padding-bottom:.5rem}.footer{font-size:.85rem;color:#6b7280;margin-top:2rem}</style></head><body><div class="border"><h1>Certificate of Enrollment</h1><p>This certifies that</p>{{#with beneficiary.[0]}}<div class="name">{{firstName}} {{lastName}}</div><p>is duly enrolled and active in our program.</p>{{/with}}<div class="footer">Gallium-10</div></div></body></html>` } as InputJsonValue,
      ownerId: ADMIN_USER_ID,
      isPublished: false,
    },
  ];

  for (const t of templates) {
    await prisma.reportTemplate.upsert({
      where: { id: t.id },
      update: {},
      create: {
        id: t.id,
        name: t.name,
        slug: t.slug,
        description: t.description,
        category: t.category,
        engine: t.engine,
        parameters: t.parameters,
        datasources: t.datasources,
        canvasJson: t.canvasJson,
        ownerId: t.ownerId,
        isPublished: t.isPublished,
        updatedAt: Date.now() / 1000,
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
  await seedReportTemplates();
}

main()
  .catch((_e) => { process.exit(1); })
  .finally(() => prisma.$disconnect());
