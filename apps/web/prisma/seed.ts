// Tier 1 init seed — orchestrator. Seeds the minimum needed for auth + Casbin +
// DMS + the rest of the platform to function in dev:
//
//   1. Default admin user + role + role_mapping + user_office
//   2. Casbin canonical policies
//   3. HQ office + 14 branch offices
//   4. Default dms_def + 4 sample dms rows (with real MinIO objects)
//   5. Default form_definition rows (contact / feedback / beneficiary_base)
//   6. AI capability registry
//
// Then delegates the rest of the surfaces to per-domain seed files:
//   - seed-system-views.ts      (DataBrowser locked views)
//   - seed-users-roles.ts        (canonical role users)
//   - seed-portal.ts             (portal catalogs + portal content)
//   - seed-catalogs.ts           (9 prototype catalogs + multi-level hierarchy)
//   - seed-beneficiary.ts        (beneficiary catalogs + 25 demo beneficiaries
//                                 + 50 rich address-book contacts + org model)
//   - seed-admin.ts              (bug reports + inbox + dashboards + browser
//                                 presets + saved queries + anonymizer presets
//                                 + AI settings)
//   - seed-user-extras.ts        (user prefs + consent acceptances + AB extras)
//   - seed-reports.ts            (report settings + 4 example templates +
//                                 generated reports + PKI + subscriptions +
//                                 broadcasting + doc import)
//   - seed-form-engine.ts        (FE project + 4 workbench forms + 7 templates
//                                 + versions + undo + service_form links)
//   - seed-library.ts            (100 library resources)
//   - seed-alerts.ts             (4 templates + 8 staff + 100 alerts)
//   - seed-observability.ts      (12 log tables × 24 rows + monitoring contacts)
//
// Stable seed IDs prefixed `seed-` so re-runs upsert the same rows.
import bcrypt from 'bcryptjs';
import { faker } from '@faker-js/faker';
import { storage } from '../src/server/storage';
import { seedBugReports, seedInbox, seedDashboards, seedAnonymizerPresets, seedAiSettings } from './seed-admin';
import { seedBeneficiaryCatalogs, seedDemoData, seedCompleteDemoData, seedOrgModel } from './seed-beneficiary';
import { seedDemoCatalogs, seedMultiLevelCatalogs } from './seed-catalogs';
import { seedFormEngine, seedFormEngineRuntime } from './seed-form-engine';
import { seedLibrary } from './seed-library';
import { seedAlerts } from './seed-alerts';
import { seedMonitoringLogs } from './seed-observability';
import { seedPortalCatalogs, seedPortalContent } from './seed-portal';
import { seedReportSettings, seedReportTemplates, seedGeneratedReports } from './seed-reports';
import { ADMIN_USER_ID, HQ_OFFICE_ID, DMS_DEF_GENERAL_ID, PrismaClient, type InputJsonValue } from './seed-shared';
import { seedSystemViews } from './seed-system-views';
import { seedAddressBookExtras, seedConsentAcceptances, seedUserPrefs } from './seed-user-extras';
import { seedUsersRoles } from './seed-users-roles';
import { seedOutcomes } from './seed-outcomes';
import { seedCasperDemo } from './seed-casper-demo';

const prisma = new PrismaClient();

const ADMIN_ROLE_ID = 'seed-role-admin-0000000000000000';
const VIEWER_ROLE_ID = 'seed-role-viewer-000000000000000';
const ADMIN_ROLE_MAPPING_ID = 'seed-rolemap-admin-00000000000000';
const ADMIN_USER_OFFICE_ID = 'seed-useroff-admin-00000000000000';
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
  // Outcome measurement (Sub-project D)
  ['role:admin', 'outcome:*', 'admin'],
  ['role:admin', 'outcome:*', 'write'],
  ['role:admin', 'outcome:*', 'read'],
  ['role:editor', 'outcome:*', 'read'],
  ['role:viewer', 'outcome:*', 'read'],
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

