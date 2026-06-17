// Tier 1 init seed — idempotent.
// Seeds the minimum needed for auth + Casbin + DMS read to function in dev:
//   1. Default admin user (admin@ga10.local / Admin123!Admin)
//   2. Default admin role + role_mapping
//   3. Default office (HQ) + user_office membership
//   4. Canonical Casbin policies
//   5. Default dms_def + 4 sample dms rows (with real MinIO objects)
//
// Stable seed IDs prefixed `seed-` so re-runs upsert the same rows.
import { faker } from '@faker-js/faker';
import { type Prisma, PrismaClient } from '@prisma/client';
import type { InputJsonValue } from '@prisma/client/runtime/library';
import bcrypt from 'bcryptjs';
import { storage } from '../src/server/storage';
import { seedSystemViews } from './seed-system-views';
import { seedUsersRoles } from './seed-users-roles';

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
  // super_admin (canonical role.name; subject is `role:<name>`)
  ['role:super_admin', '*', '*'],

  // admin (office-scoped)
  ['role:admin', 'user:*', 'admin'],
  ['role:admin', 'office:*', 'write'],
  ['role:admin', 'office:*', 'read'],
  // Organizational model (migración legacy Casper): centers / services / activities.
  ['role:admin', 'center:*', 'admin'],
  ['role:admin', 'center:*', 'write'],
  ['role:admin', 'center:*', 'read'],
  ['role:admin', 'service:*', 'admin'],
  ['role:admin', 'service:*', 'write'],
  ['role:admin', 'service:*', 'read'],
  ['role:admin', 'activity:*', 'admin'],
  ['role:admin', 'activity:*', 'write'],
  ['role:admin', 'activity:*', 'read'],
  ['role:admin', 'pathway:*', 'admin'],
  ['role:admin', 'pathway:*', 'write'],
  ['role:admin', 'pathway:*', 'read'],
  ['role:admin', 'donation:*', 'admin'],
  ['role:admin', 'donation:*', 'write'],
  ['role:admin', 'donation:*', 'read'],
  ['role:admin', 'beneficiary:*', 'admin'],
  ['role:admin', 'catalog:*', 'admin'],
  ['role:admin', 'dms:*', 'admin'],
  ['role:admin', 'library:*', 'admin'],
  ['role:admin', 'address-book:*', 'admin'],
  ['role:admin', 'alert:*', 'admin'],
  ['role:admin', 'consent:*', 'admin'],
  ['role:admin', 'report:*', 'admin'],
  ['role:admin', 'audit:read', 'read'],
  ['role:super_admin', 'system_settings:*', 'admin'],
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
  // Staff form submission: submit.service enforces `form:<slug>` / `write`.
  // Without this grant NO staff role could POST /api/form-engine/submit (every
  // submit 403'd), mirroring the read/update grants above.
  ['role:admin', 'form:*', 'write'],
  // Form Engine authoring (SD-1: split read / author / publish).
  // superadmin is covered by the wildcard above.
  ['role:admin', 'form-engine', 'read'],
  ['role:admin', 'form-engine', 'author'],
  ['role:admin', 'form-engine', 'publish'],
  ['role:admin', 'form-engine:export', 'write'],
  ['role:admin', 'form:response:amend', 'write'],
  ['role:admin', 'form-engine:profile-config', 'admin'],
  ['role:editor', 'form-engine:export', 'write'],

  // data_import v2 — unified import
  ['role:admin', 'data_import:*', 'admin'],
  ['role:admin', 'data_import:rollback', 'write'],
  ['role:editor', 'data_import:address_book', 'write'],
  ['role:editor', 'data_import:beneficiary', 'write'],
  ['role:editor', 'data_import:history', 'read'],
  ['role:editor', 'data_import:templates', 'read'],
  ['role:editor', 'data_import:templates', 'write'],
  ['role:viewer', 'data_import:history', 'read'],
  ['role:viewer', 'data_import:templates', 'read'],

  // editor
  ['role:editor', 'user:self', 'write'],
  ['role:editor', 'beneficiary:*', 'write'],
  ['role:editor', 'beneficiary:*', 'delete'],
  ['role:editor', 'catalog:*', 'read'],
  ['role:editor', 'center:*', 'read'],
  ['role:editor', 'service:*', 'read'],
  ['role:editor', 'activity:*', 'read'],
  ['role:editor', 'pathway:*', 'read'],
  ['role:editor', 'donation:*', 'write'],
  ['role:editor', 'donation:*', 'read'],
  ['role:editor', 'dms:*', 'write'],
  ['role:editor', 'library:*', 'write'],
  ['role:editor', 'address-book:*', 'write'],
  ['role:editor', 'consent:*', 'write'],
  ['role:editor', 'report:*', 'write'],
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
  ['role:admin',  'report:settings',    'admin'],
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

  // auditor
  ['role:auditor', 'user:self', 'read'],
  ['role:auditor', 'beneficiary:*', 'read'],
  ['role:auditor', 'audit:read', 'read'],

  // beneficiary (legacy v1 portal subject — kept untouched)
  ['role:beneficiary', 'user:self', 'write'],
  ['role:beneficiary', 'beneficiary:self', 'read'],
  ['role:beneficiary', 'consent:self', 'write'],
  ['role:beneficiary', 'library:assigned', 'read'],

  // portal v2 (audience='portal'; enforce() subject is `role:portal`). Self-
  // scoped resources only — beneficiaryId always comes from the JWT, never the
  // request body (spec §9.2). Per v1.0 spec §1.4.
  ['role:portal', 'beneficiary:self', 'read'],
  ['role:portal', 'beneficiary:self', 'write'],
  ['role:portal', 'dms:beneficiary:self', 'read'],
  ['role:portal', 'dms:beneficiary:self', 'create'],
  ['role:portal', 'dms:beneficiary:self', 'delete'],
  ['role:portal', 'form:beneficiary:assigned', 'read'],
  ['role:portal', 'form:beneficiary:assigned', 'write'],
  ['role:portal', 'library:assigned', 'read'],
  ['role:portal', 'ticket:portal:self', 'read'],
  ['role:portal', 'ticket:portal:self', 'create'],
  ['role:portal', 'ticket:portal:self', 'write'],
  ['role:portal', 'notification:portal:self', 'read'],
  ['role:portal', 'notification:portal:self', 'write'],
  ['role:portal', 'certificate:portal:self', 'read'],
  ['role:portal', 'calendar:portal:self', 'read'],
  ['role:portal', 'assistant:portal:self', 'read'],
  ['role:portal', 'consent:self', 'write'],

  // staff portal-account administration (create account, invite, lock/unlock).
  // Granted to staff roles that already manage beneficiaries.
  ['role:admin', 'portal_account:*', 'admin'],
  ['role:editor', 'portal_account:*', 'admin'],
];

// Portal v2 catalogs (spec §2.4 / Apéndice B). Global scope, not form-engine
// editable. Idempotent: catalog upsert by id, items by {catalogId, code}.
const PORTAL_CATALOGS: Array<{
  id: string;
  code: string;
  name: string;
  description: string;
  items: Array<{ code: string; en: string; es: string }>;
}> = [
  {
    id: 'seed-cat-document-category-00000',
    code: 'DOCUMENT_CATEGORY',
    name: 'Document category',
    description: 'Portal DMS document categories.',
    items: [
      { code: 'identity', en: 'Identity', es: 'Identidad' },
      { code: 'housing', en: 'Housing', es: 'Vivienda' },
      { code: 'financial', en: 'Financial', es: 'Financiero' },
      { code: 'health', en: 'Health', es: 'Salud' },
      { code: 'other', en: 'Other', es: 'Otro' },
    ],
  },
  {
    id: 'seed-cat-faq-category-0000000000',
    code: 'FAQ_CATEGORY',
    name: 'FAQ category',
    description: 'Help-center FAQ groupings.',
    items: [
      { code: 'account', en: 'Account', es: 'Cuenta' },
      { code: 'documents', en: 'Documents', es: 'Documentos' },
      { code: 'forms', en: 'Forms', es: 'Formularios' },
      { code: 'privacy', en: 'Privacy', es: 'Privacidad' },
    ],
  },
  {
    id: 'seed-cat-ticket-category-0000000',
    code: 'TICKET_CATEGORY',
    name: 'Ticket category',
    description: 'Support-ticket categories.',
    items: [
      { code: 'documents', en: 'Documents', es: 'Documentos' },
      { code: 'forms', en: 'Forms', es: 'Formularios' },
      { code: 'profile', en: 'Profile', es: 'Perfil' },
      { code: 'technical', en: 'Technical', es: 'Técnico' },
      { code: 'other', en: 'Other', es: 'Otro' },
    ],
  },
  {
    id: 'seed-cat-library-type-0000000000',
    code: 'LIBRARY_TYPE',
    name: 'Library type',
    description: 'Resource-library item types.',
    items: [
      { code: 'pdf', en: 'PDF', es: 'PDF' },
      { code: 'link', en: 'Link', es: 'Enlace' },
      { code: 'video', en: 'Video', es: 'Vídeo' },
      { code: 'image', en: 'Image', es: 'Imagen' },
    ],
  },
  {
    id: 'seed-cat-certificate-type-000000',
    code: 'CERTIFICATE_TYPE',
    name: 'Certificate type',
    description: 'Certificate / letter / constancy types.',
    items: [
      { code: 'certificate', en: 'Certificate', es: 'Certificado' },
      { code: 'letter', en: 'Letter', es: 'Carta' },
      { code: 'constancy', en: 'Constancy', es: 'Constancia' },
    ],
  },
  {
    id: 'seed-cat-event-type-00000000000',
    code: 'EVENT_TYPE',
    name: 'Event type',
    description: 'Calendar event types.',
    items: [
      { code: 'appointment', en: 'Appointment', es: 'Cita' },
      { code: 'deadline', en: 'Deadline', es: 'Fecha límite' },
      { code: 'event', en: 'Event', es: 'Evento' },
    ],
  },
];

async function seedPortalCatalogs() {
  for (const cat of PORTAL_CATALOGS) {
    await prisma.catalog.upsert({
      where: { id: cat.id },
      update: { name: cat.name, description: cat.description, updatedAt: Date.now() },
      create: {
        id: cat.id,
        code: cat.code,
        name: cat.name,
        description: cat.description,
        scope: 'global',
        feEditable: false,
        updatedAt: Date.now(),
      },
    });
    for (let i = 0; i < cat.items.length; i++) {
      const opt = cat.items[i];
      if (!opt) continue;
      const labelTranslations: InputJsonValue = { en: opt.en, es: opt.es };
      await prisma.catalog_item.upsert({
        where: { catalogId_code: { catalogId: cat.id, code: opt.code } },
        update: { label: opt.en, labelTranslations, sortOrder: i, active: true, updatedAt: Date.now() },
        create: {
          id: `seed-ci-${cat.code}-${opt.code}`.padEnd(34, '0').slice(0, 34),
          catalogId: cat.id,
          code: opt.code,
          label: opt.en,
          labelTranslations,
          sortOrder: i,
          active: true,
          updatedAt: Date.now(),
        },
      });
    }
  }
  console.log(`  ✓ portal catalogs (${PORTAL_CATALOGS.length})`);
}

// ─── Beneficiary catalogs (gender / grade / city / marital / education / country) ──
// Drive the beneficiary form's dropdown/radio fields. Item codes match the values
// stored in `beneficiary.*Ct` (so existing rows resolve to labels); CITY/COUNTRY
// re-align the seed data (see seedBeneficiaries).
const BENEFICIARY_CATALOGS: Array<{
  id: string;
  code: string;
  name: string;
  description: string;
  items: Array<{ code: string; en: string; es: string }>;
}> = [
  {
    id: 'seed-cat-gender-00000000000000',
    code: 'GENDER',
    name: 'Gender',
    description: 'Beneficiary gender.',
    items: [
      { code: 'male', en: 'Male', es: 'Masculino' },
      { code: 'female', en: 'Female', es: 'Femenino' },
      { code: 'non_binary', en: 'Non-binary', es: 'No binario' },
      { code: 'prefer_not_to_say', en: 'Prefer not to say', es: 'Prefiero no decir' },
    ],
  },
  {
    id: 'seed-cat-grade-level-0000000000',
    code: 'GRADE_LEVEL',
    name: 'Grade level',
    description: 'Academic grade level.',
    items: [
      { code: '1st', en: 'Grade 1', es: '1.º' },
      { code: '2nd', en: 'Grade 2', es: '2.º' },
      { code: '3rd', en: 'Grade 3', es: '3.º' },
      { code: '4th', en: 'Grade 4', es: '4.º' },
      { code: '5th', en: 'Grade 5', es: '5.º' },
      { code: '6th', en: 'Grade 6', es: '6.º' },
      { code: '7th', en: 'Grade 7', es: '7.º' },
      { code: '8th', en: 'Grade 8', es: '8.º' },
      { code: '9th', en: 'Grade 9', es: '9.º' },
      { code: '10th', en: 'Grade 10', es: '10.º' },
      { code: '11th', en: 'Grade 11', es: '11.º' },
      { code: '12th', en: 'Grade 12', es: '12.º' },
      { code: 'University', en: 'University', es: 'Universidad' },
    ],
  },
  {
    id: 'seed-cat-marital-status-0000000',
    code: 'MARITAL_STATUS',
    name: 'Marital status',
    description: 'Beneficiary marital status.',
    items: [
      { code: 'single', en: 'Single', es: 'Soltero/a' },
      { code: 'married', en: 'Married', es: 'Casado/a' },
      { code: 'divorced', en: 'Divorced', es: 'Divorciado/a' },
      { code: 'widowed', en: 'Widowed', es: 'Viudo/a' },
      { code: 'other', en: 'Other', es: 'Otro' },
    ],
  },
  {
    id: 'seed-cat-education-level-000000',
    code: 'EDUCATION_LEVEL',
    name: 'Education level',
    description: 'Highest education level reached.',
    items: [
      { code: 'primary', en: 'Primary', es: 'Primaria' },
      { code: 'secondary', en: 'Secondary', es: 'Secundaria' },
      { code: 'technical', en: 'Technical', es: 'Técnico' },
      { code: 'university', en: 'University', es: 'Universidad' },
      { code: 'postgraduate', en: 'Postgraduate', es: 'Posgrado' },
      { code: 'other', en: 'Other', es: 'Otro' },
    ],
  },
  {
    id: 'seed-cat-city-000000000000000000',
    code: 'CITY',
    name: 'City',
    description: 'Beneficiary city.',
    items: [
      { code: 'madrid', en: 'Madrid', es: 'Madrid' },
      { code: 'barcelona', en: 'Barcelona', es: 'Barcelona' },
      { code: 'valencia', en: 'Valencia', es: 'Valencia' },
      { code: 'seville', en: 'Seville', es: 'Sevilla' },
      { code: 'malaga', en: 'Malaga', es: 'Málaga' },
      { code: 'bilbao', en: 'Bilbao', es: 'Bilbao' },
      { code: 'alicante', en: 'Alicante', es: 'Alicante' },
      { code: 'zaragoza', en: 'Zaragoza', es: 'Zaragoza' },
    ],
  },
  {
    id: 'seed-cat-country-0000000000000000',
    code: 'COUNTRY',
    name: 'Country',
    description: 'Country of residence.',
    items: [
      { code: 'US', en: 'United States', es: 'Estados Unidos' },
      { code: 'MX', en: 'Mexico', es: 'México' },
      { code: 'ES', en: 'Spain', es: 'España' },
      { code: 'FR', en: 'France', es: 'Francia' },
      { code: 'DE', en: 'Germany', es: 'Alemania' },
      { code: 'BR', en: 'Brazil', es: 'Brasil' },
      { code: 'GB', en: 'United Kingdom', es: 'Reino Unido' },
      { code: 'NG', en: 'Nigeria', es: 'Nigeria' },
      { code: 'AR', en: 'Argentina', es: 'Argentina' },
      { code: 'CO', en: 'Colombia', es: 'Colombia' },
    ],
  },
];

