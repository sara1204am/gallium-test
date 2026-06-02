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
  // ── Shared palette ──────────────────────────────────────────────────────────
  const PRIMARY = '#4f46e5';
  const PRIMARY_LIGHT = '#c7d2fe';
  const PRIMARY_BG = '#f5f3ff';
  const GRAY = '#6b7280';
  const DARK = '#1e1b4b';
  const TEXT = '#111827';
  const BORDER = '#e5e7eb';

  // ── Helper: base element fields ─────────────────────────────────────────────
  const el = (
    id: string,
    type: string,
    x: number, y: number, w: number, h: number,
    props: Record<string, unknown>,
    style: Record<string, unknown> = {},
    binding?: string,
  ) => ({ id, type, x, y, w, h, locked: false, visible: true, props, style, ...(binding ? { binding } : {}) });

  // ── Datasource objects (new format) ─────────────────────────────────────────
  const fichaDs = {
    id: 'ds-ficha-01',
    name: 'Beneficiario',
    type: 'internal',
    queryKey: 'beneficiary-detail',
    columns: [
      { key: 'firstName',  label: 'Nombre',      type: 'text', visible: true },
      { key: 'lastName',   label: 'Apellido',     type: 'text', visible: true },
      { key: 'email',      label: 'Email',        type: 'text', visible: true },
      { key: 'status',     label: 'Estado',       type: 'text', visible: true },
      { key: 'genderCt',   label: 'Género',       type: 'text', visible: true },
      { key: 'gradeLevel', label: 'Nivel',        type: 'text', visible: true },
      { key: 'cityCt',     label: 'Ciudad',       type: 'text', visible: true },
      { key: 'teacherCt',  label: 'Docente',      type: 'text', visible: true },
      { key: 'birthDate',  label: 'Nacimiento',   type: 'date', visible: true },
    ],
    sampleData: [{ firstName: 'Juan', lastName: 'Pérez', email: 'juan@ejemplo.com', status: 'active', genderCt: 'M', gradeLevel: '5to', cityCt: 'La Paz', teacherCt: 'Prof. García', birthDate: '2010-03-15' }],
  };

  const rosterDs = {
    id: 'ds-roster-01',
    name: 'Beneficiarios',
    type: 'internal',
    queryKey: 'beneficiary-list',
    columns: [
      { key: 'firstName',  label: 'Nombre',   type: 'text', visible: true },
      { key: 'lastName',   label: 'Apellido', type: 'text', visible: true },
      { key: 'email',      label: 'Email',    type: 'text', visible: true },
      { key: 'status',     label: 'Estado',   type: 'text', visible: true },
      { key: 'genderCt',   label: 'Género',   type: 'text', visible: true },
      { key: 'gradeLevel', label: 'Nivel',    type: 'text', visible: true },
      { key: 'cityCt',     label: 'Ciudad',   type: 'text', visible: true },
    ],
    sampleData: [
      { firstName: 'Ana',    lastName: 'García', email: 'ana@ejemplo.com',    status: 'active',   genderCt: 'F', gradeLevel: '4to', cityCt: 'Santa Cruz' },
      { firstName: 'Carlos', lastName: 'López',  email: 'carlos@ejemplo.com', status: 'active',   genderCt: 'M', gradeLevel: '6to', cityCt: 'Cochabamba' },
      { firstName: 'María',  lastName: 'Torres', email: 'maria@ejemplo.com',  status: 'inactive', genderCt: 'F', gradeLevel: '3ro', cityCt: 'La Paz'     },
    ],
  };

  const constanciaDs = { ...fichaDs, id: 'ds-constancia-01', name: 'Beneficiario' };

  // ── Canvas: ficha-beneficiario ───────────────────────────────────────────────
  // Individual fact sheet: header strip, 2-column field layout, footer with page number.
  // Self-contained SVG logo as a data URI so the ficha's `image` element always
  // renders without an external asset (C-12/§27 — ficha must use a real image).
  const LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="18" fill="#ffffff"/><text x="20" y="26" font-size="15" text-anchor="middle" fill="#6d28d9" font-family="Arial" font-weight="bold">G10</text></svg>';
  const LOGO_DATA_URI = `data:image/svg+xml;base64,${Buffer.from(LOGO_SVG).toString('base64')}`;

  const fichaCanvas = {
    schemaVersion: 1,
    pages: [{
      id: 'page-1', size: 'A4', orientation: 'portrait',
      margins: { top: 40, right: 40, bottom: 40, left: 40 },
      elements: [
        // Header strip + real logo image (C-12/§27)
        el('hdr-bg',    'shape', 0,   0,   595, 72,  {}, { backgroundColor: PRIMARY }),
        el('hdr-logo',  'image', 40,  16,  40,  40,  { url: LOGO_DATA_URI }, {}),
        el('hdr-title', 'text',  92,  18,  350, 28,  { content: 'Ficha del Beneficiario' }, { fontSize: 20, fontWeight: 'bold', color: '#ffffff' }),
        el('hdr-org',   'text',  440, 22,  115, 18,  { content: 'Gallium-10' },             { fontSize: 11, color: PRIMARY_LIGHT, textAlign: 'right' }),
        // Full name row
        el('name-first', 'text', 40,  92,  240, 30, { content: 'Nombre', datasourceId: fichaDs.id }, { fontSize: 22, fontWeight: 'bold', color: DARK }, 'firstName'),
        el('name-last',  'text', 290, 92,  265, 30, { content: 'Apellido', datasourceId: fichaDs.id }, { fontSize: 22, fontWeight: 'bold', color: DARK }, 'lastName'),
        el('name-sep',   'shape', 40, 126, 515, 1,  {}, { backgroundColor: BORDER }),
        // Status
        el('status-lbl', 'text', 40,  136, 80,  16, { content: 'Estado:' },                                    { fontSize: 10, fontWeight: 'bold', color: GRAY }),
        el('status-val', 'text', 125, 136, 200, 16, { content: '—', datasourceId: fichaDs.id }, { fontSize: 11, color: PRIMARY }, 'status'),
        // Row 1: Email / Género
        el('email-lbl',  'text', 40,  170, 100, 14, { content: 'Email' },           { fontSize: 9,  fontWeight: 'bold', color: GRAY }),
        el('email-val',  'text', 40,  186, 240, 18, { content: '—', datasourceId: fichaDs.id }, { fontSize: 11, color: TEXT }, 'email'),
        el('gender-lbl', 'text', 310, 170, 80,  14, { content: 'Género' },          { fontSize: 9,  fontWeight: 'bold', color: GRAY }),
        el('gender-val', 'text', 310, 186, 245, 18, { content: '—', datasourceId: fichaDs.id }, { fontSize: 11, color: TEXT }, 'genderCt'),
        // Row 2: Nivel / Ciudad
        el('grade-lbl',  'text', 40,  218, 100, 14, { content: 'Nivel / Grado' },   { fontSize: 9,  fontWeight: 'bold', color: GRAY }),
        el('grade-val',  'text', 40,  234, 240, 18, { content: '—', datasourceId: fichaDs.id }, { fontSize: 11, color: TEXT }, 'gradeLevel'),
        el('city-lbl',   'text', 310, 218, 80,  14, { content: 'Ciudad' },          { fontSize: 9,  fontWeight: 'bold', color: GRAY }),
        el('city-val',   'text', 310, 234, 245, 18, { content: '—', datasourceId: fichaDs.id }, { fontSize: 11, color: TEXT }, 'cityCt'),
        // Row 3: Nacimiento / Docente
        el('birth-lbl',   'text', 40,  266, 120, 14, { content: 'Fecha de Nacimiento' }, { fontSize: 9,  fontWeight: 'bold', color: GRAY }),
        el('birth-val',   'text', 40,  282, 240, 18, { content: '—', datasourceId: fichaDs.id }, { fontSize: 11, color: TEXT }, 'birthDate'),
        el('teacher-lbl', 'text', 310, 266, 80,  14, { content: 'Docente' },            { fontSize: 9,  fontWeight: 'bold', color: GRAY }),
        el('teacher-val', 'text', 310, 282, 245, 18, { content: '—', datasourceId: fichaDs.id }, { fontSize: 11, color: TEXT }, 'teacherCt'),
        // Footer
        el('foot-sep',  'shape', 40,  790, 515, 1,  {}, { backgroundColor: BORDER }),
        el('foot-text', 'text',  40,  798, 300, 14, { content: 'Documento generado por Gallium-10' }, { fontSize: 9, color: GRAY }),
        el('foot-page', 'page-number', 460, 798, 95, 14, { prefix: 'Pág. ', suffix: '' }, { fontSize: 9, color: GRAY, textAlign: 'right' }),
      ],
    }],
    selectedPageId: 'page-1',
    selectedElementIds: [],
  };

  // ── Canvas: roster-beneficiarios-oficina ────────────────────────────────────
  // Table with all beneficiaries for the authenticated user's office(s).
  const rosterCanvas = {
    schemaVersion: 1,
    pages: [{
      id: 'page-1', size: 'A4', orientation: 'portrait',
      margins: { top: 40, right: 40, bottom: 40, left: 40 },
      elements: [
        el('hdr-bg',    'shape', 0,  0,  595, 60, {}, { backgroundColor: PRIMARY }),
        el('hdr-title', 'text',  40, 16, 400, 28, { content: 'Nómina de Beneficiarios' }, { fontSize: 18, fontWeight: 'bold', color: '#ffffff' }),
        el('hdr-org',   'text',  440, 20, 115, 18, { content: 'Gallium-10' },             { fontSize: 11, color: PRIMARY_LIGHT, textAlign: 'right' }),
        el('table', 'table', 40, 76, 515, 694, {
          datasourceId: rosterDs.id,
          showHeader: true,
          striped: true,
          columns: [
            { field: 'firstName',  header: 'Nombre',   width: 90,  format: 'text', visible: true },
            { field: 'lastName',   header: 'Apellido', width: 90,  format: 'text', visible: true },
            { field: 'email',      header: 'Email',    width: 150, format: 'text', visible: true },
            { field: 'status',     header: 'Estado',   width: 55,  format: 'text', visible: true },
            { field: 'cityCt',     header: 'Ciudad',   width: 75,  format: 'text', visible: true },
            { field: 'gradeLevel', header: 'Nivel',    width: 55,  format: 'text', visible: true },
          ],
        }, { fontSize: 10 }),
        el('foot-sep',  'shape', 40,  790, 515, 1,  {}, { backgroundColor: BORDER }),
        el('foot-text', 'text',  40,  798, 300, 14, { content: 'Documento generado por Gallium-10' }, { fontSize: 9, color: GRAY }),
        el('foot-page', 'page-number', 460, 798, 95, 14, { prefix: 'Pág. ', suffix: '' }, { fontSize: 9, color: GRAY, textAlign: 'right' }),
      ],
    }],
    selectedPageId: 'page-1',
    selectedElementIds: [],
  };

  // ── Canvas: constancia-beneficiario ─────────────────────────────────────────
  // Formal certificate with decorative border strips, centered name, QR and signature line.
  const constanciaCanvas = {
    schemaVersion: 1,
    pages: [{
      id: 'page-1', size: 'A4', orientation: 'portrait',
      margins: { top: 40, right: 40, bottom: 40, left: 40 },
      elements: [
        // Decorative border strips
        el('top-bar',    'shape', 0, 0,   595, 14, {}, { backgroundColor: PRIMARY }),
        el('bottom-bar', 'shape', 0, 828, 595, 14, {}, { backgroundColor: PRIMARY }),
        // Org header
        el('org-name', 'text', 40, 30, 515, 22, { content: 'GALLIUM-10' }, { fontSize: 13, fontWeight: 'bold', color: PRIMARY, textAlign: 'center' }),
        // Certificate title
        el('cert-title', 'text', 40, 75, 515, 50, { content: 'CONSTANCIA DE INSCRIPCIÓN' }, { fontSize: 26, fontWeight: 'bold', color: DARK, textAlign: 'center' }),
        // Decorative underline
        el('title-line', 'shape', 160, 128, 275, 2, {}, { backgroundColor: PRIMARY }),
        // Intro text
        el('intro', 'text', 80, 150, 435, 30, { content: 'Por medio de la presente se hace constar que:' }, { fontSize: 13, color: '#374151', textAlign: 'center' }),
        // Full name (large, centered)
        el('name-first', 'text', 80,  205, 195, 34, { content: 'Nombre',   datasourceId: constanciaDs.id }, { fontSize: 24, fontWeight: 'bold', color: DARK, textAlign: 'right'  }, 'firstName'),
        el('name-space', 'text', 278, 205, 40,  34, { content: ' '  },                                     { fontSize: 24, fontWeight: 'bold', color: DARK, textAlign: 'center' }),
        el('name-last',  'text', 320, 205, 195, 34, { content: 'Apellido', datasourceId: constanciaDs.id }, { fontSize: 24, fontWeight: 'bold', color: DARK, textAlign: 'left'   }, 'lastName'),
        el('name-line',  'shape', 80, 242, 435, 2,  {}, { backgroundColor: PRIMARY }),
        // Body text
        el('body', 'text', 80, 260, 435, 55, { content: 'se encuentra debidamente inscrito/a y activo/a en nuestro programa educativo, habiendo cumplido con todos los requisitos establecidos.' }, { fontSize: 13, color: '#374151', textAlign: 'center' }),
        // Details box
        el('details-bg', 'shape', 80, 335, 355, 90, {}, { backgroundColor: PRIMARY_BG, borderWidth: 1, borderColor: '#c4b5fd', borderRadius: 6 }),
        el('grade-lbl',  'text', 100, 350, 110, 14, { content: 'Nivel / Grado:' }, { fontSize: 10, fontWeight: 'bold', color: GRAY }),
        el('grade-val',  'text', 215, 350, 200, 14, { content: '—', datasourceId: constanciaDs.id }, { fontSize: 11, color: DARK }, 'gradeLevel'),
        el('city-lbl',   'text', 100, 374, 110, 14, { content: 'Ciudad:' },        { fontSize: 10, fontWeight: 'bold', color: GRAY }),
        el('city-val',   'text', 215, 374, 200, 14, { content: '—', datasourceId: constanciaDs.id }, { fontSize: 11, color: DARK }, 'cityCt'),
        el('status-lbl', 'text', 100, 398, 110, 14, { content: 'Estado:' },        { fontSize: 10, fontWeight: 'bold', color: GRAY }),
        el('status-val', 'text', 215, 398, 200, 14, { content: '—', datasourceId: constanciaDs.id }, { fontSize: 11, color: DARK }, 'status'),
        // QR (right of details box) — resolves at render time to this report's
        // verify URL (/verify/{reportId}) via the system-token pre-pass (C-12/§27).
        el('qr', 'qr', 452, 340, 65, 65, { value: '{{verifyUrl}}' }, {}),
        // Signature line
        el('sig-line',  'shape', 80,  670, 195, 1,  {}, { backgroundColor: '#374151' }),
        el('sig-label', 'text',  80,  676, 195, 14, { content: 'Autorizado por' }, { fontSize: 9,  color: GRAY,     textAlign: 'center' }),
        el('sig-org',   'text',  80,  690, 195, 16, { content: 'Gallium-10' },     { fontSize: 10, color: '#374151', fontWeight: 'bold', textAlign: 'center' }),
        // Footer
        el('foot-sep',  'shape', 40,  760, 515, 1,  {}, { backgroundColor: BORDER }),
        el('foot-text', 'text',  40,  768, 515, 14, { content: 'Este documento tiene validez oficial. Para verificar su autenticidad, escanee el código QR.' }, { fontSize: 9, color: GRAY, textAlign: 'center' }),
      ],
    }],
    selectedPageId: 'page-1',
    selectedElementIds: [],
  };

  // ── Parameters (new format — lowercase types) ────────────────────────────────
  const idParam    = [{ name: 'id', type: 'string', required: true, label: 'Beneficiario', widget: 'entity', source: 'beneficiary', perRecipient: true }] as InputJsonValue;
  const rosterParams = [
    { name: 'officeId', type: 'string', required: false, label: 'ID de oficina (vacío = mis oficinas)' },
    { name: 'status',   type: 'string', required: false, label: 'Estado (active / inactive)' },
  ] as InputJsonValue;

  // ── Public demo report (C-12/§27): no PII, static data, reachable without a
  //    session at /public-reports/demo-public. Showcases showTotals + currentDate.
  const demoPublicDs = {
    id: 'ds-demo-public-01',
    name: 'Demostración',
    type: 'static',
    columns: [
      { key: 'mes',   label: 'Mes',   type: 'text',   visible: true },
      { key: 'total', label: 'Total', type: 'number', visible: true },
    ],
    data: [
      { mes: 'Enero',   total: 120 },
      { mes: 'Febrero', total: 145 },
      { mes: 'Marzo',   total: 98 },
    ],
  };
  const demoPublicCanvas = {
    schemaVersion: 1,
    pages: [{
      id: 'page-1', size: 'A4', orientation: 'portrait',
      margins: { top: 40, right: 40, bottom: 40, left: 40 },
      elements: [
        el('hdr', 'text', 40, 30, 515, 28, { content: 'Reporte Público de Demostración' }, { fontSize: 18, fontWeight: 'bold', color: DARK }),
        el('sub', 'text', 40, 62, 515, 16, { content: 'Generado el {{currentDate}}' }, { fontSize: 10, color: GRAY }),
        el('tbl', 'table', 40, 100, 515, 300, {
          datasourceId: demoPublicDs.id,
          showHeader: true, striped: true, showTotals: true,
          columns: [
            { field: 'mes',   header: 'Mes',   width: 250, format: 'text',   visible: true },
            { field: 'total', header: 'Total', width: 250, format: 'number', visible: true },
          ],
        }, { fontSize: 11 }),
      ],
    }],
    selectedPageId: 'page-1',
    selectedElementIds: [],
  };

  // ── Upsert all example templates ──────────────────────────────────────────────
  const templates = [
    {
      id:          'seed-rpt-ficha-beneficiario-00000',
      name:        'Ficha del Beneficiario',
      slug:        'ficha-beneficiario',
      description: 'Ficha individual con datos personales e información de inscripción.',
      category:    'beneficiary',
      // Single-page detail with an image logo — the frontend (@react-pdf) engine
      // is the right fit (C-12/§27).
      engine:      'frontend',
      requiresSignature: false,
      signatureReason: null as string | null,
      isPublic:    false,
      publicConfig: null as InputJsonValue | null,
      parameters:  idParam,
      datasources: [fichaDs] as InputJsonValue,
      canvasJson:  fichaCanvas as unknown as InputJsonValue,
    },
    {
      id:          'seed-rpt-roster-beneficiarios-000',
      name:        'Nómina de Beneficiarios',
      slug:        'roster-beneficiarios-oficina',
      description: 'Listado completo de beneficiarios de la oficina del usuario.',
      category:    'beneficiary',
      // Variable row count → 'auto' lets the selector route to the backend engine
      // for large rosters.
      engine:      'auto',
      requiresSignature: false,
      signatureReason: null as string | null,
      isPublic:    false,
      publicConfig: null as InputJsonValue | null,
      parameters:  rosterParams,
      datasources: [rosterDs] as InputJsonValue,
      canvasJson:  rosterCanvas as unknown as InputJsonValue,
    },
    {
      id:          'seed-rpt-constancia-beneficiario0',
      name:        'Constancia de Inscripción',
      slug:        'constancia-beneficiario',
      description: 'Constancia formal de inscripción con diseño de certificado y código QR.',
      category:    'certificate',
      // Signed certificate → 'auto'; requiresSignature forces the backend engine
      // + PKI signing, and the QR resolves to /verify/{reportId} (C-12/§27).
      engine:      'auto',
      requiresSignature: true,
      signatureReason: 'Constancia oficial de inscripción' as string | null,
      isPublic:    false,
      publicConfig: null as InputJsonValue | null,
      parameters:  idParam,
      datasources: [constanciaDs] as InputJsonValue,
      canvasJson:  constanciaCanvas as unknown as InputJsonValue,
    },
    {
      id:          'seed-rpt-demo-public-0000000000',
      name:        'Reporte Público de Demostración',
      slug:        'demo-public',
      description: 'Reporte público de ejemplo, accesible sin sesión.',
      category:    'public',
      engine:      'frontend',
      requiresSignature: false,
      signatureReason: null as string | null,
      isPublic:    true,
      publicConfig: { showWatermark: true, requireCaptcha: false, hiddenFields: [] } as InputJsonValue | null,
      parameters:  [] as InputJsonValue,
      datasources: [demoPublicDs] as InputJsonValue,
      canvasJson:  demoPublicCanvas as unknown as InputJsonValue,
    },
  ];

  for (const t of templates) {
    await prisma.reportTemplate.upsert({
      // Match on the unique business key (slug), not id, so re-seeding an existing
      // DB updates the row in place instead of colliding on the slug unique index
      // when the stored id differs (C-12 idempotency).
      where: { slug: t.slug },
      // update: always sync the canvas/datasources/engine/isPublished so re-running fixes stale seeds
      update: {
        canvasJson:  t.canvasJson,
        datasources: t.datasources,
        parameters:  t.parameters,
        engine:      t.engine,
        requiresSignature: t.requiresSignature,
        signatureReason:   t.signatureReason ?? undefined,
        isPublic:          t.isPublic,
        publicConfig:      t.publicConfig ?? undefined,
        isPublished: true,
        lifecycleStatus: 'published',
        updatedAt:   Date.now() / 1000,
      },
      create: {
        id:          t.id,
        name:        t.name,
        slug:        t.slug,
        description: t.description,
        category:    t.category,
        engine:      t.engine,
        requiresSignature: t.requiresSignature,
        signatureReason:   t.signatureReason ?? undefined,
        isPublic:          t.isPublic,
        publicConfig:      t.publicConfig ?? undefined,
        parameters:  t.parameters,
        datasources: t.datasources,
        canvasJson:  t.canvasJson,
        ownerId:     ADMIN_USER_ID,
        isPublished: true,
        lifecycleStatus: 'published',
        updatedAt:   Date.now() / 1000,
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
  .catch((_e) => { console.error(_e); process.exit(1); })
  .finally(() => prisma.$disconnect());