async function seedAdminUser(): Promise<void> {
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

async function seedConsent(): Promise<void> {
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

async function seedAdminRoleAndMapping(): Promise<void> {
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

async function seedHQOffice(): Promise<void> {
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

async function seedOffices(): Promise<void> {
  // Deterministic faker stream so re-runs produce the same demo data.
  faker.seed(20260618);

  const TYPES = [
    'HQ', 'REGIONAL_OFFICE', 'HOSPITAL', 'CLINIC', 'PHARMACY', 'LABORATORY',
    'ADMINISTRATIVE', 'WAREHOUSE', 'FIELD_OFFICE', 'OTHER',
  ] as const;
  const ICONS = ['🏢', '🏥', '🏨', '💊', '🔬', '📦', '🏕️', '🌎', '🌏', '🗂️', '🏛️', '🏪', '🧪', '🩺', '🚑'];
  const DAYS = ['Mon-Fri', 'Mon-Sat', 'Mon-Sun', 'Tue-Sat'];
  // 15 anchor cities — fixed to keep the demo map / tables recognizable; every
  // other field (street, hours, phone, notes, gps) is randomized per office.
  const LOCATIONS = [
    { city: 'New York',      region: 'New York',          country: 'United States'   },
    { city: 'Boston',        region: 'Massachusetts',     country: 'United States'   },
    { city: 'Miami',         region: 'Florida',           country: 'United States'   },
    { city: 'Chicago',       region: 'Illinois',          country: 'United States'   },
    { city: 'San Francisco', region: 'California',        country: 'United States'   },
    { city: 'Seattle',       region: 'Washington',        country: 'United States'   },
    { city: 'Denver',        region: 'Colorado',          country: 'United States'   },
    { city: 'Austin',        region: 'Texas',             country: 'United States'   },
    { city: 'Toronto',       region: 'Ontario',           country: 'Canada'           },
    { city: 'London',        region: 'England',           country: 'United Kingdom'  },
    { city: 'Madrid',        region: 'Comunidad de Madrid', country: 'Spain'         },
    { city: 'Mexico City',   region: 'CDMX',              country: 'Mexico'          },
    { city: 'Berlin',        region: 'Berlin',            country: 'Germany'         },
    { city: 'São Paulo',     region: 'São Paulo',         country: 'Brazil'          },
    { city: 'Lagos',         region: 'Lagos',             country: 'Nigeria'         },
  ];

  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)] as T;
  const randInt = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
  const time = (h: number) => `${String(h).padStart(2, '0')}:00`;
  const randHours = () => Array.from({ length: randInt(1, 3) }, () => ({
    days: pick(DAYS),
    openTime: time(randInt(6, 9)),
    closeTime: time(randInt(16, 20)),
  }));
  // Random international phone (matches the office's country).
  const randPhone = (country: string) => {
    const countryDialCodes: Record<string, string> = {
      'United States': '+1', 'Canada': '+1', 'United Kingdom': '+44',
      'Spain': '+34', 'Mexico': '+52', 'Germany': '+49', 'Brazil': '+55', 'Nigeria': '+234',
    };
    const code = countryDialCodes[country] ?? '+1';
    return `${code} ${randInt(100, 999)} ${randInt(100, 999)} ${String(randInt(0, 9999)).padStart(4, '0')}`;
  };
  const randGps = (city: string) => {
    // Realistic-ish city coordinates (so the office map shows a real city).
    const coords: Record<string, [number, number]> = {
      'New York': [40.7128, -74.006], 'Boston': [42.3601, -71.0589], 'Miami': [25.7617, -80.1918],
      'Chicago': [41.8781, -87.6298], 'San Francisco': [37.7749, -122.4194], 'Seattle': [47.6062, -122.3321],
      'Denver': [39.7392, -104.9903], 'Austin': [30.2672, -97.7431], 'Toronto': [43.6532, -79.3832],
      'London': [51.5074, -0.1278], 'Madrid': [40.4168, -3.7038], 'Mexico City': [19.4326, -99.1332],
      'Berlin': [52.52, 13.405], 'São Paulo': [-23.5505, -46.6333], 'Lagos': [6.5244, 3.3792],
    };
    const [lat, lng] = coords[city] ?? [faker.location.latitude(), faker.location.longitude()];
    // ±0.05° jitter so two offices in the same city don't share a pin.
    return `${(lat + (Math.random() - 0.5) * 0.05).toFixed(4)},${(lng + (Math.random() - 0.5) * 0.05).toFixed(4)}`;
  };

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
    const s = specs[i]!;
    const loc = LOCATIONS[i % LOCATIONS.length]!;
    if (!s || !loc) continue;
    const streetNo = randInt(10, 999);
    const streetName = faker.location.street();
    const postal = faker.location.zipCode();
    const create = {
      id: s.id,
      name: s.name,
      code: s.code,
      typeId: s.id === HQ_OFFICE_ID ? ('HQ' as const) : pick(TYPES),
      icon: pick(ICONS),
      countryCt: loc.country,
      regionCt: loc.region,
      cityCt: loc.city,
      gpsCoordinates: randGps(loc.city),
      address: `${streetNo} ${streetName}, ${loc.city}, ${postal}, ${loc.country}`,
      addressStreet: `${streetNo} ${streetName}`,
      addressPostalCode: postal,
      addressCity: loc.city,
      addressCountry: loc.country,
      hours: randHours(),
      phone: randPhone(loc.country),
      notes: faker.lorem.sentence({ min: 6, max: 12 }),
      status: s.id === HQ_OFFICE_ID ? true : Math.random() > 0.2,
      officeDependencyId: s.parent,
      updatedAt: Date.now(),
    };
    const { id: _id, ...update } = create;
    await prisma.office.upsert({ where: { id: s.id }, update, create });
  }
}

async function seedCasbinPolicies(): Promise<void> {
  // Clear canonical policy rows (ptype='p') then re-insert. Group bindings
  // (ptype='g') and runtime-added rows are untouched.
  await prisma.casbin_rule.deleteMany({ where: { ptype: 'p' } });
  await prisma.casbin_rule.createMany({
    data: CASBIN_POLICIES.map(([v0, v1, v2]) => ({ ptype: 'p', v0, v1, v2 })),
  });
}

// 10 sample DMS documents. Each row has a real MinIO object so the download
// flow works end-to-end in dev, plus all schema columns populated (tags, groupId,
// parseStatus, parsedText). Keys follow the convention from
// .claude/rules/storage.md: `{tenant}/{entity}/{entityId}/{uuid}-{filename}`.
const SAMPLE_DMS: Array<{
  id: string;
  name: string;
  fileName: string;
  fileMime: string;
  categoryCt: string;
  description: string;
  body: string;
  tags: string[];
  groupId: string | null;
}> = [
  {
    id: 'seed-dms-welcome-0000000000000000',
    name: 'Welcome to Gallium',
    fileName: 'welcome.txt',
    fileMime: 'text/plain',
    categoryCt: 'onboarding',
    description: 'A short intro to the platform for new beneficiaries.',
    body: 'Welcome to Gallium — this is a seed document so you can see the DMS list and download flow at work in dev.\n',
    tags: ['onboarding', 'intro'],
    groupId: 'seed-dms-group-onboarding',
  },
  {
    id: 'seed-dms-handbook-000000000000000',
    name: 'Operations handbook (v1)',
    fileName: 'handbook-v1.txt',
    fileMime: 'text/plain',
    categoryCt: 'handbook',
    description: 'Internal operations guidance for the staff team.',
    body: 'OPERATIONS HANDBOOK\nSection 1: Setup\n...\n(Real content lands in Tier 2.)\n',
    tags: ['handbook', 'staff'],
    groupId: 'seed-dms-group-staff',
  },
  {
    id: 'seed-dms-policy-00000000000000000',
    name: 'Privacy policy (draft)',
    fileName: 'privacy-policy-draft.txt',
    fileMime: 'text/plain',
    categoryCt: 'policy',
    description: 'Draft privacy notice for legal review before publication.',
    body: 'DRAFT — Privacy policy. To be reviewed by legal before publication.\n',
    tags: ['policy', 'legal', 'draft'],
    groupId: 'seed-dms-group-policy',
  },
  {
    id: 'seed-dms-readme-00000000000000000',
    name: 'README for DMS demo',
    fileName: 'README.txt',
    fileMime: 'text/plain',
    categoryCt: 'onboarding',
    description: 'README explaining the four demo files and how the download flow works.',
    body: 'These four files are seeded so the /dms list and the download presign work in dev.\n',
    tags: ['onboarding'],
    groupId: 'seed-dms-group-onboarding',
  },
  {
    id: 'seed-dms-incident-0000000000000000',
    name: 'Incident response playbook',
    fileName: 'incident-response.txt',
    fileMime: 'text/plain',
    categoryCt: 'handbook',
    description: 'Step-by-step incident triage + escalation paths.',
    body: 'INCIDENT RESPONSE PLAYBOOK\n1. Acknowledge within 5 minutes\n2. Assign severity (P1-P4)\n3. Page on-call\n4. Post status update every 30 minutes\n',
    tags: ['handbook', 'security', 'oncall'],
    groupId: 'seed-dms-group-staff',
  },
  {
    id: 'seed-dms-onboarding-000000000000000',
    name: 'New staff onboarding checklist',
    fileName: 'onboarding-checklist.txt',
    fileMime: 'text/plain',
    categoryCt: 'onboarding',
    description: 'Day-1 / week-1 / month-1 checklist for newly hired staff.',
    body: 'NEW STAFF ONBOARDING\nDay 1: laptop, accounts, intro meetings.\nWeek 1: shadow a senior + first ticket.\nMonth 1: own a small project end to end.\n',
    tags: ['onboarding', 'staff', 'checklist'],
    groupId: 'seed-dms-group-staff',
  },
  {
    id: 'seed-dms-codeofconduct-00000000000',
    name: 'Code of conduct',
    fileName: 'code-of-conduct.txt',
    fileMime: 'text/plain',
    categoryCt: 'policy',
    description: 'Org-wide behavioural expectations; signed by every staff + volunteer.',
    body: 'CODE OF CONDUCT\nTreat every beneficiary with respect.\nNever share personal data outside the platform.\nReport any concerns to your supervisor.\n',
    tags: ['policy', 'culture'],
    groupId: 'seed-dms-group-policy',
  },
  {
    id: 'seed-dms-vendor-agreement-00000000',
    name: 'Vendor agreement template (v2)',
    fileName: 'vendor-agreement-v2.txt',
    fileMime: 'text/plain',
    categoryCt: 'policy',
    description: 'Standard contract for partner vendors; legal sign-off required.',
    body: 'VENDOR AGREEMENT v2\n- Term: 12 months auto-renew\n- Data protection: GDPR compliant\n- Termination: 30-day notice\n',
    tags: ['policy', 'legal', 'template'],
    groupId: 'seed-dms-group-policy',
  },
  {
    id: 'seed-dms-report-sample-000000000000',
    name: 'Monthly report sample (CSV)',
    fileName: 'monthly-report-sample.csv',
    fileMime: 'text/csv',
    categoryCt: 'handbook',
    description: 'Sample CSV layout for monthly ops reports — for reference, not live data.',
    body: 'month,office,new_beneficiaries,active,closed\n2026-01,HQ,12,145,2\n2026-02,HQ,18,158,4\n',
    tags: ['handbook', 'reference', 'csv'],
    groupId: 'seed-dms-group-staff',
  },
  {
    id: 'seed-dms-welcome-es-00000000000000',
    name: 'Bienvenida a Gallium (ES)',
    fileName: 'bienvenida.txt',
    fileMime: 'text/plain',
    categoryCt: 'onboarding',
    description: 'Spanish version of the welcome note for ES-speaking beneficiaries.',
    body: 'Bienvenido/a a Gallium — este es un documento de demostración.\n',
    tags: ['onboarding', 'es', 'localized'],
    groupId: 'seed-dms-group-onboarding',
  },
];

async function seedDms(): Promise<void> {
  // Deterministic faker stream so a re-run produces the same data.
  faker.seed(20260618);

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

  for (let i = 0; i < SAMPLE_DMS.length; i++) {
    const doc = SAMPLE_DMS[i]!;
    const key = `default/user/${ADMIN_USER_ID}/${doc.id}-${doc.fileName}`;
    const body = Buffer.from(doc.body, 'utf8');
    await storage.put(key, body, doc.fileMime);

    // Realistic parse-status mix: most completed, a few pending / failed.
    const parseStatus = i % 5 === 0 ? 'PENDING' : i % 7 === 0 ? 'FAILED' : 'COMPLETED';
    const parsedText = parseStatus === 'COMPLETED' ? doc.body : null;
    const groupId = doc.groupId;
    const tags = doc.tags;
    const uploadedAt = faker.date.recent({ days: 180, refDate: new Date() });

    const create = {
      id: doc.id,
      userId: ADMIN_USER_ID,
      dmsDefId: DMS_DEF_GENERAL_ID,
      model: 'user',
      modelId: ADMIN_USER_ID,
      officeId: HQ_OFFICE_ID,
      name: doc.name,
      categoryCt: doc.categoryCt,
      description: doc.description,
      fileName: doc.fileName,
      filePath: key,
      fileSize: body.length,
      fileMime: doc.fileMime,
      scanStatus: i % 9 === 0 ? 'PENDING' : 'CLEAN',
      groupId,
      parseStatus,
      parsedText,
      tags,
      version: 1,
      updatedAt: Date.now(),
    };
    await prisma.dms.upsert({
      where: { id: doc.id },
      // Re-sync randomized + previously-missing columns on re-run.
      update: { ...create, updatedAt: Date.now() },
      create,
    });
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
        scanStatus: create.scanStatus ?? 'CLEAN',
        userId: ADMIN_USER_ID,
        createdAt: uploadedAt,
      },
    });
  }
}