async function seedBeneficiaryCatalogs() {
  for (const cat of BENEFICIARY_CATALOGS) {
    await prisma.catalog.upsert({
      where: { id: cat.id },
      update: { name: cat.name, description: cat.description, updatedAt: Date.now() },
      create: {
        id: cat.id,
        code: cat.code,
        name: cat.name,
        description: cat.description,
        scope: 'global',
        feEditable: false,
        updatedAt: Date.now(),
      },
    });
    for (let i = 0; i < cat.items.length; i++) {
      const opt = cat.items[i];
      if (!opt) continue;
      const labelTranslations: InputJsonValue = { en: opt.en, es: opt.es };
      await prisma.catalog_item.upsert({
        where: { catalogId_code: { catalogId: cat.id, code: opt.code } },
        update: { label: opt.en, labelTranslations, sortOrder: i, active: true, updatedAt: Date.now() },
        create: {
          id: `seed-ci-${cat.code}-${opt.code}`.padEnd(34, '0').slice(0, 34),
          catalogId: cat.id,
          code: opt.code,
          label: opt.en,
          labelTranslations,
          sortOrder: i,
          active: true,
          updatedAt: Date.now(),
        },
      });
    }
  }
  console.log(`  ✓ beneficiary catalogs (${BENEFICIARY_CATALOGS.length})`);
}

/** Item codes for a beneficiary catalog (used to align seed data to catalog values). */
function beneCatalogCodes(code: string): string[] {
  return BENEFICIARY_CATALOGS.find((c) => c.code === code)?.items.map((i) => i.code) ?? [];
}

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