const SAMPLE_FORMS: Array<{
  id: string;
  slug: string;
  name: string;
  description: string;
  approvalRequired?: boolean;
  approverRoles?: string[];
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
    // Demo approval-required form for the Casper Sub-C workflow.
    // approverRoles includes 'admin' (held by admin@ga10.com) AND 'super_admin' (held
    // by the default dev login superadmin@ga10.com) — both have beneficiary read+write,
    // so an approver can open the case and act on the FormsTab Approve/Reject buttons
    // and see the global /validations queue. (editor has write but not read, so an
    // editor could only approve via the global /validations queue.)
    approvalRequired: true,
    approverRoles: ['admin', 'super_admin'],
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
      // Outcome measurement (Sub-project D): bound to overall_case_risk indicator via RISK_LEVEL scale.
      {
        name: 'risk',
        type: 'select',
        label: 'Case risk level',
        required: false,
        options: [
          { value: 'none',     label: 'None'     },
          { value: 'low',      label: 'Low'      },
          { value: 'medium',   label: 'Medium'   },
          { value: 'high',     label: 'High'     },
          { value: 'critical', label: 'Critical' },
        ],
      },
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

async function seedForms(): Promise<void> {
  for (const form of SAMPLE_FORMS) {
    await prisma.form_definition.upsert({
      where: { id: form.id },
      update: {
        fields: form.fields as InputJsonValue[],
        approvalRequired: form.approvalRequired ?? false,
        approverRoles: form.approverRoles ? (form.approverRoles as InputJsonValue) : undefined,
        updatedAt: Date.now(),
      },
      create: {
        id: form.id,
        slug: form.slug,
        name: form.name,
        description: form.description,
        fields: form.fields as InputJsonValue[],
        status: 'active',
        approvalRequired: form.approvalRequired ?? false,
        approverRoles: form.approverRoles ? (form.approverRoles as InputJsonValue) : undefined,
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
  { key: 'ai.form-builder-nl',  tier: 3, defaultEnabled: true,  visibility: 'disabled-message', description: 'NL field generator in Form Builder' },
  { key: 'ai.anonymizer',       tier: 3, defaultEnabled: false, visibility: 'disabled-message', description: 'AI-powered anonymizer on beneficiary records' },
  { key: 'ai.mcp-runtime',      tier: 3, defaultEnabled: false, visibility: 'disabled-message', description: 'Runtime MCP server (SSE endpoint active)' },
  { key: 'ai.databrowser',      tier: 3, defaultEnabled: false, visibility: 'hidden',           description: 'DataBrowser AI: NL filter, smart columns, summary, anomaly markers' },
] as const;

async function seedAiCapabilities(): Promise<void> {
  for (const cap of AI_CAPABILITIES) {
    await prisma.ai_capability.upsert({
      where: { key: cap.key },
      update: { tier: cap.tier, defaultEnabled: cap.defaultEnabled, visibility: cap.visibility, description: cap.description },
      create: { key: cap.key, tier: cap.tier, defaultEnabled: cap.defaultEnabled, visibility: cap.visibility, description: cap.description },
    });
  }
}

async function main(): Promise<void> {
  if (process.argv.includes('--beneficiary-only')) {
    // Skipped: the 100-portal-beneficiary path uses the original seedBeneficiaries
    // function which lives in git history. Re-introduce if needed.
    console.log('  ⚠ --beneficiary-only: no-op in the slim orchestrator; use db:seed + a dedicated script.');
    return;
  }

  if (process.argv.includes('--offices-only')) {
    await seedOffices();
    return;
  }

  if (process.argv.includes('--alerts-only')) {
    await seedAlerts();
    return;
  }

  if (process.argv.includes('--reports-only')) {
    await seedReportSettings();
    await seedReportTemplates();
    return;
  }

  if (process.argv.includes('--form-engine-only')) {
    await seedFormEngine();
    return;
  }

  // ─── Core (this file) ─────────────────────────────────────────────────────
  await seedAdminUser();
  await seedAdminRoleAndMapping();
  await seedConsent();
  await seedHQOffice();
  await seedOffices();
  await seedCasbinPolicies();
  await seedDms();
  await seedForms();
  await seedAiCapabilities();

  // ─── Per-domain seeders (one file per bounded context) ─────────────────────
  // Each is idempotent and ordered by FK dependencies.
  await seedSystemViews(prisma);
  await seedUsersRoles();
  await seedPortalCatalogs();
  await seedPortalContent();
  await seedBeneficiaryCatalogs();
  await seedUserPrefs();
  await seedConsentAcceptances();
  await seedInbox();
  await seedBugReports();
  await seedDashboards();
  await seedAnonymizerPresets();
  await seedDemoData();
  await seedCompleteDemoData();
  await seedOrgModel();
  await seedDemoCatalogs();
  await seedMultiLevelCatalogs();
  await seedFormEngine();
  await seedFormEngineRuntime();
  await seedReportSettings();
  await seedReportTemplates();
  await seedGeneratedReports();
  await seedLibrary();
  await seedAlerts();
  await seedAiSettings();
  await seedMonitoringLogs();
  await seedAddressBookExtras();
  await seedOutcomes();
  // Casper longitudinal demo: measurements (trends), forms-on-case approval
  // lifecycle, and beneficiary contacts. Depends on the three above.
  await seedCasperDemo();
}

main()
  .catch((e) => {
    // Log the cause so a failed seed (e.g. during deploy) is diagnosable
    // instead of exiting silently.
    console.error('[seed] failed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