// Unified consent: seed a default ACTIVE staff agreement so the staff gate works
// out of the box. Idempotent via the unique versionId / (agreementId, lang).
async function seedConsent() {
  const agreement = await prisma.consent_agreement.upsert({
    where: { versionId: 'staff-1.0' },
    update: {},
    create: {
      versionId: 'staff-1.0',
      audience: 'staff',
      isActive: true,
      createdById: ADMIN_USER_ID,
    },
  });
  await prisma.consent_translation.upsert({
    where: { agreementId_lang: { agreementId: agreement.id, lang: 'en' } },
    update: {},
    create: {
      agreementId: agreement.id,
      lang: 'en',
      defaultLang: true,
      title: 'Acceptable Use & Data Handling Agreement',
      content: `<h2>Acceptable Use &amp; Data Handling Agreement</h2>
<p>This agreement governs your access to the Gallium platform as a member of staff. By accepting, you acknowledge that you have read and understood the terms below.</p>
<h3>1. Authorised access</h3>
<p>You will access beneficiary and subject records strictly in connection with your assigned duties.</p>
<h3>2. Confidentiality</h3>
<p>All personal data processed within Gallium is confidential. You will not disclose, copy, or transmit any record outside the approved systems and channels.</p>
<h3>3. Security obligations</h3>
<ul><li>Keep your credentials private and never share your account.</li><li>Lock your session when leaving your workstation.</li><li>Report any suspected breach to the Data Protection Officer without delay.</li></ul>
<h3>4. Lawful processing</h3>
<p>You will process personal data only on a lawful basis and in line with the organisation's GDPR policies and retention schedules.</p>
<h3>5. Accountability</h3>
<p>Your actions within the platform are logged. Misuse may result in disciplinary action and, where applicable, legal consequences.</p>`,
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
    update: {
      typeId: 'HQ',
      icon: '🏢',
      countryCt: 'United States',
      cityCt: 'New York',
      gpsCoordinates: '40.7128,-74.0060',
      hours: [{ days: 'Mon-Fri', openTime: '09:00', closeTime: '17:00' }],
      updatedAt: Date.now(),
    },
    create: {
      id: HQ_OFFICE_ID,
      name: 'Headquarters',
      code: 'HQ',
      typeId: 'HQ',
      icon: '🏢',
      countryCt: 'United States',
      cityCt: 'New York',
      gpsCoordinates: '40.7128,-74.0060',
      hours: [{ days: 'Mon-Fri', openTime: '09:00', closeTime: '17:00' }],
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

// Seeds 15 offices in a hierarchy with every field randomly populated.
// Idempotent: fixed ids + codes (upsert by id); only the field VALUES are
// randomized per run, which is fine for demo data. HQ/NORTH/SOUTH keep their
// existing ids so admin user_office + beneficiary links stay valid.
async function seedOffices() {
  const TYPES = [
    'HQ', 'REGIONAL_OFFICE', 'HOSPITAL', 'CLINIC', 'PHARMACY', 'LABORATORY',
    'ADMINISTRATIVE', 'WAREHOUSE', 'FIELD_OFFICE', 'OTHER',
  ] as const;
  const ICONS = ['🏢', '🏥', '🏨', '💊', '🔬', '📦', '🏕️', '🌎', '🌏', '🗂️', '🏛️', '🏪', '🧪', '🩺', '🚑'];
  const DAYS = ['Mon-Fri', 'Mon-Sat', 'Mon-Sun', 'Tue-Sat'];
  const LOCATIONS = [
    { city: 'New York', region: 'New York', country: 'United States', gps: '40.7128,-74.0060', postal: '10001', street: 'Fifth Avenue' },
    { city: 'Boston', region: 'Massachusetts', country: 'United States', gps: '42.3601,-71.0589', postal: '02108', street: 'Beacon Street' },
    { city: 'Miami', region: 'Florida', country: 'United States', gps: '25.7617,-80.1918', postal: '33101', street: 'Ocean Drive' },
    { city: 'Chicago', region: 'Illinois', country: 'United States', gps: '41.8781,-87.6298', postal: '60601', street: 'Michigan Avenue' },
    { city: 'San Francisco', region: 'California', country: 'United States', gps: '37.7749,-122.4194', postal: '94103', street: 'Market Street' },
    { city: 'Seattle', region: 'Washington', country: 'United States', gps: '47.6062,-122.3321', postal: '98101', street: 'Pike Street' },
    { city: 'Denver', region: 'Colorado', country: 'United States', gps: '39.7392,-104.9903', postal: '80202', street: 'Larimer Street' },
    { city: 'Austin', region: 'Texas', country: 'United States', gps: '30.2672,-97.7431', postal: '78701', street: 'Congress Avenue' },
    { city: 'Toronto', region: 'Ontario', country: 'Canada', gps: '43.6532,-79.3832', postal: 'M5H 2N2', street: 'Queen Street West' },
    { city: 'London', region: 'England', country: 'United Kingdom', gps: '51.5074,-0.1278', postal: 'SW1A 1AA', street: 'Whitehall' },
    { city: 'Madrid', region: 'Comunidad de Madrid', country: 'Spain', gps: '40.4168,-3.7038', postal: '28013', street: 'Gran Vía' },
    { city: 'Mexico City', region: 'CDMX', country: 'Mexico', gps: '19.4326,-99.1332', postal: '06000', street: 'Avenida Reforma' },
    { city: 'Berlin', region: 'Berlin', country: 'Germany', gps: '52.5200,13.4050', postal: '10115', street: 'Unter den Linden' },
    { city: 'São Paulo', region: 'São Paulo', country: 'Brazil', gps: '-23.5505,-46.6333', postal: '01310-100', street: 'Avenida Paulista' },
    { city: 'Lagos', region: 'Lagos', country: 'Nigeria', gps: '6.5244,3.3792', postal: '100001', street: 'Broad Street' },
  ];

  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)] as T;
  const randInt = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
  const time = (h: number) => `${String(h).padStart(2, '0')}:00`;
  const randHours = () => Array.from({ length: randInt(1, 3) }, () => ({
    days: pick(DAYS),
    openTime: time(randInt(6, 9)),
    closeTime: time(randInt(16, 20)),
  }));
  const randPhone = () => `+1 ${randInt(200, 989)} ${randInt(200, 989)} ${String(randInt(0, 9999)).padStart(4, '0')}`;

  const specs: Array<{ id: string; code: string; name: string; parent: string | null }> = [
    { id: HQ_OFFICE_ID, code: 'HQ', name: 'Headquarters', parent: null },
    { id: 'seed-office-north-00000000000000', code: 'NORTH', name: 'Regional Office - North', parent: HQ_OFFICE_ID },
    { id: 'seed-office-south-00000000000000', code: 'SOUTH', name: 'Regional Office - South', parent: HQ_OFFICE_ID },
    { id: 'seed-office-0004-000000000000000', code: 'HOSP-NYC', name: 'NYC General Hospital', parent: 'seed-office-north-00000000000000' },
    { id: 'seed-office-0005-000000000000000', code: 'CLIN-BOS', name: 'Boston North Clinic', parent: 'seed-office-north-00000000000000' },
    { id: 'seed-office-0006-000000000000000', code: 'LAB-NYC', name: 'NYC Research Lab', parent: 'seed-office-0004-000000000000000' },
    { id: 'seed-office-0007-000000000000000', code: 'PHAR-MIA', name: 'Miami Pharmacy', parent: 'seed-office-south-00000000000000' },
    { id: 'seed-office-0008-000000000000000', code: 'CLIN-AUS', name: 'Austin Clinic', parent: 'seed-office-south-00000000000000' },
    { id: 'seed-office-0009-000000000000000', code: 'WARE-CHI', name: 'Chicago Warehouse', parent: HQ_OFFICE_ID },
    { id: 'seed-office-0010-000000000000000', code: 'ADMIN-SF', name: 'San Francisco Admin', parent: HQ_OFFICE_ID },
    { id: 'seed-office-0011-000000000000000', code: 'FIELD-SEA', name: 'Seattle Field Office', parent: 'seed-office-0010-000000000000000' },
    { id: 'seed-office-0012-000000000000000', code: 'HOSP-LON', name: 'London Hospital', parent: HQ_OFFICE_ID },
    { id: 'seed-office-0013-000000000000000', code: 'CLIN-MAD', name: 'Madrid Clinic', parent: 'seed-office-0012-000000000000000' },
    { id: 'seed-office-0014-000000000000000', code: 'LAB-BER', name: 'Berlin Lab', parent: 'seed-office-0012-000000000000000' },
    { id: 'seed-office-0015-000000000000000', code: 'FIELD-LAG', name: 'Lagos Field Office', parent: 'seed-office-south-00000000000000' },
  ];

  for (let i = 0; i < specs.length; i++) {
    const s = specs[i];
    const loc = LOCATIONS[i % LOCATIONS.length];
    if (!s || !loc) continue;
    const streetNo = randInt(10, 999);
    const create = {
      id: s.id,
      name: s.name,
      code: s.code,
      typeId: s.id === HQ_OFFICE_ID ? ('HQ' as const) : pick(TYPES),
      icon: pick(ICONS),
      countryCt: loc.country,
      regionCt: loc.region,
      cityCt: loc.city,
      gpsCoordinates: loc.gps,
      address: `${streetNo} ${loc.street}, ${loc.city}, ${loc.postal}, ${loc.country}`,
      addressStreet: `${streetNo} ${loc.street}`,
      addressPostalCode: loc.postal,
      addressCity: loc.city,
      addressCountry: loc.country,
      hours: randHours(),
      phone: randPhone(),
      notes: `Auto-seeded ${loc.city} office.`,
      status: s.id === HQ_OFFICE_ID ? true : Math.random() > 0.2,
      officeDependencyId: s.parent,
      updatedAt: Date.now(),
    };
    const { id: _id, ...update } = create;
    await prisma.office.upsert({ where: { id: s.id }, update, create });
  }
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
      update: { updatedAt: Date.now(), officeId: HQ_OFFICE_ID, version: 1 },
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
        version: 1,
        updatedAt: Date.now(),
      },
    });

    // v1 history row so the preview "Historial" tab has content in dev.
    await prisma.dms_version.upsert({
      where: { documentId_version: { documentId: doc.id, version: 1 } },
      update: { fileName: doc.fileName, filePath: key, fileSize: body.length },
      create: {
        id: `${doc.id}-v1`.slice(0, 50),
        documentId: doc.id,
        version: 1,
        fileName: doc.fileName,
        filePath: key,
        fileSize: body.length,
        fileMime: doc.fileMime,
        scanStatus: 'CLEAN',
        userId: ADMIN_USER_ID,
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
  {
    // The beneficiary create/edit form, rendered by Ga10FormsRenderer. Field
    // `name`s match the `beneficiary` columns so the wrapper maps values 1:1.
    // Catalog selects use the seeded beneficiary catalogs; `officeId` options
    // (OFFICE) and the photo upload are wired at render time.
    id: 'seed-form-beneficiary-base-00000',
    slug: 'beneficiary_base',
    name: 'Beneficiary',
    description: 'Core beneficiary record — identity, profile and assignment.',
    fields: [
      { name: '__identity', type: 'section', label: 'Identity' },
      { name: 'firstName', type: 'text', label: 'First name', required: true, placeholder: 'e.g. Amara' },
      { name: 'lastName', type: 'text', label: 'Last name', required: true, placeholder: 'e.g. Okafor' },
      { name: 'email', type: 'email', label: 'Email', required: true, placeholder: 'name@example.org' },
      { name: 'username', type: 'text', label: 'Username', required: true, placeholder: 'aokafor' },
      {
        name: 'password',
        type: 'password',
        label: 'Password',
        required: false,
        help: 'Min 12 characters, 1 number and 1 symbol. Leave blank when editing to keep the current one.',
        validators: [
          { kind: 'minLength', args: { value: 12 } },
          { kind: 'pattern', args: { value: '(?=.*\\d)(?=.*[^A-Za-z0-9])', message: 'Min 12 chars, 1 number and 1 symbol.' } },
        ],
      },
      {
        name: 'status',
        type: 'select',
        label: 'Status',
        options: [
          { value: 'active', label: 'Active' },
          { value: 'inactive', label: 'Inactive' },
        ],
      },
      {
        name: 'profilePhoto',
        type: 'image',
        label: 'Profile photo',
        ui: { upload: 'dms', categoryCt: 'profile_photo' },
      },

      { name: '__profile', type: 'section', label: 'Profile' },
      { name: 'genderCt', type: 'select', label: 'Gender', catalog: { catalog: 'GENDER' } },
      { name: 'gradeLevel', type: 'select', label: 'Grade level', catalog: { catalog: 'GRADE_LEVEL' } },
      { name: 'cityCt', type: 'select', label: 'City', catalog: { catalog: 'CITY' } },
      { name: 'maritalStatusCt', type: 'select', label: 'Marital status', catalog: { catalog: 'MARITAL_STATUS' } },
      { name: 'educationLevelCt', type: 'select', label: 'Education level', catalog: { catalog: 'EDUCATION_LEVEL' } },
      { name: 'addressCountryCt', type: 'select', label: 'Country', catalog: { catalog: 'COUNTRY' } },
      { name: 'teacherCt', type: 'text', label: 'Teacher / caseworker', placeholder: 'e.g. Ms. Harper' },
      { name: 'birthDate', type: 'date', label: 'Birth date' },

      { name: '__assignment', type: 'section', label: 'Assignment' },
      { name: 'officeId', type: 'select', label: 'Office', required: true, catalog: { catalog: 'OFFICE' } },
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

// ── Form 1 of 4: a comprehensive form exercising EVERY authoring field type
//    (FormEngineFieldType, incl. the Tier-2 renderers) plus every layout container.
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

// ── Form 2 of 4: Job application.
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

// ── Form 3 of 4: Event registration.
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

// ── Form 4 of 4: Customer feedback.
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

// 4 random sample forms — one (the first) exercises every field type + container.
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

  // Clean ALL existing example/workbench forms for the project (fresh slate) so
  // re-seeding replaces — not accumulates — the samples. Child rows
  // (versions / drafts / service-form links) cascade on delete.
  const existingForms = await prisma.fe_workbench_form.findMany({
    where: { projectId: FE_PROJECT_ID },
    select: { id: true },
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

async function seedBeneficiaries(northOfficeId: string, southOfficeId: string) {
  faker.seed(20260609);

  // Wipe ALL portal-related tables first (dependency order), then all beneficiaries.
  await prisma.portal_assistant_log.deleteMany({});
  await prisma.portal_library_favorite.deleteMany({});
  await prisma.portal_calendar_event.deleteMany({});
  await prisma.portal_certificate.deleteMany({});
  await prisma.portal_support_ticket_message.deleteMany({});
  await prisma.portal_support_ticket.deleteMany({});
  await prisma.portal_notification.deleteMany({});
  await prisma.portal_email_verification.deleteMany({});
  await prisma.portal_password_reset.deleteMany({});
  await prisma.portal_invitation.deleteMany({});
  await prisma.portal_emergency_contact.deleteMany({});
  await prisma.beneficiary_form_assignment.deleteMany({});
  // Redesign: page-wide sticky notes (cascades on beneficiary delete, but wipe
  // explicitly so a reseed starts clean).
  await prisma.beneficiary_note.deleteMany({});
  // Consolidated History demo rows — seeded sub-entities + their audit trail.
  // Stable id prefixes keep a reseed idempotent (these tables aren't beneficiary-
  // cascading wipes). Order: audit first (no FKs), then the sub-entities.
  await prisma.entity_audit_log.deleteMany({ where: { id: { startsWith: 'seed-baudit-' } } });
  await prisma.dms.deleteMany({ where: { id: { startsWith: 'seed-bdoc-' } } });
  await prisma.alert.deleteMany({ where: { id: { startsWith: 'seed-balert-' } } });
  await prisma.beneficiary.deleteMany({});

  const SAMPLE_PASSWORD_HASH = await bcrypt.hash('sample', 12);

  const GENDERS = ['male', 'female', 'prefer_not_to_say'] as const;
  const GRADE_LEVELS = [
    '1st', '2nd', '3rd', '4th', '5th', '6th',
    '7th', '8th', '9th', '10th', '11th', '12th', 'University',
  ];
  const TEACHERS = [
    'Prof. Lourdes Vega', 'Prof. Enrique Solis', 'Prof. Claudia Rojas',
    'Prof. Andres Paredes', 'Prof. Beatriz Luna', 'Prof. Hugo Miranda',
    'Prof. Diana Fuentes', 'Prof. Raul Santana', 'Prof. Monica Delgado',
    'Prof. Oscar Leiva', 'Prof. Ximena Navarro', 'Prof. Fernando Rios',
    'Prof. Patricia Araya', 'Prof. Gustavo Mendez', 'Prof. Rosa Villegas',
  ];
  const HOBBIES = [
    'reading', 'soccer', 'drawing', 'chess', 'basketball', 'music',
    'swimming', 'dance', 'coding', 'gardening', 'photography', 'cycling',
    'cooking', 'hiking', 'painting', 'theater', 'robotics', 'languages',
  ];
  const SPOKEN_LANGS = ['Spanish', 'English', 'French', 'Portuguese', 'Italian', 'German', 'Catalan'];
  const RISK_LEVELS = ['low', 'medium', 'high'];
  const PROGRAMS = ['tutoring', 'mentorship', 'scholarship', 'vocational', 'sports', 'arts'];
  const LOCALES = ['en', 'es', 'fr', 'de', 'it', 'pt', 'ar'];
  const TIMEZONES = [
    'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'America/Toronto',
    'Europe/London', 'Europe/Madrid', 'Europe/Paris', 'Europe/Berlin',
    'America/Sao_Paulo', 'Africa/Lagos', 'Asia/Dubai',
  ];
  const MARITAL_STATUSES = ['single', 'married', 'divorced', 'widowed', 'other'];
  const EDUCATION_LEVELS = ['primary', 'secondary', 'technical', 'university', 'postgraduate', 'other'];
  const OCCUPATIONS = [
    'Student', 'Teacher', 'Engineer', 'Doctor', 'Nurse', 'Farmer', 'Merchant',
    'Driver', 'Cook', 'Artisan', 'Social Worker', 'Unemployed', 'Retired',
  ];
  // Free-form labels for the redesign Tags column / filter (T1/T2).
  const BENEFICIARY_TAGS = [
    'priority', 'scholarship', 'needs-follow-up', 'medical', 'new-intake',
    'mentorship', 'at-risk', 'graduating', 'transport', 'esl', 'volunteer-family',
  ];

  const now = new Date();

  // Actor for the seeded audit trail + user-owned sub-entities (dms/alert FK a
  // user). `--beneficiary-only` skips seedAdminUser, so fall back to any user,
  // then null (→ "System" in the UI). dms/alert are only seeded when non-null.
  const adminUser = await prisma.user.findUnique({ where: { id: ADMIN_USER_ID }, select: { id: true } });
  const AUDIT_ACTOR_ID = adminUser?.id ?? (await prisma.user.findFirst({ select: { id: true } }))?.id ?? null;

  // Consolidated History (created trail). The app writes entity_audit_log async
  // via the worker; the seed inserts the rows directly so the detail History
  // timeline has real "created" entries. Ids are prefixed `seed-baudit-` for an
  // idempotent reseed (wiped above).
  const auditRows: Prisma.entity_audit_logCreateManyInput[] = [];
  let auditSeq = 0;
  const auditId = () => `seed-baudit-${String(++auditSeq).padStart(7, '0')}-00000000`.slice(0, 50);
  const pushAudit = (
    model: string,
    entityId: string,
    data: Record<string, unknown>,
    userId: string | null,
    createdAt: Date,
  ) => {
    // Dates → ISO so the Json column matches how the app's async audit stores
    // them (the worker JSON-serializes diffs before persisting).
    const serial: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) serial[k] = v instanceof Date ? v.toISOString() : v;
    auditRows.push({ id: auditId(), model, entityId, operation: 'create', userId, diffJson: { data: serial } as InputJsonValue, createdAt });
  };

  for (let i = 1; i <= 100; i++) {
    const num = String(i).padStart(2, '0');
    const firstName = faker.person.firstName();
    const lastName = faker.person.lastName();
    const email = `student${num}@example.com`;
    const username = `student${num}`;

    // Distribute across offices: 1-45 → North, 46-90 → South, 91-100 → HQ.
    const officeId = i <= 45 ? northOfficeId : i <= 90 ? southOfficeId : HQ_OFFICE_ID;

    const isActive = faker.datatype.boolean(0.85);
    const onboardingDone = faker.datatype.boolean(0.75);
    const hasAddress = faker.datatype.boolean(0.7);
    // Catalog-aligned values (codes) so the form dropdowns + table labels resolve.
    const cityCodes = beneCatalogCodes('CITY');
    const countryCodes = beneCatalogCodes('COUNTRY');
    const country = faker.helpers.arrayElement(countryCodes);

    // Captured so the create-audit diff mirrors the row (curated subset below).
    const beneficiaryId = `seed-beneficiary-${num}-000000000000000`;
    const genderCt = faker.helpers.arrayElement(GENDERS);
    const gradeLevel = faker.helpers.arrayElement(GRADE_LEVELS);
    const cityCt = faker.helpers.arrayElement(cityCodes);
    const teacherCt = faker.helpers.arrayElement(TEACHERS);
    const birthDate = faker.date.birthdate({ min: 16, max: 45, mode: 'age' });
    const status = isActive ? 'active' : 'inactive';
    const createdAt = faker.date.recent({ days: 730, refDate: now });

    await prisma.beneficiary.create({
      data: {
        id: beneficiaryId,
        firstName,
        lastName,
        email,
        username,
        password: SAMPLE_PASSWORD_HASH,
        // Portal v2 auth fields
        emailVerified: true,
        emailVerifiedAt: faker.date.recent({ days: 365, refDate: now }),
        sessionVersion: faker.number.int({ min: 0, max: 3 }),
        passwordChangedAt: faker.datatype.boolean(0.3)
          ? faker.date.recent({ days: 90, refDate: now })
          : null,
        lastLoginAt: faker.datatype.boolean(0.6)
          ? faker.date.recent({ days: 30, refDate: now })
          : null,
        failedLoginCount: faker.datatype.boolean(0.1)
          ? faker.number.int({ min: 1, max: 3 })
          : 0,
        onboardingCompletedAt: onboardingDone
          ? faker.date.recent({ days: 300, refDate: now })
          : null,
        // Portal v2 profile fields
        phone: faker.datatype.boolean(0.7) ? faker.phone.number() : null,
        preferredLanguage: faker.helpers.arrayElement(LOCALES),
        timezone: faker.helpers.arrayElement(TIMEZONES),
        occupation: faker.helpers.arrayElement(OCCUPATIONS),
        maritalStatusCt: faker.datatype.boolean(0.6)
          ? faker.helpers.arrayElement(MARITAL_STATUSES)
          : null,
        educationLevelCt: faker.datatype.boolean(0.6)
          ? faker.helpers.arrayElement(EDUCATION_LEVELS)
          : null,
        addressStreet: hasAddress ? faker.location.streetAddress() : null,
        addressCity: hasAddress ? faker.location.city() : null,
        addressState: hasAddress ? faker.location.state() : null,
        addressPostalCode: hasAddress ? faker.location.zipCode() : null,
        addressCountryCt: hasAddress ? country : null,
        // Existing core fields
        genderCt,
        gradeLevel,
        cityCt,
        teacherCt,
        birthDate,
        photo: `https://i.pravatar.cc/150?u=student${num}`,
        objectField: {
          hobbies: faker.helpers.arrayElements(HOBBIES, { min: 1, max: 4 }),
          languages: faker.helpers.arrayElements(SPOKEN_LANGS, { min: 1, max: 3 }),
          program: faker.helpers.arrayElement(PROGRAMS),
          riskLevel: faker.helpers.arrayElement(RISK_LEVELS),
          score: faker.number.int({ min: 0, max: 100 }),
          attendanceRate: faker.number.int({ min: 50, max: 100 }),
          sessionsCompleted: faker.number.int({ min: 0, max: 48 }),
          notes: faker.datatype.boolean(0.7)
            ? `Case notes for ${firstName} ${lastName}: ${faker.lorem.sentence()}`
            : null,
        },
        status,
        softDelete: false,
        officeId,
        // Redesign: free-form tags (0–3 each).
        tags: faker.helpers.arrayElements(BENEFICIARY_TAGS, { min: 0, max: 3 }),
        createdAt,
        lastSyncedAt: faker.datatype.boolean(0.4)
          ? faker.date.recent({ days: 30, refDate: now })
          : null,
        updatedAt: Date.now(),
      },
    });

    // Created-audit for the History timeline (curated, human-meaningful fields).
    pushAudit(
      'beneficiary',
      beneficiaryId,
      { firstName, lastName, email, username, status, genderCt, gradeLevel, cityCt, teacherCt, birthDate, officeId },
      AUDIT_ACTOR_ID,
      createdAt,
    );
  }

  // Redesign: page-wide sticky notes for the first 12 students so the Notes
  // overlay / directory tab has demo content. Authored by Admin Local.
  const NOTE_COLORS = ['yellow', 'pink', 'blue', 'green', 'purple', 'orange'];
  const NOTE_BODIES = [
    'Mentor pairing confirmed. First session booked for next Tuesday after school.',
    'Guardian prefers contact by SMS, evenings only. Do not call during work hours.',
    'Scholarship renewal paperwork due end of term — chase the academic transcript.',
    'Loves science club — flag for the STEM enrichment cohort.',
    'Needs transport assistance on Fridays. Coordinate with the south route.',
    'Follow up on the missing medical consent before the next field trip.',
    'Great progress in reading this term. Share with the family at the next check-in.',
    'At-risk of disengagement — schedule a wellbeing check-in within two weeks.',
  ];
  // Notes authored by the resolved actor (Admin Local under a full seed).
  const noteAuthor = AUDIT_ACTOR_ID;
  const noteRows: Array<{
    id: string; beneficiaryId: string; body: string; color: string;
    x: number; y: number; w: number; h: number; zIndex: number; createdBy: string | null; createdAt: Date;
  }> = [];
  for (let i = 1; i <= 12; i++) {
    const num = String(i).padStart(2, '0');
    const beneficiaryId = `seed-beneficiary-${num}-000000000000000`;
    const count = faker.number.int({ min: 2, max: 4 });
    for (let j = 0; j < count; j++) {
      const body = faker.helpers.arrayElement(NOTE_BODIES);
      const color = faker.helpers.arrayElement(NOTE_COLORS);
      const noteCreatedAt = faker.date.recent({ days: 120, refDate: now });
      const noteId = `seed-note-${num}-${j}-0000000000000000`.slice(0, 50);
      noteRows.push({
        id: noteId,
        beneficiaryId,
        body,
        color,
        x: 40 + (j % 3) * 250,
        y: 130 + Math.floor(j / 3) * 200 + j * 24,
        w: 230,
        h: 165,
        zIndex: j + 1,
        createdBy: noteAuthor,
        createdAt: noteCreatedAt,
      });
      pushAudit('beneficiary_note', noteId, { body, color }, noteAuthor, noteCreatedAt);
    }
  }
  await prisma.beneficiary_note.createMany({ data: noteRows });

  // ── Sub-entity demo rows so the consolidated History shows uploads / alerts /
  // form assignments, not just the beneficiary + note creates. Seeded for the
  // first 12 students. dms/alert need a real user (FK); the form assignment
  // needs an existing form_definition — all resolved defensively.
  const formDef = await prisma.form_definition.findFirst({ where: { softDelete: false }, select: { id: true }, orderBy: { createdAt: 'asc' } });
  const DOC_CATEGORIES = ['academic', 'medical', 'identity', 'financial'];
  const DOC_NAMES = ['Term 1 report', 'Enrollment form', 'Medical consent', 'ID copy', 'Scholarship letter'];
  const ALERT_TITLES = ['Wellbeing check-in', 'Missing document', 'Renewal due', 'Attendance follow-up'];

  const docRows: Prisma.dmsCreateManyInput[] = [];
  const alertRows: Prisma.alertCreateManyInput[] = [];
  const assignmentRows: Prisma.beneficiary_form_assignmentCreateManyInput[] = [];
  let subSeq = 0;
  const subId = (p: string) => `${p}${String(++subSeq).padStart(6, '0')}-00000000`.slice(0, 50);

  for (let i = 1; i <= 12; i++) {
    const num = String(i).padStart(2, '0');
    const beneficiaryId = `seed-beneficiary-${num}-000000000000000`;
    const officeId = i <= 45 ? northOfficeId : southOfficeId;

    // 1–2 documents per student (only when a user exists for the FK).
    if (AUDIT_ACTOR_ID) {
      const docCount = faker.number.int({ min: 1, max: 2 });
      for (let d = 0; d < docCount; d++) {
        const id = subId('seed-bdoc-');
        const name = faker.helpers.arrayElement(DOC_NAMES);
        const categoryCt = faker.helpers.arrayElement(DOC_CATEGORIES);
        const fileName = `${name.toLowerCase().replace(/\s+/g, '-')}.pdf`;
        const fileSize = faker.number.int({ min: 80_000, max: 2_400_000 });
        const createdAt = faker.date.recent({ days: 90, refDate: now });
        docRows.push({
          id, userId: AUDIT_ACTOR_ID, model: 'beneficiary', modelId: beneficiaryId,
          name, fileName, filePath: `seed/beneficiary/${beneficiaryId}/${fileName}`,
          fileSize, fileMime: 'application/pdf', categoryCt, scanStatus: 'CLEAN', officeId,
          createdAt, updatedAt: 10,
        });
        pushAudit('dms', id, { name, fileName, categoryCt, fileSize, scanStatus: 'CLEAN' }, AUDIT_ACTOR_ID, createdAt);
      }

      // One per-beneficiary alert.
      if (i <= 8) {
        const id = subId('seed-balert-');
        const title = faker.helpers.arrayElement(ALERT_TITLES);
        const content = faker.lorem.sentence();
        const priority = faker.number.int({ min: 1, max: 3 });
        const createdAt = faker.date.recent({ days: 60, refDate: now });
        alertRows.push({
          id, userId: AUDIT_ACTOR_ID, title, content, priority, type: 1,
          entityModel: 'beneficiary', entityId: beneficiaryId, sent: false, createdAt,
        });
        pushAudit('alert', id, { title, content, priority, entityModel: 'beneficiary', entityId: beneficiaryId }, AUDIT_ACTOR_ID, createdAt);
      }
    }

    // One form assignment (only when a form definition exists).
    if (formDef && i <= 8) {
      const id = subId('seed-bfa-');
      const dueAt = faker.date.soon({ days: 30, refDate: now });
      const assignedAt = faker.date.recent({ days: 45, refDate: now });
      assignmentRows.push({
        id, beneficiaryId, formDefinitionId: formDef.id, assignedBy: AUDIT_ACTOR_ID,
        status: 'pending', dueAt, assignedAt,
      });
      pushAudit('beneficiary_form_assignment', id, { formDefinitionId: formDef.id, status: 'pending', dueAt }, AUDIT_ACTOR_ID, assignedAt);
    }
  }

  if (docRows.length) await prisma.dms.createMany({ data: docRows });
  if (alertRows.length) await prisma.alert.createMany({ data: alertRows });
  if (assignmentRows.length) await prisma.beneficiary_form_assignment.createMany({ data: assignmentRows });

  // Finally, the audit trail (created entries) for every row above.
  await prisma.entity_audit_log.createMany({ data: auditRows });

  // Monitoring/observability example rows so the /admin/logs tabs (System /
  // Application / Audit) aren't empty in dev. Uses the same resolved actor.
  await seedMonitoringLogs(prisma, now, AUDIT_ACTOR_ID);

  console.log('  ✓ Seeded 100 portal beneficiaries — student01–student100@example.com / password: "sample"');
  console.log(`  ✓ Seeded ${noteRows.length} notes, ${docRows.length} documents, ${alertRows.length} alerts, ${assignmentRows.length} form assignments`);
  console.log(`  ✓ Seeded ${auditRows.length} entity_audit_log "created" entries for the History timeline`);
}

// ── /admin/logs example data ────────────────────────────────────────────────
// Seeds the three observability tables backing the System / Application / Audit
// tabs of /admin/logs so they show example rows in dev. Idempotent via stable
// id prefixes (seed-syslog- / seed-applog- / seed-auditlog-). All rows attribute
// to the resolved seed actor; audit_access_log.adminUserId is required so the
// whole function no-ops when no user exists (e.g. `--beneficiary-only`).
async function seedMonitoringLogs(
  prisma: PrismaClient,
  now: Date,
  actorId: string | null,
) {
  if (!actorId) {
    console.log('  ⚠ skip monitoring logs (no actor)');
    return;
  }

  // Deterministic faker stream so re-runs produce identical example data.
  faker.seed(20260616);

  const N = 24; // ≥20 rows per source.

  // Reusable id pools. `pickUser` always resolves to a valid user id (FK-safe).
  const users = await prisma.user.findMany({ select: { id: true }, take: 40 });
  const userIds = users.map((u) => u.id);
  if (userIds.length === 0) {
    console.log('  ⚠ skip monitoring logs (no users)');
    return;
  }
  const pickUser = () => userIds[faker.number.int({ min: 0, max: userIds.length - 1 })] ?? actorId;
  const libs = await prisma.library.findMany({ select: { id: true }, take: 40 });
  const libIds = libs.map((l) => l.id);
  const bens = await prisma.beneficiary.findMany({ select: { id: true }, take: 40 });
  const benIds = bens.map((b) => b.id);

  // createdAt spread over the last 14 days, deterministic from `now`.
  const spread = () =>
    new Date(now.getTime() - faker.number.int({ min: 0, max: 14 * 24 }) * 3600 * 1000);
  const pick = <T>(arr: readonly T[]): T => arr[faker.number.int({ min: 0, max: arr.length - 1 })]!;

  // ── Idempotent cleanup (children before parents) ──────────────────────────
  await prisma.comms_log.deleteMany({ where: { id: { startsWith: 'seed-commslog-' } } });
  await prisma.address_book.deleteMany({ where: { id: { startsWith: 'seed-contact-' } } });
  await prisma.retention_audit_log.deleteMany({ where: { id: { startsWith: 'seed-retlog-' } } });
  await prisma.retention_policy.deleteMany({ where: { id: { startsWith: 'seed-retpol-' } } });
  await prisma.session.deleteMany({ where: { id: { startsWith: 'seed-sess-' } } });
  await prisma.system_log.deleteMany({ where: { id: { startsWith: 'seed-syslog-' } } });
  await prisma.unified_application_log.deleteMany({ where: { id: { startsWith: 'seed-applog-' } } });
  await prisma.audit_access_log.deleteMany({ where: { id: { startsWith: 'seed-auditlog-' } } });
  await prisma.user_login_log.deleteMany({ where: { id: { startsWith: 'seed-authlog-' } } });
  await prisma.entity_audit_log.deleteMany({ where: { id: { startsWith: 'seed-entlog-' } } });
  await prisma.dms_log.deleteMany({ where: { id: { startsWith: 'seed-dmslog-' } } });
  await prisma.library_log.deleteMany({ where: { id: { startsWith: 'seed-liblog-' } } });
  await prisma.ai_prompt_log.deleteMany({ where: { id: { startsWith: 'seed-ailog-' } } });
  await prisma.anonymizer_log.deleteMany({ where: { id: { startsWith: 'seed-anonlog-' } } });

  // 1. system_log ─────────────────────────────────────────────────────────────
  const methods = ['GET', 'POST', 'PUT', 'DELETE'] as const;
  const statuses = [200, 201, 204, 400, 401, 403, 404, 500] as const;
  const sysRows: Prisma.system_logCreateManyInput[] = Array.from({ length: N }, (_, i) => {
    const statusCode = pick(statuses);
    return {
      id: `seed-syslog-${i}`,
      method: pick(methods),
      endpoint: `/api/${faker.helpers.slugify(faker.system.directoryPath().replace(/^\//, '')) || faker.word.noun()}`,
      statusCode,
      responseTime: faker.number.int({ min: 5, max: 900 }),
      userId: pickUser(),
      ipAddress: faker.internet.ipv4(),
      actionType: 'API_REQUEST',
      errorMessage: statusCode >= 500 ? faker.lorem.sentence() : null,
      createdAt: spread(),
    };
  });
  await prisma.system_log.createMany({ data: sysRows });

  // 2. unified_application_log ──────────────────────────────────────────────────
  const appLevels = ['info', 'warn', 'error', 'debug'] as const;
  const appModules = ['auth', 'sync', 'export', 'ai', 'worker', 'import', 'portal'] as const;
  const appRows: Prisma.unified_application_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
    id: `seed-applog-${i}`,
    level: pick(appLevels),
    module: pick(appModules),
    actionType: `${faker.hacker.verb()}.${faker.hacker.noun()}`,
    metadata: {
      durationMs: faker.number.int({ min: 1, max: 9000 }),
      attempt: faker.number.int({ min: 1, max: 5 }),
      ref: faker.string.alphanumeric(8),
    } as InputJsonValue,
    userId: pickUser(),
    ipAddress: faker.internet.ipv4(),
    createdAt: spread(),
  }));
  await prisma.unified_application_log.createMany({ data: appRows });

  // 3. audit_access_log ─────────────────────────────────────────────────────────
  const auditTypes = ['beneficiary.search', 'export.run', 'report.view', 'audit.access'] as const;
  const auditRows: Prisma.audit_access_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
    id: `seed-auditlog-${i}`,
    adminUserId: pickUser(),
    logType: pick(auditTypes),
    searchCriteria: {
      query: faker.word.words({ count: { min: 1, max: 3 } }),
      status: faker.helpers.arrayElement(['active', 'inactive', 'all']),
    } as InputJsonValue,
    resultCount: faker.number.int({ min: 0, max: 200 }),
    ipAddress: faker.internet.ipv4(),
    createdAt: spread(),
  }));
  await prisma.audit_access_log.createMany({ data: auditRows });

  // 4. user_login_log (auth tab) ────────────────────────────────────────────────
  const authTypes = ['password', 'passkey', 'recovery'] as const;
  const authActions = ['LOGIN', 'LOGOUT'] as const;
  const authRows: Prisma.user_login_logCreateManyInput[] = Array.from({ length: N }, (_, i) => {
    const status = faker.helpers.arrayElement(['ACTIVE', 'ENDED'] as const);
    return {
      id: `seed-authlog-${i}`,
      userId: pickUser()!,
      ip: faker.internet.ipv4(),
      hostInfo: faker.internet.domainName(),
      authType: pick(authTypes),
      platform: `${faker.helpers.arrayElement(['Windows', 'macOS', 'Linux', 'iOS', 'Android'])} / ${faker.helpers.arrayElement(['Chrome', 'Firefox', 'Safari', 'Edge'])}`,
      location: `${faker.location.city()}, ${faker.location.country()}`,
      status,
      actionType: pick(authActions),
      sessionEnd: status === 'ENDED' ? faker.date.recent({ days: 14, refDate: now }) : null,
      createdAt: spread(),
    };
  });
  await prisma.user_login_log.createMany({ data: authRows });

  // 5. entity_audit_log (entity tab) ────────────────────────────────────────────
  const entModels = ['beneficiary', 'address_book', 'dms', 'alert', 'user'] as const;
  const entOps = ['create', 'update', 'delete'] as const;
  const entRows: Prisma.entity_audit_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
    id: `seed-entlog-${i}`,
    model: pick(entModels),
    entityId: faker.string.uuid(),
    operation: pick(entOps),
    userId: pickUser(),
    diffJson: {
      data: { name: faker.person.fullName(), status: faker.helpers.arrayElement(['active', 'inactive']) },
      before: { status: faker.helpers.arrayElement(['active', 'inactive', 'pending']) },
    } as InputJsonValue,
    createdAt: spread(),
  }));
  await prisma.entity_audit_log.createMany({ data: entRows });

  // 6. session (sessions tab) ───────────────────────────────────────────────────
  const sessRows: Prisma.sessionCreateManyInput[] = Array.from({ length: N }, (_, i) => {
    // A few PORTAL sessions when beneficiaries exist; the rest are STAFF.
    const usePortal = benIds.length > 0 && i % 5 === 0;
    return {
      id: `seed-sess-${i}`,
      familyId: `seed-sess-fam-${i}`,
      userId: usePortal ? null : pickUser(),
      beneficiaryId: usePortal ? pick(benIds) : null,
      kind: usePortal ? ('PORTAL' as const) : ('STAFF' as const),
      userAgent: faker.internet.userAgent(),
      ipHash: faker.string.alphanumeric(64),
      createdAt: spread(),
      lastSeenAt: faker.date.recent({ days: 2, refDate: now }),
      expiresAt: new Date(now.getTime() + 30 * 24 * 3600 * 1000),
      revokedAt: null,
      revokedReason: null,
    };
  });
  await prisma.session.createMany({ data: sessRows });

  // 7. dms_log ──────────────────────────────────────────────────────────────────
  const dmsActions = ['VIEW', 'DOWNLOAD', 'UPLOAD', 'DELETE', 'PREVIEW'] as const;
  const dmsModels = ['beneficiary', 'address_book'] as const;
  const dmsRows: Prisma.dms_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
    id: `seed-dmslog-${i}`,
    userId: pickUser()!,
    ipAddress: faker.internet.ipv4(),
    documentId: faker.string.uuid(),
    actionType: pick(dmsActions),
    model: pick(dmsModels),
    modelId: faker.string.uuid(),
    fileName: faker.system.fileName(),
    success: faker.datatype.boolean(0.85),
    createdAt: spread(),
  }));
  await prisma.dms_log.createMany({ data: dmsRows });

  // 8. library_log (requires a real library FK) ─────────────────────────────────
  let libLogCount = 0;
  if (libIds.length === 0) {
    console.warn('  ⚠ skip library logs (no libraries to reference)');
  } else {
    const libActions = ['VIEW', 'DOWNLOAD', 'SEARCH'] as const;
    const libRows: Prisma.library_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
      id: `seed-liblog-${i}`,
      libraryId: pick(libIds),
      userId: pickUser(),
      ipAddress: faker.internet.ipv4(),
      actionType: pick(libActions),
      metadata: { query: faker.word.words(2), results: faker.number.int({ min: 0, max: 50 }) } as InputJsonValue,
      createdAt: spread(),
    }));
    await prisma.library_log.createMany({ data: libRows });
    libLogCount = libRows.length;
  }

  // 9. comms_log (create address_book contacts first) ───────────────────────────
  const CONTACTS = 10;
  const contactRows: Prisma.address_bookCreateManyInput[] = Array.from({ length: CONTACTS }, (_, i) => ({
    id: `seed-contact-${i}`,
    firstName: faker.person.firstName(),
    lastName: faker.person.lastName(),
    email: faker.internet.email(),
    createdBy: actorId,
    status: true,
    emails: [] as InputJsonValue,
    phones: [] as InputJsonValue,
    tags: [] as InputJsonValue,
    updatedAt: 0,
  }));
  await prisma.address_book.createMany({ data: contactRows });
  const contactIds = contactRows.map((c) => c.id!);

  const commsActions = ['email', 'sms', 'call', 'whatsapp'] as const;
  const commsDir = ['in', 'out'] as const;
  const commsRows: Prisma.comms_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
    id: `seed-commslog-${i}`,
    contactId: pick(contactIds),
    userId: pickUser()!,
    actionType: pick(commsActions),
    direction: pick(commsDir),
    subject: faker.lorem.sentence({ min: 3, max: 6 }),
    body: faker.lorem.paragraph(),
    createdAt: spread(),
  }));
  await prisma.comms_log.createMany({ data: commsRows });

  // 10. ai_prompt_log (ai-usage tab) ────────────────────────────────────────────
  const aiFeatures = ['assistant', 'styling', 'summary', 'extract'] as const;
  const aiSurfaces = ['web', 'mcp-runtime', 'portal'] as const;
  const aiModels = ['claude-opus-4-8', 'claude-haiku-4-5'] as const;
  const aiStatuses = ['ok', 'error', 'timeout'] as const;
  const aiRows: Prisma.ai_prompt_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
    id: `seed-ailog-${i}`,
    userId: pickUser(),
    officeId: null,
    feature: pick(aiFeatures),
    surface: pick(aiSurfaces),
    model: pick(aiModels),
    inputTokens: faker.number.int({ min: 50, max: 8000 }),
    outputTokens: faker.number.int({ min: 20, max: 4000 }),
    durationMs: faker.number.int({ min: 100, max: 8000 }),
    status: pick(aiStatuses),
    createdAt: spread(),
  }));
  await prisma.ai_prompt_log.createMany({ data: aiRows });

  // 11. anonymizer_log ──────────────────────────────────────────────────────────
  const anonEntities = ['beneficiary', 'address_book'] as const;
  const anonStatuses = ['PENDING', 'DONE', 'FAILED'] as const;
  const anonFields = ['name', 'email', 'phone', 'address', 'dob'] as const;
  const anonRows: Prisma.anonymizer_logCreateManyInput[] = Array.from({ length: N }, (_, i) => {
    const status = pick(anonStatuses);
    return {
      id: `seed-anonlog-${i}`,
      entityType: pick(anonEntities),
      entityId: faker.string.uuid(),
      requestedBy: pickUser()!,
      fieldsRedacted: faker.helpers.arrayElements(anonFields, { min: 1, max: anonFields.length }),
      status,
      error: status === 'FAILED' ? faker.lorem.sentence() : null,
      jobId: faker.string.uuid(),
      createdAt: spread(),
      completedAt: status === 'DONE' ? faker.date.recent({ days: 7, refDate: now }) : null,
    };
  });
  await prisma.anonymizer_log.createMany({ data: anonRows });

  // 12. retention_audit_log (create retention_policy first) ─────────────────────
  const retModels = ['beneficiary', 'dms', 'audit_access_log', 'system_log'] as const;
  const policyRows: Prisma.retention_policyCreateManyInput[] = Array.from({ length: 4 }, (_, i) => ({
    id: `seed-retpol-${i}`,
    model: retModels[i]!,
    label: `${faker.commerce.productAdjective()} retention`,
    days: faker.number.int({ min: 30, max: 3650 }),
    action: 'delete',
    enabled: true,
    createdBy: actorId,
    updatedAt: 0,
  }));
  await prisma.retention_policy.createMany({ data: policyRows });
  const policyIds = policyRows.map((p) => p.id!);

  const retRows: Prisma.retention_audit_logCreateManyInput[] = Array.from({ length: N }, (_, i) => ({
    id: `seed-retlog-${i}`,
    policyId: pick(policyIds),
    deletedCount: faker.number.int({ min: 0, max: 500 }),
    thresholdAt: faker.date.past({ years: 1, refDate: now }),
    ranAt: spread(),
  }));
  await prisma.retention_audit_log.createMany({ data: retRows });

  console.log('  ✓ Seeded /admin/logs example rows:');
  console.log(`      system_log:              ${sysRows.length}`);
  console.log(`      unified_application_log: ${appRows.length}`);
  console.log(`      audit_access_log:        ${auditRows.length}`);
  console.log(`      user_login_log:          ${authRows.length}`);
  console.log(`      entity_audit_log:        ${entRows.length}`);
  console.log(`      session:                 ${sessRows.length}`);
  console.log(`      dms_log:                 ${dmsRows.length}`);
  console.log(`      library_log:             ${libLogCount}`);
  console.log(`      comms_log:               ${commsRows.length} (+${contactRows.length} contacts)`);
  console.log(`      ai_prompt_log:           ${aiRows.length}`);
  console.log(`      anonymizer_log:          ${anonRows.length}`);
  console.log(`      retention_audit_log:     ${retRows.length} (+${policyRows.length} policies)`);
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
  // Catalog-aligned CITY codes (so the form dropdown + table labels resolve).
  const cities = beneCatalogCodes('CITY');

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
        // Redesign: a deterministic handful of tags for the list Tags column.
        tags: i % 3 === 0 ? ['priority', 'mentorship'] : i % 3 === 1 ? ['scholarship'] : [],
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
  // Address book entries — 50 rich contacts with all possible fields
  const now = new Date();
  const past = (d: number) => new Date(now.getTime() - d * 86_400_000);
  const future = (d: number) => new Date(now.getTime() + d * 86_400_000);

  const contacts: Array<{
    firstName: string; lastName: string; email: string;
    emails: string[]; phone: string; phones: string[];
    organization: string; jobCt: string; contactTypeCt: string;
    tags: string[]; followUpAt: Date | null; lastContactedAt: Date | null;
    notes: string | null; address: string | null; status: boolean;
    consentGiven: boolean; consentDate: Date | null; languagePref: string | null;
    aiScore: number; accessibilityNotes: string | null;
  }> = [
    { firstName: 'Ana',        lastName: 'García',      email: 'ana.garcia@techcorp.es',        emails: ['ana.garcia@techcorp.es', 'ana.g@gmail.com'],           phone: '+34 91 123 4567', phones: ['+34 91 123 4567', '+34 600 111 222'], organization: 'TechCorp Solutions',    jobCt: 'CTO',                   contactTypeCt: 'partner',  tags: ['VIP', 'cliente', 'tech'],              followUpAt: past(5),     lastContactedAt: past(12),  notes: 'Clave para la alianza tecnológica. Prefiere reuniones por la mañana.', address: 'Calle Gran Vía 28, Madrid 28013', status: true,  consentGiven: true,  consentDate: past(180), languagePref: 'es', aiScore: 94, accessibilityNotes: null },
    { firstName: 'Carlos',     lastName: 'Mendoza',     email: 'carlos@startupxyz.io',           emails: ['carlos@startupxyz.io'],                                phone: '+34 93 234 5678', phones: ['+34 93 234 5678'],                   organization: 'Startup XYZ',          jobCt: 'CEO & Founder',         contactTypeCt: 'partner',  tags: ['proveedor', 'nuevo'],                  followUpAt: future(7),   lastContactedAt: past(3),   notes: 'Startupero con mucho potencial. Busca inversión serie A.',            address: 'Av. Diagonal 100, Barcelona 08018', status: true,  consentGiven: true,  consentDate: past(90),  languagePref: 'es', aiScore: 78, accessibilityNotes: null },
    { firstName: 'James',      lastName: 'Wilson',      email: 'james.wilson@globaltrade.com',   emails: ['james.wilson@globaltrade.com', 'jwilson@personal.uk'],  phone: '+44 20 7946 0958', phones: ['+44 20 7946 0958', '+44 7911 123456'], organization: 'Global Trade Ltd',    jobCt: 'Director of Operations', contactTypeCt: 'vendor',   tags: ['internacional', 'cliente', 'empresa'],  followUpAt: past(2),     lastContactedAt: past(8),   notes: 'Contacto principal en UK. Reunión pendiente para Q4.',               address: '10 Downing St, London SW1A 2AA', status: true, consentGiven: true, consentDate: past(200), languagePref: 'en', aiScore: 88, accessibilityNotes: null },
    { firstName: 'Liu',        lastName: 'Wei',         email: 'liu.wei@dragoncapital.hk',      emails: ['liu.wei@dragoncapital.hk'],                            phone: '+852 2234 5678', phones: ['+852 2234 5678', '+86 139 0010 0001'], organization: 'Dragon Capital',       jobCt: 'Managing Director',     contactTypeCt: 'investor', tags: ['inversor', 'internacional', 'VIP'],    followUpAt: future(14),  lastContactedAt: past(20),  notes: 'Interesado en proyecto Gamma. Enviar pitch deck antes del 15.',      address: 'One IFC, 1 Harbour View St, HK', status: true, consentGiven: true, consentDate: past(60), languagePref: 'en', aiScore: 91, accessibilityNotes: null },
    { firstName: 'María',      lastName: 'López',       email: 'maria.lopez@consultoria.es',    emails: ['maria.lopez@consultoria.es', 'm.lopez@icloud.com'],    phone: '+34 95 345 6789', phones: ['+34 95 345 6789'],                   organization: 'Consultoría MNO',      jobCt: 'Senior Consultant',     contactTypeCt: 'partner',  tags: ['consultor', 'aliado'],                 followUpAt: future(21),  lastContactedAt: past(5),   notes: 'Especialista en transformación digital. Muy buena recomendadora.',   address: 'Calle Larios 5, Málaga 29005', status: true, consentGiven: true, consentDate: past(150), languagePref: 'es', aiScore: 82, accessibilityNotes: null },
    { firstName: 'Priya',      lastName: 'Patel',       email: 'priya.patel@dataflow.io',       emails: ['priya.patel@dataflow.io', 'priya@gmail.com'],          phone: '+1 415 555 0101', phones: ['+1 415 555 0101', '+1 650 555 0202'], organization: 'DataFlow Analytics',   jobCt: 'Head of Data Science',  contactTypeCt: 'vendor',   tags: ['tech', 'nuevo', 'analytics'],          followUpAt: future(3),   lastContactedAt: past(1),   notes: 'PhD en ML. Propuesta de integración de IA para el Q1.',             address: '500 Pine St, San Francisco CA 94108', status: true, consentGiven: true, consentDate: past(45), languagePref: 'en', aiScore: 85, accessibilityNotes: null },
    { firstName: 'Roberto',    lastName: 'Fernández',   email: 'r.fernandez@inmobiliariarf.es', emails: ['r.fernandez@inmobiliariarf.es'],                        phone: '+34 91 456 7890', phones: ['+34 91 456 7890', '+34 654 321 987'], organization: 'Inmobiliaria RF',      jobCt: 'Partner',               contactTypeCt: 'investor', tags: ['inversor', 'VIP'],                     followUpAt: past(10),    lastContactedAt: past(30),  notes: 'Inversor inmobiliario. Zona norte de Madrid preferentemente.',        address: 'Paseo de la Castellana 95, Madrid 28046', status: true, consentGiven: true, consentDate: past(300), languagePref: 'es', aiScore: 76, accessibilityNotes: null },
    { firstName: 'Sophie',     lastName: 'Martin',      email: 'sophie.martin@francepartner.fr', emails: ['sophie.martin@francepartner.fr', 'sophiemartin@me.com'], phone: '+33 1 42 00 00 00', phones: ['+33 1 42 00 00 00'],             organization: 'France Partner',       jobCt: 'Director Général',      contactTypeCt: 'partner',  tags: ['internacional', 'proveedor'],          followUpAt: future(30),  lastContactedAt: past(45),  notes: 'Contacto en París para la expansión europea.',                       address: '8 Rue de Rivoli, Paris 75004', status: true, consentGiven: true, consentDate: past(120), languagePref: 'fr', aiScore: 71, accessibilityNotes: null },
    { firstName: 'Ahmed',      lastName: 'Hassan',      email: 'ahmed.hassan@metrade.ae',       emails: ['ahmed.hassan@metrade.ae', 'ahmed_h@hotmail.com'],      phone: '+971 4 555 0000', phones: ['+971 4 555 0000', '+971 50 100 2000'], organization: 'Middle East Trade',  jobCt: 'CEO',                   contactTypeCt: 'partner',  tags: ['VIP', 'internacional'],               followUpAt: future(10),  lastContactedAt: past(7),   notes: 'Apertura de mercado Oriente Medio. Reunión en Dubai prevista.',      address: 'Dubai International Financial Centre', status: true, consentGiven: true, consentDate: past(80), languagePref: 'ar', aiScore: 89, accessibilityNotes: null },
    { firstName: 'Yuki',       lastName: 'Tanaka',      email: 'yuki.tanaka@jptech.co.jp',      emails: ['yuki.tanaka@jptech.co.jp'],                            phone: '+81 3 3456 7890', phones: ['+81 3 3456 7890'],                   organization: 'Japan Tech KK',        jobCt: 'Software Engineer',     contactTypeCt: 'vendor',   tags: ['tech', 'nuevo'],                       followUpAt: null,        lastContactedAt: past(60),  notes: null,                                                                 address: '1-1 Marunouchi, Chiyoda-ku, Tokyo', status: false, consentGiven: false, consentDate: null, languagePref: 'en', aiScore: 55, accessibilityNotes: null },
    { firstName: 'Isabella',   lastName: 'Rossi',       email: 'isabella.rossi@modaitalia.it',  emails: ['isabella.rossi@modaitalia.it', 'isabella@gmail.com'],  phone: '+39 02 1234 5678', phones: ['+39 02 1234 5678', '+39 338 987 6543'], organization: 'Moda Italia SpA',  jobCt: 'Creative Director',     contactTypeCt: 'vendor',   tags: ['cliente', 'proveedor'],               followUpAt: future(15),  lastContactedAt: past(14),  notes: 'Colaboración en línea de producto premium.',                         address: 'Via Montenapoleone 10, Milano 20121', status: true, consentGiven: true, consentDate: past(220), languagePref: 'it', aiScore: 73, accessibilityNotes: null },
    { firstName: 'Michael',    lastName: 'Brown',       email: 'michael.brown@techventures.us', emails: ['michael.brown@techventures.us', 'mike.b@outlook.com'],  phone: '+1 212 555 0100', phones: ['+1 212 555 0100', '+1 917 555 0200'], organization: 'Tech Ventures NYC',  jobCt: 'Venture Partner',       contactTypeCt: 'investor', tags: ['inversor', 'VIP', 'internacional'],    followUpAt: past(1),     lastContactedAt: past(2),   notes: 'Interesado en ronda B. Networking en NY la próxima semana.',         address: '350 Fifth Ave, New York NY 10118', status: true, consentGiven: true, consentDate: past(110), languagePref: 'en', aiScore: 93, accessibilityNotes: null },
    { firstName: 'Fatima',     lastName: 'Al-Rashidi',  email: 'fatima.alrashidi@kw.gov',       emails: ['fatima.alrashidi@kw.gov'],                             phone: '+965 2234 5678', phones: ['+965 2234 5678'],                    organization: 'Kuwait Ministry',      jobCt: 'Director of Programs',  contactTypeCt: 'client',   tags: ['internacional', 'cliente'],           followUpAt: future(20),  lastContactedAt: past(30),  notes: 'Proyecto de digitalización gubernamental. Requiere NDA firmado.',    address: 'Arabian Gulf Street, Kuwait City', status: true, consentGiven: true, consentDate: past(50), languagePref: 'ar', aiScore: 80, accessibilityNotes: 'Documentos en árabe cuando sea posible' },
    { firstName: 'Pedro',      lastName: 'Alves',       email: 'pedro.alves@brasilinv.com.br',  emails: ['pedro.alves@brasilinv.com.br', 'pedroalves@gmail.com'], phone: '+55 11 3456 7890', phones: ['+55 11 3456 7890', '+55 21 9876 5432'], organization: 'Brasil Investimentos', jobCt: 'Director',            contactTypeCt: 'investor', tags: ['inversor', 'internacional', 'aliado'], followUpAt: future(45),  lastContactedAt: past(20),  notes: 'Expansión LATAM. Maneja fondo de €50M.',                             address: 'Av. Paulista 1000, São Paulo SP 01310-100', status: true, consentGiven: true, consentDate: past(70), languagePref: 'pt', aiScore: 84, accessibilityNotes: null },
    { firstName: 'Laura',      lastName: 'Müller',      email: 'laura.muller@berlintec.de',     emails: ['laura.muller@berlintec.de', 'lauram@protonmail.com'],  phone: '+49 30 1234 5678', phones: ['+49 30 1234 5678', '+49 171 234 5678'], organization: 'Berlin Tech GmbH',  jobCt: 'Product Manager',       contactTypeCt: 'partner',  tags: ['tech', 'aliado'],                      followUpAt: future(7),   lastContactedAt: past(4),   notes: 'Colaboración en roadmap de producto. Reunión Zoom jueves.',          address: 'Alexanderplatz 1, Berlin 10178', status: true, consentGiven: true, consentDate: past(95), languagePref: 'de', aiScore: 79, accessibilityNotes: null },
    { firstName: 'Diego',      lastName: 'Ramírez',     email: 'diego.ramirez@mxconsult.mx',    emails: ['diego.ramirez@mxconsult.mx'],                          phone: '+52 55 5678 9012', phones: ['+52 55 5678 9012'],                organization: 'MX Consulting',        jobCt: 'Managing Partner',      contactTypeCt: 'partner',  tags: ['consultor', 'aliado', 'nuevo'],        followUpAt: past(3),     lastContactedAt: past(9),   notes: 'Especialista en operaciones México-España.',                         address: 'Paseo de la Reforma 250, CDMX 06600', status: true, consentGiven: true, consentDate: past(30), languagePref: 'es', aiScore: 77, accessibilityNotes: null },
    { firstName: 'Emma',       lastName: 'Johansson',   email: 'emma.johansson@nordictec.se',   emails: ['emma.johansson@nordictec.se', 'emma.j@icloud.com'],    phone: '+46 8 1234 5678', phones: ['+46 8 1234 5678'],                   organization: 'Nordic TEC AB',        jobCt: 'UX Lead',               contactTypeCt: 'vendor',   tags: ['tech', 'nuevo'],                       followUpAt: future(12),  lastContactedAt: past(6),   notes: 'Referente en diseño de sistemas escandinavos.',                      address: 'Drottninggatan 50, Stockholm 111 21', status: true, consentGiven: true, consentDate: past(40), languagePref: 'en', aiScore: 68, accessibilityNotes: null },
    { firstName: 'Hiroshi',    lastName: 'Yamamoto',    email: 'hiroshi.yamamoto@nipponb.jp',   emails: ['hiroshi.yamamoto@nipponb.jp'],                         phone: '+81 6 6789 0123', phones: ['+81 6 6789 0123', '+81 90 1234 5678'], organization: 'Nippon Business',    jobCt: 'General Manager',       contactTypeCt: 'client',   tags: ['cliente', 'internacional'],           followUpAt: past(8),     lastContactedAt: past(25),  notes: 'Cliente desde 2022. Contrato de mantenimiento anual por renovar.',   address: '2-3-3 Marunouchi, Osaka', status: true, consentGiven: true, consentDate: past(400), languagePref: 'en', aiScore: 86, accessibilityNotes: null },
    { firstName: 'Valentina',  lastName: 'Moreno',      email: 'valentina.moreno@bog.co',       emails: ['valentina.moreno@bog.co', 'vmoreno@hotmail.com'],      phone: '+57 1 234 5678', phones: ['+57 1 234 5678', '+57 310 987 6543'],  organization: 'Bogotá Org',          jobCt: 'Program Director',      contactTypeCt: 'client',   tags: ['cliente', 'nuevo', 'aliado'],         followUpAt: future(25),  lastContactedAt: past(11),  notes: 'Proyecto de inclusión digital en Latinoamérica.',                    address: 'Carrera 7 # 32-25, Bogotá 110311', status: true, consentGiven: true, consentDate: past(55), languagePref: 'es', aiScore: 72, accessibilityNotes: null },
    { firstName: 'Oliver',     lastName: 'Dubois',      email: 'oliver.dubois@parisvc.fr',      emails: ['oliver.dubois@parisvc.fr', 'oliver.d@gmail.com'],      phone: '+33 6 12 34 56 78', phones: ['+33 6 12 34 56 78'],             organization: 'Paris VC',             jobCt: 'Investment Analyst',    contactTypeCt: 'investor', tags: ['inversor', 'internacional'],          followUpAt: past(15),    lastContactedAt: past(15),  notes: 'Fondo francés de €200M. Interés en edtech.',                         address: '55 Rue du Faubourg Saint-Honoré, Paris', status: true, consentGiven: true, consentDate: past(130), languagePref: 'fr', aiScore: 83, accessibilityNotes: null },
    { firstName: 'Nadia',      lastName: 'Kovać',       email: 'nadia.kovac@zagreb.hr',         emails: ['nadia.kovac@zagreb.hr'],                               phone: '+385 1 234 5678', phones: ['+385 1 234 5678'],                   organization: 'Zagreb Digital',       jobCt: 'CEO',                   contactTypeCt: 'partner',  tags: ['aliado', 'nuevo'],                     followUpAt: future(18),  lastContactedAt: past(22),  notes: 'Socio emergente en Europa del Este.',                                address: 'Trg Bana Jelačića 1, Zagreb 10000', status: true, consentGiven: false, consentDate: null, languagePref: 'en', aiScore: 61, accessibilityNotes: null },
    { firstName: 'Samuel',     lastName: 'Okonkwo',     email: 'samuel.okonkwo@lagosbiz.ng',    emails: ['samuel.okonkwo@lagosbiz.ng', 'samuel_o@yahoo.com'],    phone: '+234 1 234 5678', phones: ['+234 1 234 5678', '+234 802 345 6789'], organization: 'Lagos Business Hub', jobCt: 'Co-Founder',            contactTypeCt: 'partner',  tags: ['aliado', 'nuevo', 'internacional'],    followUpAt: future(40),  lastContactedAt: past(35),  notes: 'Hub de emprendimiento en Nigeria. Posible distribución África.',      address: 'Victoria Island, Lagos', status: true, consentGiven: true, consentDate: past(25), languagePref: 'en', aiScore: 65, accessibilityNotes: null },
    { firstName: 'Carla',      lastName: 'Bianchi',     email: 'carla.bianchi@romalaw.it',      emails: ['carla.bianchi@romalaw.it'],                            phone: '+39 06 2345 6789', phones: ['+39 06 2345 6789'],                organization: 'Roma Law & Associates', jobCt: 'Senior Attorney',      contactTypeCt: 'vendor',   tags: ['consultor', 'empresa'],               followUpAt: past(20),    lastContactedAt: past(40),  notes: 'Asesoría legal para contratos internacionales.',                     address: 'Piazza Navona 10, Roma 00186', status: false, consentGiven: true, consentDate: past(500), languagePref: 'it', aiScore: 58, accessibilityNotes: null },
    { firstName: 'Ravi',       lastName: 'Krishnamurthy', email: 'ravi.k@bangaloreit.in',     emails: ['ravi.k@bangaloreit.in', 'ravi.k@gmail.com'],            phone: '+91 80 4567 8901', phones: ['+91 80 4567 8901', '+91 98765 43210'], organization: 'Bangalore IT',       jobCt: 'Engineering Manager',   contactTypeCt: 'vendor',   tags: ['tech', 'proveedor'],                   followUpAt: future(5),   lastContactedAt: past(3),   notes: 'Equipo de desarrollo offshore. SLA de 24h.',                         address: 'MG Road, Bengaluru 560001', status: true, consentGiven: true, consentDate: past(100), languagePref: 'en', aiScore: 80, accessibilityNotes: null },
    { firstName: 'Anna',       lastName: 'Kowalski',     email: 'anna.kowalski@warsawtech.pl',  emails: ['anna.kowalski@warsawtech.pl'],                         phone: '+48 22 345 6789', phones: ['+48 22 345 6789', '+48 501 234 567'],  organization: 'Warsaw Tech',         jobCt: 'Head of Marketing',     contactTypeCt: 'client',   tags: ['cliente', 'nuevo'],                    followUpAt: future(9),   lastContactedAt: past(7),   notes: 'Cliente potencial para plan enterprise.',                            address: 'ul. Nowy Świat 50, Warszawa 00-363', status: true, consentGiven: true, consentDate: past(15), languagePref: 'en', aiScore: 70, accessibilityNotes: null },
    { firstName: 'Fernando',   lastName: 'Silva',        email: 'fernando.silva@lisbon.pt',     emails: ['fernando.silva@lisbon.pt', 'f.silva@sapo.pt'],          phone: '+351 21 345 6789', phones: ['+351 21 345 6789'],                organization: 'Lisbon Partners',      jobCt: 'Business Developer',    contactTypeCt: 'partner',  tags: ['aliado', 'proveedor'],                 followUpAt: null,        lastContactedAt: past(50),  notes: null,                                                                 address: 'Praça do Comércio, Lisboa 1100-148', status: true, consentGiven: false, consentDate: null, languagePref: 'pt', aiScore: 63, accessibilityNotes: null },
    { firstName: 'Amina',      lastName: 'Diallo',       email: 'amina.diallo@dakar.sn',        emails: ['amina.diallo@dakar.sn'],                               phone: '+221 33 456 7890', phones: ['+221 33 456 7890'],                organization: 'Dakar NGO Alliance',   jobCt: 'Executive Director',    contactTypeCt: 'client',   tags: ['cliente', 'internacional'],           followUpAt: future(60),  lastContactedAt: past(90),  notes: 'ONG activa en educación en África Occidental.',                      address: 'Avenue Cheikh Anta Diop, Dakar', status: false, consentGiven: true, consentDate: past(365), languagePref: 'fr', aiScore: 52, accessibilityNotes: null },
    { firstName: 'Juan Carlos', lastName: 'Vega',        email: 'jc.vega@bogotacorp.co',        emails: ['jc.vega@bogotacorp.co', 'jcvega@gmail.com'],           phone: '+57 4 567 8901', phones: ['+57 4 567 8901', '+57 316 234 5678'],  organization: 'Bogotá Corp',         jobCt: 'VP of Sales',           contactTypeCt: 'client',   tags: ['cliente', 'VIP'],                     followUpAt: past(4),     lastContactedAt: past(4),   notes: 'Gran cuenta enterprise. Renovación de contrato en octubre.',         address: 'Carrera 11 # 93-16, Bogotá', status: true, consentGiven: true, consentDate: past(250), languagePref: 'es', aiScore: 87, accessibilityNotes: null },
    { firstName: 'Mei',        lastName: 'Chen',         email: 'mei.chen@shanghaiex.cn',       emails: ['mei.chen@shanghaiex.cn', 'meichen@qq.com'],            phone: '+86 21 6789 0123', phones: ['+86 21 6789 0123', '+86 139 1234 5678'], organization: 'Shanghai Exchange', jobCt: 'Head of Partnerships',  contactTypeCt: 'partner',  tags: ['internacional', 'aliado', 'empresa'],  followUpAt: future(22),  lastContactedAt: past(18),  notes: 'Contacto estratégico para el mercado chino.',                        address: '100 Century Ave, Pudong, Shanghai', status: true, consentGiven: true, consentDate: past(75), languagePref: 'en', aiScore: 90, accessibilityNotes: null },
    { firstName: 'Alexandre',  lastName: 'Dupont',       email: 'a.dupont@belgiumvc.be',        emails: ['a.dupont@belgiumvc.be'],                               phone: '+32 2 234 5678', phones: ['+32 2 234 5678', '+32 494 123 456'],   organization: 'Belgium Ventures',    jobCt: 'General Partner',       contactTypeCt: 'investor', tags: ['inversor', 'internacional'],          followUpAt: past(7),     lastContactedAt: past(14),  notes: 'Fondo de €80M. Portfolio en fintech y healthtech.',                  address: 'Avenue Louise 200, Brussels 1050', status: true, consentGiven: true, consentDate: past(160), languagePref: 'fr', aiScore: 81, accessibilityNotes: null },
    { firstName: 'Ingrid',     lastName: 'Hansen',       email: 'ingrid.hansen@oslo.no',        emails: ['ingrid.hansen@oslo.no', 'ingrid.h@gmail.com'],          phone: '+47 22 12 34 56', phones: ['+47 22 12 34 56'],                   organization: 'Oslo Innovation',      jobCt: 'Innovation Manager',    contactTypeCt: 'partner',  tags: ['aliado', 'tech'],                      followUpAt: future(33),  lastContactedAt: past(27),  notes: 'Hub de innovación noruego. Co-organización de hackathon.',            address: 'Karl Johans Gate 1, Oslo 0154', status: true, consentGiven: true, consentDate: past(85), languagePref: 'en', aiScore: 74, accessibilityNotes: null },
    { firstName: 'Kenji',      lastName: 'Nakamura',     email: 'kenji.nakamura@tokyofin.jp',   emails: ['kenji.nakamura@tokyofin.jp', 'kenji_n@yahoo.co.jp'],   phone: '+81 3 9012 3456', phones: ['+81 3 9012 3456'],                   organization: 'Tokyo Finance',        jobCt: 'CFO',                   contactTypeCt: 'client',   tags: ['cliente', 'VIP', 'internacional'],    followUpAt: past(12),    lastContactedAt: past(12),  notes: 'CFO con decisión de compra. Proyecto de auditoría digital.',         address: '2-1 Nihonbashi, Chuo-ku, Tokyo', status: true, consentGiven: true, consentDate: past(190), languagePref: 'en', aiScore: 88, accessibilityNotes: null },
    { firstName: 'Patricia',   lastName: 'Gómez',        email: 'patricia.gomez@madridhub.es',  emails: ['patricia.gomez@madridhub.es', 'p.gomez@gmail.com'],    phone: '+34 91 567 8901', phones: ['+34 91 567 8901', '+34 620 111 333'], organization: 'Madrid Hub',           jobCt: 'Community Manager',     contactTypeCt: 'partner',  tags: ['aliado', 'nuevo'],                     followUpAt: future(8),   lastContactedAt: past(2),   notes: 'Red de contactos muy amplia. Clave para eventos de networking.',     address: 'Calle Fuencarral 18, Madrid 28004', status: true, consentGiven: true, consentDate: past(20), languagePref: 'es', aiScore: 67, accessibilityNotes: null },
    { firstName: 'Thomas',     lastName: 'Klein',        email: 'thomas.klein@munich.de',       emails: ['thomas.klein@munich.de'],                              phone: '+49 89 2345 6789', phones: ['+49 89 2345 6789', '+49 170 345 6789'], organization: 'Munich Solutions',  jobCt: 'Solutions Architect',   contactTypeCt: 'vendor',   tags: ['tech', 'proveedor'],                   followUpAt: null,        lastContactedAt: past(75),  notes: null,                                                                 address: 'Marienplatz 1, München 80331', status: false, consentGiven: true, consentDate: past(700), languagePref: 'de', aiScore: 50, accessibilityNotes: null },
    { firstName: 'Elif',       lastName: 'Şahin',        email: 'elif.sahin@istanbulco.tr',     emails: ['elif.sahin@istanbulco.tr', 'elif.s@hotmail.com'],       phone: '+90 212 345 6789', phones: ['+90 212 345 6789', '+90 532 123 4567'], organization: 'Istanbul Co.',      jobCt: 'Managing Director',     contactTypeCt: 'partner',  tags: ['internacional', 'empresa'],           followUpAt: future(16),  lastContactedAt: past(16),  notes: 'Puente entre mercados europeo y turco.',                             address: 'Büyükdere Cad. 100, Şişli, Istanbul', status: true, consentGiven: true, consentDate: past(105), languagePref: 'en', aiScore: 76, accessibilityNotes: null },
    { firstName: 'Kwame',      lastName: 'Asante',       email: 'kwame.asante@accra.gh',        emails: ['kwame.asante@accra.gh'],                               phone: '+233 30 234 5678', phones: ['+233 30 234 5678'],                 organization: 'Accra Digital',        jobCt: 'CTO',                   contactTypeCt: 'vendor',   tags: ['tech', 'nuevo', 'internacional'],      followUpAt: future(50),  lastContactedAt: past(100), notes: 'Soluciones tecnológicas para el sector público en Ghana.',           address: 'Independence Avenue, Accra', status: false, consentGiven: false, consentDate: null, languagePref: 'en', aiScore: 48, accessibilityNotes: null },
    { firstName: 'Natalia',    lastName: 'Sokolova',     email: 'natalia.s@warsawlaw.pl',       emails: ['natalia.s@warsawlaw.pl', 'natalia.sokolova@gmail.com'], phone: '+48 12 456 7890', phones: ['+48 12 456 7890'],                   organization: 'Warsaw Law Firm',      jobCt: 'Legal Counsel',         contactTypeCt: 'vendor',   tags: ['consultor', 'empresa'],               followUpAt: past(6),     lastContactedAt: past(20),  notes: 'Especialista en GDPR y protección de datos.',                        address: 'ul. Floriańska 5, Kraków 31-019', status: true, consentGiven: true, consentDate: past(140), languagePref: 'en', aiScore: 69, accessibilityNotes: null },
    { firstName: 'Andrés',     lastName: 'Castillo',     email: 'andres.castillo@chile.cl',     emails: ['andres.castillo@chile.cl', 'a.castillo@outlook.com'],  phone: '+56 2 2345 6789', phones: ['+56 2 2345 6789', '+56 9 8765 4321'],  organization: 'Chile Ventures',      jobCt: 'Investor Relations',    contactTypeCt: 'investor', tags: ['inversor', 'aliado', 'nuevo'],         followUpAt: future(28),  lastContactedAt: past(13),  notes: 'Fondo de pensiones chileno con interés en startups europeas.',       address: 'Av. El Bosque Norte 0177, Las Condes, Santiago', status: true, consentGiven: true, consentDate: past(35), languagePref: 'es', aiScore: 75, accessibilityNotes: null },
    { firstName: 'Miriam',     lastName: 'Bloch',        email: 'miriam.bloch@telaviv.il',      emails: ['miriam.bloch@telaviv.il', 'miriam.bloch@gmail.com'],    phone: '+972 3 456 7890', phones: ['+972 3 456 7890', '+972 52 234 5678'],  organization: 'Tel Aviv Innovations', jobCt: 'Founder',             contactTypeCt: 'partner',  tags: ['VIP', 'aliado', 'tech'],              followUpAt: past(9),     lastContactedAt: past(9),   notes: 'Ecosistema de startups israelí. Aceleradora top 10 global.',         address: 'Rotschild Blvd 16, Tel Aviv 6688115', status: true, consentGiven: true, consentDate: past(55), languagePref: 'en', aiScore: 92, accessibilityNotes: null },
    { firstName: 'Hassan',     lastName: 'Bouali',       email: 'hassan.bouali@casablanca.ma',  emails: ['hassan.bouali@casablanca.ma'],                         phone: '+212 5 22 34 56 78', phones: ['+212 5 22 34 56 78'],          organization: 'Casablanca Trade',     jobCt: 'Export Manager',        contactTypeCt: 'vendor',   tags: ['proveedor', 'internacional'],          followUpAt: future(35),  lastContactedAt: past(55),  notes: 'Proveedor logístico para África del Norte.',                         address: 'Boulevard de la Corniche, Casablanca 20000', status: true, consentGiven: true, consentDate: past(170), languagePref: 'fr', aiScore: 62, accessibilityNotes: null },
    { firstName: 'Elena',      lastName: 'Petrova',      email: 'elena.petrova@sofia.bg',       emails: ['elena.petrova@sofia.bg', 'elenapet@abv.bg'],            phone: '+359 2 234 5678', phones: ['+359 2 234 5678'],                   organization: 'Sofia Digital',        jobCt: 'Product Owner',         contactTypeCt: 'client',   tags: ['cliente', 'tech'],                     followUpAt: future(19),  lastContactedAt: past(10),  notes: 'Adopción temprana del módulo de IA.',                                address: 'ul. Vitosha 1, Sofia 1000', status: true, consentGiven: true, consentDate: past(60), languagePref: 'en', aiScore: 71, accessibilityNotes: null },
    { firstName: 'Marco',      lastName: 'Ferreira',     email: 'marco.ferreira@portosol.pt',   emails: ['marco.ferreira@portosol.pt', 'mferreira@gmail.com'],   phone: '+351 22 345 6789', phones: ['+351 22 345 6789'],                organization: 'Porto Solutions',      jobCt: 'Sales Director',        contactTypeCt: 'client',   tags: ['cliente', 'proveedor'],               followUpAt: past(18),    lastContactedAt: past(28),  notes: 'Gran cliente B2B. Facturación anual €120K.',                         address: 'Rua das Flores 100, Porto 4050-262', status: true, consentGiven: true, consentDate: past(280), languagePref: 'pt', aiScore: 83, accessibilityNotes: null },
    { firstName: 'Arjun',      lastName: 'Mehta',        email: 'arjun.mehta@mumbaivc.in',      emails: ['arjun.mehta@mumbaivc.in', 'arjunm@gmail.com'],         phone: '+91 22 6789 0123', phones: ['+91 22 6789 0123', '+91 99876 54321'], organization: 'Mumbai Ventures',    jobCt: 'Principal',             contactTypeCt: 'investor', tags: ['inversor', 'internacional', 'nuevo'],  followUpAt: future(11),  lastContactedAt: past(5),   notes: 'Venture de India con foco en EdTech y HealthTech.',                  address: 'Bandra Kurla Complex, Mumbai 400051', status: true, consentGiven: true, consentDate: past(22), languagePref: 'en', aiScore: 85, accessibilityNotes: null },
    { firstName: 'Cecilia',    lastName: 'Lindqvist',    email: 'c.lindqvist@malmotec.se',      emails: ['c.lindqvist@malmotec.se'],                             phone: '+46 40 234 5678', phones: ['+46 40 234 5678', '+46 73 234 5678'],  organization: 'Malmö TEC',           jobCt: 'Head of Design',        contactTypeCt: 'vendor',   tags: ['tech', 'aliado'],                      followUpAt: null,        lastContactedAt: past(42),  notes: null,                                                                 address: 'Stortorget 1, Malmö 211 34', status: true, consentGiven: true, consentDate: past(88), languagePref: 'en', aiScore: 64, accessibilityNotes: null },
    { firstName: 'Omar',       lastName: 'Al-Farsi',     email: 'omar.alfarsi@oman.om',         emails: ['omar.alfarsi@oman.om'],                                phone: '+968 2456 7890', phones: ['+968 2456 7890', '+968 9876 5432'],    organization: 'Oman Digital',         jobCt: 'CIO',                   contactTypeCt: 'client',   tags: ['cliente', 'internacional', 'empresa'], followUpAt: future(26),  lastContactedAt: past(32),  notes: 'Transformación digital del gobierno de Omán.',                       address: 'Ruwi High Street, Muscat 100', status: true, consentGiven: true, consentDate: past(48), languagePref: 'ar', aiScore: 78, accessibilityNotes: 'Preferencia por videollamadas en lugar de presencial' },
    { firstName: 'Sofía',      lastName: 'Vargas',       email: 'sofia.vargas@buenosaires.ar',  emails: ['sofia.vargas@buenosaires.ar', 'sofia.v@outlook.com'],  phone: '+54 11 5678 9012', phones: ['+54 11 5678 9012'],                organization: 'Buenos Aires Digital', jobCt: 'Digital Transformation Lead', contactTypeCt: 'client', tags: ['cliente', 'nuevo'],              followUpAt: past(14),    lastContactedAt: past(14),  notes: 'Piloto de digitalización en sector público argentino.',              address: 'Av. Corrientes 1500, Buenos Aires C1042', status: true, consentGiven: true, consentDate: past(18), languagePref: 'es', aiScore: 73, accessibilityNotes: null },
    { firstName: 'Jan',        lastName: 'De Vries',     email: 'jan.devries@amsterdam.nl',     emails: ['jan.devries@amsterdam.nl', 'jan.devries@gmail.com'],   phone: '+31 20 234 5678', phones: ['+31 20 234 5678'],                   organization: 'Amsterdam Tech',       jobCt: 'CEO',                   contactTypeCt: 'partner',  tags: ['aliado', 'empresa'],                   followUpAt: future(6),   lastContactedAt: past(3),   notes: 'Ecosistema tecnológico de Países Bajos. Muy bien conectado.',         address: 'Dam Square 1, Amsterdam 1012', status: true, consentGiven: true, consentDate: past(65), languagePref: 'en', aiScore: 81, accessibilityNotes: null },
    { firstName: 'Aiko',       lastName: 'Fujimoto',     email: 'aiko.fujimoto@kyoto.jp',       emails: ['aiko.fujimoto@kyoto.jp'],                              phone: '+81 75 234 5678', phones: ['+81 75 234 5678'],                   organization: 'Kyoto Culture Lab',    jobCt: 'Research Director',     contactTypeCt: 'partner',  tags: ['internacional', 'aliado'],            followUpAt: future(90),  lastContactedAt: past(180), notes: 'Lab de investigación cultural. Proyecto de digitalización de patrimonio.', address: 'Higashiyama-ku, Kyoto 605-0862', status: false, consentGiven: true, consentDate: past(900), languagePref: 'en', aiScore: 44, accessibilityNotes: null },
    { firstName: 'Beatriz',    lastName: 'Santos',       email: 'beatriz.santos@recife.br',     emails: ['beatriz.santos@recife.br', 'beatriz_s@gmail.com'],     phone: '+55 81 3456 7890', phones: ['+55 81 3456 7890'],                organization: 'Recife TechHub',       jobCt: 'Director de Innovación', contactTypeCt: 'partner', tags: ['aliado', 'nuevo', 'tech'],           followUpAt: future(38),  lastContactedAt: past(24),  notes: 'Hub de innovación del Nordeste brasileño.',                          address: 'Marco Zero, Recife PE 50030-230', status: true, consentGiven: true, consentDate: past(28), languagePref: 'pt', aiScore: 69, accessibilityNotes: null },
    { firstName: 'Viktor',     lastName: 'Novák',        email: 'viktor.novak@prague.cz',       emails: ['viktor.novak@prague.cz', 'vnovak@gmail.com'],          phone: '+420 2 1234 5678', phones: ['+420 2 1234 5678'],                organization: 'Prague Ventures',      jobCt: 'Investment Director',   contactTypeCt: 'investor', tags: ['inversor', 'internacional'],          followUpAt: past(11),    lastContactedAt: past(11),  notes: 'Fondo checo de €40M. Especializado en SaaS y deep tech.',            address: 'Václavské náměstí 1, Prague 110 00', status: true, consentGiven: true, consentDate: past(143), languagePref: 'en', aiScore: 79, accessibilityNotes: null },
  ];

  for (let i = 0; i < contacts.length; i++) {
    const c = contacts[i]!;
    const id = `seed-contact-v2-${String(i).padStart(2, '0')}-000000000000000000`;
    await prisma.address_book.upsert({
      where: { id },
      update: {
        email: c.email,
        emails: c.emails as InputJsonValue,
        phone: c.phone,
        phones: c.phones as InputJsonValue,
        organization: c.organization,
        contactTypeCt: c.contactTypeCt,
        jobCt: c.jobCt,
        tags: c.tags as InputJsonValue,
        followUpAt: c.followUpAt,
        lastContactedAt: c.lastContactedAt,
        notes: c.notes,
        address: c.address,
        status: c.status,
        consentGiven: c.consentGiven,
        consentDate: c.consentDate,
        languagePref: c.languagePref,
        aiScore: c.aiScore,
        accessibilityNotes: c.accessibilityNotes,
      },
      create: {
        id,
        firstName: c.firstName,
        lastName: c.lastName,
        email: c.email,
        emails: c.emails as InputJsonValue,
        phone: c.phone,
        phones: c.phones as InputJsonValue,
        organization: c.organization,
        contactTypeCt: c.contactTypeCt,
        jobCt: c.jobCt,
        tags: c.tags as InputJsonValue,
        followUpAt: c.followUpAt,
        lastContactedAt: c.lastContactedAt,
        notes: c.notes,
        address: c.address,
        status: c.status,
        consentGiven: c.consentGiven,
        consentDate: c.consentDate,
        languagePref: c.languagePref,
        aiScore: c.aiScore,
        accessibilityNotes: c.accessibilityNotes,
        officeId: HQ_OFFICE_ID,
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
  // font-family Helvetica (not Arial): the frontend react-pdf engine only ships
  // built-in fonts, so an SVG logo with a non-built-in family fails generation.
  const LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="18" fill="#ffffff"/><text x="20" y="26" font-size="15" text-anchor="middle" fill="#6d28d9" font-family="Helvetica" font-weight="bold">G10</text></svg>';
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

// ── Library demo data — 100 visible resources for the redesigned /library ──
// 50 "complete" rows (every applicable field populated) + 50 "random" rows (a
// deterministic subset of fields populated, the rest left null), all scoped to
// the HQ office + admin user so they appear in the default list. Idempotent:
// re-runs delete the `seed-lib-` rows (and their cascade children) first.
async function seedLibrary() {
  // Deterministic PRNG so re-runs produce identical data.
  let _s = 0x9e3779b9;
  const rand = () => {
    _s = (_s * 1664525 + 1013904223) >>> 0;
    return _s / 0xffffffff;
  };
  const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)] as T;
  const chance = (p: number) => rand() < p;

  const TYPES = ['document', 'image', 'video', 'audio', 'link', 'embed'] as const;
  const CATEGORIES = ['Finance', 'Design', 'HR', 'Product', 'Marketing', 'Engineering', 'Legal', 'Research', 'IT', 'Company', 'Facilities'] as const;
  const STATUSES = ['published', 'draft', 'archived'] as const;
  const SCAN = ['CLEAN', 'PENDING', 'INFECTED'] as const;
  const TAG_POOL = ['q3', 'report', 'onboarding', 'design-system', 'budget', 'roadmap', 'policy', 'research', 'launch', 'retro', 'spec', 'guide', 'template', 'review', '2025', 'final', 'confidential', 'public', 'internal', 'draft'];
  const NOUNS = ['Financial Report', 'Brand Guidelines', 'Onboarding Guide', 'Product Roadmap', 'Marketing Plan', 'Architecture Spec', 'Privacy Policy', 'Research Notes', 'Launch Checklist', 'Team Retro', 'Budget Forecast', 'Design Tokens', 'Release Notes', 'Style Guide', 'Incident Report'];
  const FILE_META: Record<string, { ext: string; mime: string }[]> = {
    document: [{ ext: 'pdf', mime: 'application/pdf' }, { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }, { ext: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }],
    image: [{ ext: 'png', mime: 'image/png' }, { ext: 'jpg', mime: 'image/jpeg' }, { ext: 'svg', mime: 'image/svg+xml' }],
    video: [{ ext: 'mp4', mime: 'video/mp4' }, { ext: 'mov', mime: 'video/quicktime' }],
    audio: [{ ext: 'mp3', mime: 'audio/mpeg' }],
  };

  const now = Date.now();
  const DAY = 24 * 60 * 60 * 1000;
  const slug = (s: string) => s.replace(/\s+/g, '-').toLowerCase();
  const tagsFor = () => {
    const target = 1 + Math.floor(rand() * 4);
    const out = new Set<string>();
    while (out.size < target) out.add(pick(TAG_POOL));
    return [...out];
  };

  const rows: Prisma.libraryCreateManyInput[] = [];
  for (let i = 0; i < 100; i++) {
    const complete = i < 50;
    const type = TYPES[i % TYPES.length] as string;
    const isFile = type === 'document' || type === 'image' || type === 'video' || type === 'audio';
    const metas = FILE_META[type];
    const fm = isFile && metas ? metas[i % metas.length] : undefined;
    const baseName = `${pick(NOUNS)} ${i + 1}`;
    const createdAt = new Date(now - Math.floor(rand() * 120) * DAY - Math.floor(rand() * DAY));
    const id = `seed-lib-${String(i).padStart(3, '0')}`;
    const displayName = isFile && fm ? `${baseName}.${fm.ext}` : baseName;

    if (complete) {
      rows.push({
        id,
        name: displayName,
        description: `Complete demo resource #${i + 1}: ${baseName}. Fully populated for UI and E2E coverage.`,
        type,
        fileName: isFile && fm ? `${slug(baseName)}.${fm.ext}` : `resource-${i}.bin`,
        fileSize: 50_000 + Math.floor(rand() * 50_000_000),
        fileKey: `library/seed/${id}.${fm?.ext ?? 'bin'}`,
        fileMime: fm?.mime ?? 'application/octet-stream',
        url: type === 'link' || type === 'embed' ? `https://example.com/resource/${i}` : `https://cdn.example.com/${id}`,
        embedCode: `<iframe src="https://example.com/embed/${i}" title="${baseName}"></iframe>`,
        categoryCt: pick(CATEGORIES),
        tags: tagsFor(),
        quickLink: `seedqlc${String(i).padStart(3, '0')}`,
        status: 'published',
        sortOrder: i,
        viewCount: Math.floor(rand() * 5000),
        downloadCount: Math.floor(rand() * 1200),
        officeId: HQ_OFFICE_ID,
        createdAt,
        updatedAt: createdAt.getTime(),
        createdBy: ADMIN_USER_ID,
        updatedBy: ADMIN_USER_ID,
        expiresAt: new Date(now + (30 + Math.floor(rand() * 300)) * DAY),
        scanStatus: 'CLEAN',
        softDelete: false,
        fileVersion: 1 + Math.floor(rand() * 3),
        aiSummary: `AI summary for ${baseName}: a concise overview generated for demo purposes covering the key points of this resource.`,
        aiTranscript: type === 'audio' || type === 'video' ? `Transcript for ${baseName}: [00:00] Intro. [00:30] Main content. [02:00] Wrap-up.` : null,
      });
    } else {
      rows.push({
        id,
        name: displayName,
        description: chance(0.6) ? `Demo resource #${i + 1}.` : null,
        type,
        fileName: isFile && fm && chance(0.8) ? `${slug(baseName)}.${fm.ext}` : null,
        fileSize: isFile && chance(0.8) ? 10_000 + Math.floor(rand() * 80_000_000) : null,
        fileKey: isFile && chance(0.5) ? `library/seed/${id}.${fm?.ext ?? 'bin'}` : null,
        fileMime: isFile && fm && chance(0.8) ? fm.mime : null,
        url: type === 'link' || type === 'embed' ? `https://example.org/r/${i}` : chance(0.2) ? `https://example.org/r/${i}` : null,
        embedCode: type === 'embed' && chance(0.7) ? `<iframe src="https://example.org/embed/${i}"></iframe>` : null,
        categoryCt: chance(0.7) ? pick(CATEGORIES) : null,
        tags: chance(0.7) ? tagsFor() : [],
        quickLink: chance(0.3) ? `seedqlr${String(i).padStart(3, '0')}` : null,
        status: pick(STATUSES),
        sortOrder: i,
        viewCount: chance(0.7) ? Math.floor(rand() * 800) : 0,
        downloadCount: chance(0.5) ? Math.floor(rand() * 200) : 0,
        officeId: HQ_OFFICE_ID,
        createdAt,
        updatedAt: chance(0.5) ? createdAt.getTime() : 0,
        createdBy: ADMIN_USER_ID,
        updatedBy: chance(0.3) ? ADMIN_USER_ID : null,
        expiresAt: chance(0.25) ? new Date(now + (10 + Math.floor(rand() * 200)) * DAY) : null,
        scanStatus: isFile ? pick(SCAN) : null,
        softDelete: false,
        fileVersion: 1,
        aiSummary: chance(0.4) ? `Short AI summary for ${baseName}.` : null,
        aiTranscript: null,
      });
    }
  }

  // Idempotent reset: remove prior seed-lib rows + their cascade children first.
  const ids = rows.map((r) => r.id as string);
  await prisma.library_favorite.deleteMany({ where: { libraryId: { in: ids } } });
  await prisma.library_log.deleteMany({ where: { libraryId: { in: ids } } });
  await prisma.library.deleteMany({ where: { id: { in: ids } } });
  await prisma.library.createMany({ data: rows });
  console.log(`  ✓ Seeded ${rows.length} library resources (50 complete + 50 random) for HQ office`);
}

// ─── Alerts demo data ────────────────────────────────────────────────────────
// Mirrors the approved prototype (tmp/alerts .../data.js): 4 templates, a small
// roster of active staff, a few recipient roles, and 14 sample alerts spanning
// every type/priority/status with read receipts. Idempotent: stable ids; child
// rows (recipients, alert_user) are rebuilt per alert each run.
const pad = (s: string) => s.padEnd(50, '0').slice(0, 50);

const ALERT_TEMPLATES: Array<{ id: string; name: string; title: string; content: string; type: number; priority: number }> = [
  { id: pad('seed-alert-tpl-maint'), name: 'Maintenance Notice', title: 'Scheduled Maintenance', type: 3, priority: 2,
    content: 'The system will undergo scheduled maintenance on [DATE] from [START] to [END].\n\nPlease save your work and log out before the maintenance window begins. Services will be unavailable during this period.' },
  { id: pad('seed-alert-tpl-deadline'), name: 'Deadline Reminder', title: 'Upcoming Deadline', type: 2, priority: 2,
    content: 'This is a reminder that the deadline for [TASK] is approaching on [DATE].\n\nPlease ensure all required materials are submitted before the cut-off. Contact your office manager with any questions.' },
  { id: pad('seed-alert-tpl-urgent'), name: 'Urgent Action Required', title: 'Urgent: Action Required', type: 4, priority: 3,
    content: 'Immediate action is required regarding [ISSUE].\n\nPlease review and respond within [TIMEFRAME]. Failure to act may result in service interruption.' },
  { id: pad('seed-alert-tpl-policy'), name: 'Policy Update', title: 'Policy Update', type: 1, priority: 1,
    content: 'Please be advised of the following policy change effective [DATE]: [DETAILS].\n\nReview the updated policy document in the Library for full details.' },
];

// Staff roster (admin already seeded). Keys = short handles used by the alerts below.
const ALERT_USERS: Array<{ key: string; id: string; firstName: string; lastName: string; email: string }> = [
  { key: 'sofia',  id: pad('seed-alert-user-sofia'),  firstName: 'Sofia',  lastName: 'Marchetti', email: 's.marchetti@gallium.io' },
  { key: 'james',  id: pad('seed-alert-user-james'),  firstName: 'James',  lastName: 'Okafor',    email: 'j.okafor@gallium.io' },
  { key: 'lena',   id: pad('seed-alert-user-lena'),   firstName: 'Lena',   lastName: 'Hoffmann',  email: 'l.hoffmann@gallium.io' },
  { key: 'marcus', id: pad('seed-alert-user-marcus'), firstName: 'Marcus', lastName: 'Reyes',     email: 'm.reyes@gallium.io' },
  { key: 'priya',  id: pad('seed-alert-user-priya'),  firstName: 'Priya',  lastName: 'Nair',      email: 'p.nair@gallium.io' },
  { key: 'tomas',  id: pad('seed-alert-user-tomas'),  firstName: 'Tomas',  lastName: 'Bauer',     email: 't.bauer@gallium.io' },
  { key: 'aisha',  id: pad('seed-alert-user-aisha'),  firstName: 'Aisha',  lastName: 'Khan',      email: 'a.khan@gallium.io' },
  { key: 'carmen', id: pad('seed-alert-user-carmen'), firstName: 'Carmen', lastName: 'Delgado',   email: 'c.delgado@gallium.io' },
];

const ALERT_ROLES: Array<{ key: string; id: string; name: string }> = [
  { key: 'managers',  id: pad('seed-alert-role-managers'),  name: 'Office Managers' },
  { key: 'auditors',  id: pad('seed-alert-role-auditors'),  name: 'Auditors' },
  { key: 'operators', id: pad('seed-alert-role-operators'), name: 'Operators' },
  { key: 'support',   id: pad('seed-alert-role-support'),   name: 'Support Desk' },
];

async function seedAlerts() {
  // 1. Templates.
  for (const t of ALERT_TEMPLATES) {
    await prisma.alert_template.upsert({
      where: { id: t.id },
      update: { name: t.name, title: t.title, content: t.content, type: t.type, priority: t.priority },
      create: { id: t.id, name: t.name, title: t.title, content: t.content, type: t.type, priority: t.priority },
    });
  }

  // 2. Staff users (idempotent; shared password hash — demo only).
  const demoHash = await bcrypt.hash('Demo123!Demo', 12);
  for (const u of ALERT_USERS) {
    await prisma.user.upsert({
      where: { id: u.id },
      update: { firstName: u.firstName, lastName: u.lastName, status: 'active', updatedAt: Date.now() },
      create: {
        id: u.id, email: u.email, username: u.email.split('@')[0] ?? u.key, password: demoHash,
        firstName: u.firstName, lastName: u.lastName, emailVerified: true, status: 'active', updatedAt: Date.now(),
      },
    });
  }

  // 3. Recipient roles.
  for (const r of ALERT_ROLES) {
    await prisma.role.upsert({
      where: { id: r.id },
      update: { name: r.name, status: true, updatedAt: Date.now() },
      create: { id: r.id, name: r.name, status: true, updatedAt: Date.now() },
    });
  }

  // 4. Memberships: spread staff across roles + offices so role/office fan-out resolves.
  const NORTH = 'seed-office-north-00000000000000';
  const SOUTH = 'seed-office-south-00000000000000';
  const roleByKey = Object.fromEntries(ALERT_ROLES.map((r) => [r.key, r.id]));
  const membership: Array<{ user: string; role: string; office: string }> = [
    { user: ALERT_USERS[0]!.id, role: roleByKey.managers!,  office: HQ_OFFICE_ID },
    { user: ALERT_USERS[1]!.id, role: roleByKey.operators!, office: SOUTH },
    { user: ALERT_USERS[2]!.id, role: roleByKey.managers!,  office: NORTH },
    { user: ALERT_USERS[3]!.id, role: roleByKey.operators!, office: SOUTH },
    { user: ALERT_USERS[4]!.id, role: roleByKey.auditors!,  office: HQ_OFFICE_ID },
    { user: ALERT_USERS[5]!.id, role: roleByKey.support!,   office: NORTH },
    { user: ALERT_USERS[6]!.id, role: roleByKey.support!,   office: SOUTH },
    { user: ALERT_USERS[7]!.id, role: roleByKey.auditors!,  office: HQ_OFFICE_ID },
  ];
  for (let i = 0; i < membership.length; i++) {
    const m = membership[i]!;
    await prisma.role_mapping.upsert({
      where: { id: pad(`seed-alert-rm-${i}`) },
      update: { roleId: m.role, userId: m.user, status: true, updatedAt: Date.now() },
      create: { id: pad(`seed-alert-rm-${i}`), roleId: m.role, userId: m.user, status: true, updatedAt: Date.now() },
    });
    await prisma.user_office.upsert({
      where: { id: pad(`seed-alert-uo-${i}`) },
      update: { officeId: m.office, userId: m.user, status: true, updatedAt: Date.now() },
      create: { id: pad(`seed-alert-uo-${i}`), officeId: m.office, userId: m.user, status: true, updatedAt: Date.now() },
    });
  }

  // 5. Alerts — 100 random alerts via faker. Stable ids (seed-alert-NNN) so a
  //    re-run replaces the same set; content / recipients / receipts are random.
  await prisma.alert.deleteMany({ where: { id: { startsWith: 'seed-alert-' } } });

  const userPool = [ADMIN_USER_ID, ...ALERT_USERS.map((u) => u.id)];
  const rolePool = [...ALERT_ROLES.map((r) => r.id), ADMIN_ROLE_ID, VIEWER_ROLE_ID];
  const officeRows = await prisma.office.findMany({ where: { softDelete: false }, select: { id: true }, take: 30 });
  const officePool = officeRows.length ? officeRows.map((o) => o.id) : [HQ_OFFICE_ID, NORTH, SOUTH];

  const COUNT = 100;
  const alertRows: Prisma.alertCreateManyInput[] = [];
  const recipientRows: Prisma.alert_recipientCreateManyInput[] = [];
  const alertUserRows: Prisma.alert_userCreateManyInput[] = [];

  for (let i = 0; i < COUNT; i++) {
    const id = pad(`seed-alert-${String(i + 1).padStart(3, '0')}`);
    const state = faker.helpers.weightedArrayElement([
      { weight: 6, value: 'sent' as const },
      { weight: 2, value: 'scheduled' as const },
      { weight: 2, value: 'draft' as const },
    ]);
    const createdAt = faker.date.recent({ days: 30 });

    alertRows.push({
      id,
      title: faker.lorem.sentence({ min: 4, max: 9 }).slice(0, 100),
      content: faker.lorem.paragraphs({ min: 1, max: 3 }, '\n\n').slice(0, 9000),
      type: faker.helpers.arrayElement([1, 2, 3, 4]),
      priority: faker.helpers.arrayElement([1, 2, 3]),
      sent: state === 'sent',
      scheduledAt: state === 'scheduled' ? faker.date.soon({ days: 14 }) : null,
      createdAt,
      userId: faker.helpers.arrayElement(userPool),
      softDelete: false,
    });

    // Recipients: ~20% broadcast, else 1-3 specific (role/office/user, deduped).
    if (faker.datatype.boolean(0.2)) {
      recipientRows.push({ alertId: id, recipientType: 'all', recipientId: null });
    } else {
      const seen = new Set<string>();
      const n = faker.number.int({ min: 1, max: 3 });
      for (let k = 0; k < n; k++) {
        const kind = faker.helpers.arrayElement(['role', 'office', 'user'] as const);
        const recipientId =
          kind === 'role'
            ? faker.helpers.arrayElement(rolePool)
            : kind === 'office'
              ? faker.helpers.arrayElement(officePool)
              : faker.helpers.arrayElement(userPool);
        const key = `${kind}:${recipientId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        recipientRows.push({ alertId: id, recipientType: kind, recipientId });
      }
    }

    // Read receipts only for sent alerts: a random subset of the user pool.
    if (state === 'sent') {
      for (const uid of faker.helpers.arrayElements(userPool, { min: 0, max: userPool.length })) {
        alertUserRows.push({
          alertId: id,
          userId: uid,
          readAt: faker.datatype.boolean(0.6) ? faker.date.between({ from: createdAt, to: new Date() }) : null,
        });
      }
    }
  }

  await prisma.alert.createMany({ data: alertRows });
  if (recipientRows.length) await prisma.alert_recipient.createMany({ data: recipientRows, skipDuplicates: true });
  if (alertUserRows.length) await prisma.alert_user.createMany({ data: alertUserRows, skipDuplicates: true });

  console.log(`  ✓ Seeded ${ALERT_TEMPLATES.length} alert templates, ${ALERT_USERS.length} staff, ${COUNT} random alerts`);
}

// Reports module global settings (singleton). Seeds the current env-driven values
// as the editable defaults so behavior is unchanged until an admin edits the card.
// Idempotent: a fixed id + upsert. `update` only touches updatedAt so re-seeding
// never clobbers values an admin already changed in the UI.
const REPORT_SETTINGS_ID = 'seed-report-settings-0000000000';

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(n) ? n : fallback;
}

async function seedReportSettings() {
  await prisma.reportSettings.upsert({
    where: { id: REPORT_SETTINGS_ID },
    update: {},
    create: {
      id: REPORT_SETTINGS_ID,
      pkiOrgName: process.env.PKI_ORG_NAME?.trim() || 'Gallium-10',
      pkiCountry: (process.env.PKI_COUNTRY?.trim() || 'BO').toUpperCase().slice(0, 2),
      signerNameMode: 'locked',
      defaultSignReason: null,
      cacheTtlSeconds: envInt('REPORT_CACHE_TTL', 300),
      jobTimeoutMs: envInt('REPORT_JOB_TIMEOUT_MS', 120000),
      maxJobRetries: envInt('MAX_JOB_RETRIES', 3),
      retentionDays: 0,
    },
  });
}

async function main() {
  if (process.argv.includes('--beneficiary-only')) {
    await seedHQOffice();
    const north = await prisma.office.upsert({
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
    const south = await prisma.office.upsert({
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
    await seedBeneficiaryCatalogs();
    await seedBeneficiaries(north.id, south.id);
    return;
  }

  if (process.argv.includes('--offices-only')) {
    await seedOffices();
    return;
  }

  // Regenerate just the alerts (templates + staff + 100 random alerts) against an
  // already-seeded DB: `pnpm --filter @ga10/web run db:seed -- --alerts-only`.
  if (process.argv.includes('--alerts-only')) {
    await seedAlerts();
    return;
  }

  // Re-seed only the example report templates (ficha, roster, constancia, demo
  // public) against an already-seeded DB — they're integrated into existing pages
  // (e.g. the /beneficiaries "export roster" button → slug roster-beneficiarios-
  // oficina). Idempotent (upsert by slug):
  //   `pnpm --filter @ga10/web run db:seed -- --reports-only`.
  if (process.argv.includes('--reports-only')) {
    await seedReportSettings();
    await seedReportTemplates();
    return;
  }

  // Re-seed ONLY the Form Engine (project/component/catalogs/templates/services +
  // the 4 sample workbench forms, replacing any existing examples):
  // `pnpm --filter @ga10/web run db:seed -- --form-engine-only`.
  if (process.argv.includes('--form-engine-only')) {
    await seedFormEngine();
    return;
  }

  await seedAdminUser();
  await seedAdminRoleAndMapping();
  await seedConsent();
  await seedHQOffice();
  await seedOffices();
  await seedCasbinPolicies();
  await seedPortalCatalogs();
  await seedBeneficiaryCatalogs();
  // Canonical role users (super_admin@example.com, admin@…, editor@…, viewer@…,
  // beneficiary@…) — needs HQ office (above) for office membership.
  await seedUsersRoles();
  await seedDms();
  await seedForms();
  await seedDemoData();
  await seedCompleteDemoData();
  await seedAiCapabilities();
  await seedSystemViews(prisma);
  await seedFormEngine();
  await seedReportSettings();
  await seedReportTemplates();
  await seedLibrary();
  await seedAlerts();
  // Example monitoring rows for /admin/logs (System / Application / Audit tabs)
  // so they are not empty in dev. Idempotent; keyed off the seeded admin user.
  await seedMonitoringLogs(prisma, new Date(), ADMIN_USER_ID);
}

main()
  .catch((e) => {
    // Log the cause so a failed seed (e.g. during deploy) is diagnosable
    // instead of exiting silently.
    console.error('[seed] failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
