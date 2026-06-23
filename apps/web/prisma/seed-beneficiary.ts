// Beneficiary domain: catalogs (gender/grade/city/marital/education/country),
// 25 demo beneficiaries + regional offices + skills/education catalogs + 50 rich
// address-book contacts + 5 demo notifications, plus the org model (centers,
// services, activities, pathway, donations). Drives /beneficiaries + /admin
// dashboards.

import { faker } from '@faker-js/faker';
import bcrypt from 'bcryptjs';
import { ADMIN_USER_ID, HQ_OFFICE_ID, type InputJsonValue, type Prisma, PrismaClient } from './seed-shared';

const prisma = new PrismaClient();

// ─── Beneficiary catalogs (gender / grade / city / marital / education / country) ──
// Drive the beneficiary form's dropdown/radio fields. Item codes match the values
// stored in `beneficiary.*Ct` (so existing rows resolve to labels); CITY/COUNTRY
// re-align the seed data (see seedBeneficiaries).
const BENEFICIARY_CATALOGS: Array<{
  id: string;
  code: string;
  name: string;
  description: string;
  items: Array<{ code: string; en: string; es: string; id?: string }>;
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
  {
    id: 'seed-cat-case-type',
    code: 'CASE_TYPE',
    name: 'Case type',
    description: 'Beneficiary case type.',
    items: [
      { code: 'standard_services', en: 'Standard services', es: 'Servicios estándar' },
      { code: 'foster_care', en: 'Foster care', es: 'Acogida familiar' },
      { code: 'family_support', en: 'Family support', es: 'Apoyo familiar' },
      { code: 'adoption', en: 'Adoption', es: 'Adopción' },
      { code: 'residential', en: 'Residential', es: 'Residencial' },
      { code: 'crisis_intervention', en: 'Crisis intervention', es: 'Intervención en crisis' },
    ],
  },
  {
    id: 'seed-cat-enrollment-reason',
    code: 'ENROLLMENT_REASON',
    name: 'Enrollment reason',
    description: 'Reason a beneficiary was enrolled in a center.',
    items: [
      { code: 'new_referral', en: 'New referral', es: 'Nueva derivación' },
      { code: 're_enrollment', en: 'Re-enrollment', es: 'Reinscripción' },
      { code: 'transfer', en: 'Transfer', es: 'Traslado' },
      { code: 'other', en: 'Other', es: 'Otro' },
    ],
  },
  {
    id: 'seed-cat-closure-reason',
    code: 'CLOSURE_REASON',
    name: 'Closure reason',
    description: 'Reason an enrollment or case was closed.',
    items: [
      { code: 'goal_achieved', en: 'Goal achieved', es: 'Objetivo cumplido' },
      { code: 'relocated', en: 'Relocated', es: 'Reubicado' },
      { code: 'withdrew', en: 'Withdrew', es: 'Abandonó' },
      { code: 'aged_out', en: 'Aged out', es: 'Superó la edad' },
      { code: 'other', en: 'Other', es: 'Otro' },
    ],
  },
  {
    id: 'seed-cat-contact-relationship',
    code: 'CONTACT_RELATIONSHIP',
    name: 'Contact relationship',
    description: 'Relationship of a contact to the beneficiary.',
    items: [
      { code: 'mother', en: 'Mother', es: 'Madre' },
      { code: 'father', en: 'Father', es: 'Padre' },
      { code: 'guardian', en: 'Guardian', es: 'Tutor/a' },
      // explicit ids: auto-formula truncates both grandmother/grandfather to same 34-char id
      { id: 'seed-ci-contact_rel-grandmother000', code: 'grandmother', en: 'Grandmother', es: 'Abuela' },
      { id: 'seed-ci-contact_rel-grandfather000', code: 'grandfather', en: 'Grandfather', es: 'Abuelo' },
      { code: 'sibling', en: 'Sibling', es: 'Hermano/a' },
      // explicit ids: auto-formula truncates both other_relative/other to same 34-char id
      { id: 'seed-ci-contact_rel-other_relative', code: 'other_relative', en: 'Other relative', es: 'Otro familiar' },
      { code: 'teacher', en: 'Teacher', es: 'Docente' },
      { code: 'doctor', en: 'Doctor', es: 'Médico/a' },
      { code: 'social_worker', en: 'Social worker', es: 'Trabajador/a social' },
      { code: 'other', en: 'Other', es: 'Otro' },
    ],
  },
  {
    id: 'seed-cat-delivery-mode',
    code: 'DELIVERY_MODE',
    name: 'Delivery mode',
    description: 'Delivery mode of a logged activity.',
    items: [
      { code: 'on_site', en: 'On site', es: 'Presencial' },
      { code: 'home_visit', en: 'Home visit', es: 'Visita domiciliaria' },
      { code: 'kindergarten', en: 'Kindergarten', es: 'Jardín de infancia' },
      { code: 'school', en: 'School', es: 'Escuela' },
      { code: 'medical', en: 'Medical centre', es: 'Centro médico' },
      { code: 'phone', en: 'Phone', es: 'Teléfono' },
      { code: 'online', en: 'Online', es: 'En línea' },
    ],
  },
  {
    // Outcome measurement (Sub-project D) — risk level catalog.
    // Codes mirror RISK_LEVEL scale option codes so riskLevelCt resolves to labels.
    id: 'seed-cat-risk-level-0000000000000',
    code: 'RISK_LEVEL',
    name: 'Risk level',
    description: 'Beneficiary case risk level (Casper Sub-project D).',
    items: [
      { code: 'none',     en: 'None',     es: 'Ninguno' },
      { code: 'low',      en: 'Low',      es: 'Bajo'    },
      { code: 'medium',   en: 'Medium',   es: 'Medio'   },
      { code: 'high',     en: 'High',     es: 'Alto'    },
      { code: 'critical', en: 'Critical', es: 'Crítico' },
    ],
  },
];

export async function seedBeneficiaryCatalogs(): Promise<void> {
  for (const cat of BENEFICIARY_CATALOGS) {
    await prisma.catalog.upsert({
      where: { id: cat.id },
      update: { code: cat.code, name: cat.name, description: cat.description, updatedAt: Date.now() },
      create: {
        id: cat.id, code: cat.code, name: cat.name, description: cat.description,
        scope: 'global', feEditable: false, updatedAt: Date.now(),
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
          id: opt.id ?? `seed-ci-${cat.code}-${opt.code}`.padEnd(34, '0').slice(0, 34),
          catalogId: cat.id, code: opt.code, label: opt.en, labelTranslations,
          sortOrder: i, active: true, updatedAt: Date.now(),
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

// Demo data: 2 regional offices (NORTH/SOUTH) + 25 beneficiaries + SKILLS/EDUCATION
// catalogs. The 9 prototype + multi-level catalogs live in seed-catalogs.ts.
export async function seedDemoData(): Promise<void> {
  // Clean up any pre-refactor beneficiaries (id format `seed-beneficiary-NN-00000000000000`,
  // 14 trailing zeros). The new format uses 15 zeros — it must be unique so the
  // upsert below can't accidentally update the stale rows.
  await prisma.beneficiary.deleteMany({
    where: { id: { startsWith: 'seed-beneficiary-' }, NOT: { id: { endsWith: '000000000000000' } } },
  });

  const regionaNorth = await prisma.office.upsert({
    where: { id: 'seed-office-north-00000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-office-north-00000000000000',
      name: 'Regional Office - North', code: 'NORTH',
      officeDependencyId: HQ_OFFICE_ID, status: true, updatedAt: Date.now(),
    },
  });

  const regionaSouth = await prisma.office.upsert({
    where: { id: 'seed-office-south-00000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-office-south-00000000000000',
      name: 'Regional Office - South', code: 'SOUTH',
      officeDependencyId: HQ_OFFICE_ID, status: true, updatedAt: Date.now(),
    },
  });

  // Deterministic faker stream so re-runs produce identical data (idempotency).
  faker.seed(20260618);

  const firstNames = [
    'Sofia', 'Maria', 'Juan', 'Carlos', 'Angela', 'Luis', 'Rosa', 'Miguel', 'Isabel', 'Diego',
    'Ana', 'Pedro', 'Carmen', 'Rafael', 'Elena', 'Jorge', 'Lucia', 'David', 'Patricia', 'Francisco',
    'Gabriela', 'Alberto', 'Magdalena', 'Ricardo', 'Veronica',
  ];
  const lastNames = [
    'Garcia', 'Rodriguez', 'Martinez', 'Hernandez', 'Lopez', 'Gonzalez', 'Perez', 'Sanchez',
    'Ramirez', 'Torres', 'Rivera', 'Cruz', 'Morales', 'Gutierrez', 'Ortiz', 'Jimenez',
  ];
  const cities = beneCatalogCodes('CITY');
  const countryCodes = beneCatalogCodes('COUNTRY');
  const genders = beneCatalogCodes('GENDER');
  const gradeLevels = beneCatalogCodes('GRADE_LEVEL');
  const maritalStatuses = beneCatalogCodes('MARITAL_STATUS');
  const educationLevels = beneCatalogCodes('EDUCATION_LEVEL');
  const teachers = [
    'Prof. Lourdes Vega', 'Prof. Enrique Solis', 'Prof. Claudia Rojas',
    'Prof. Andres Paredes', 'Prof. Beatriz Luna', 'Prof. Hugo Miranda',
    'Prof. Diana Fuentes', 'Prof. Raul Santana', 'Prof. Monica Delgado',
    'Prof. Oscar Leiva', 'Prof. Ximena Navarro', 'Prof. Fernando Rios',
    'Prof. Patricia Araya', 'Prof. Gustavo Mendez', 'Prof. Rosa Villegas',
  ];
  const hobbies = [
    'reading', 'soccer', 'drawing', 'chess', 'basketball', 'music',
    'swimming', 'dance', 'coding', 'gardening', 'photography', 'cycling',
    'cooking', 'hiking', 'painting', 'theater', 'robotics', 'languages',
  ];
  const spokenLangs = ['Spanish', 'English', 'French', 'Portuguese', 'Italian', 'German', 'Catalan'];
  const riskLevels = ['low', 'medium', 'high'];
  const programs = ['tutoring', 'mentorship', 'scholarship', 'vocational', 'sports', 'arts'];
  const locales = ['en', 'es', 'fr', 'de', 'it', 'pt', 'ar'];
  const timezones = [
    'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'America/Toronto',
    'Europe/London', 'Europe/Madrid', 'Europe/Paris', 'Europe/Berlin',
    'America/Sao_Paulo', 'Africa/Lagos', 'Asia/Dubai',
  ];
  const occupations = [
    'Student', 'Teacher', 'Engineer', 'Doctor', 'Nurse', 'Farmer', 'Merchant',
    'Driver', 'Cook', 'Artisan', 'Social Worker', 'Unemployed', 'Retired',
  ];
  const beneficiaryTags = [
    'priority', 'scholarship', 'needs-follow-up', 'medical', 'new-intake',
    'mentorship', 'at-risk', 'graduating', 'transport', 'esl', 'volunteer-family',
  ];

  // Shared password hash for all demo beneficiaries (login as student01@…).
  const SAMPLE_PASSWORD_HASH = await bcrypt.hash('sample', 12);

  for (let i = 0; i < 25; i++) {
    const num = String(i + 1).padStart(2, '0');
    const firstName = firstNames[i % firstNames.length]!;
    const lastName = lastNames[i % lastNames.length]!;
    const id = `seed-beneficiary-${num}-000000000000000`;
    const city = cities[i % cities.length]!;
    const country = faker.helpers.arrayElement(countryCodes);
    const officeId = i % 2 === 0 ? regionaNorth.id : regionaSouth.id;

    const isActive = faker.datatype.boolean(0.85);
    const createdAt = faker.date.recent({ days: 730, refDate: new Date() });

    // Every column is populated for every row — no `chance()` gates. Phone, address,
    // and a few optional portal fields are always set (using safe placeholders or
    // a 5% "unknown" rate to keep the data looking realistic without leaving
    // nulls in the table).
    const hasPhone = faker.datatype.boolean(0.92);
    const hasLastLogin = faker.datatype.boolean(0.7);
    const hasNotes = faker.datatype.boolean(0.85);

    // Case columns for the beneficiaries list table. Pick the risk level once so
    // `riskLevelCt` and `objectField.riskLevel` always agree (every riskLevels
    // value — low/medium/high — is a real RISK_LEVEL catalog code).
    const riskLevel = faker.helpers.arrayElement(riskLevels);
    const caseType = faker.helpers.arrayElement(beneCatalogCodes('CASE_TYPE'));

    const create = {
      id,
      firstName,
      lastName,
      email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}@ga10.com`,
      username: `${firstName.toLowerCase()}.${lastName.toLowerCase()}${num}`,
      // Shared password "sample" for all 25 demo beneficiaries (bcrypt-hashed
      // once outside the loop). passwordChangedAt=null so the watermark never
      // invalidates legitimate sessions issued under this password.
      password: SAMPLE_PASSWORD_HASH,
      // Portal v2 auth fields (all populated)
      emailVerified: true,
      emailVerifiedAt: faker.date.recent({ days: 365, refDate: new Date() }),
      sessionVersion: faker.number.int({ min: 0, max: 3 }),
      passwordChangedAt: null,
      lastLoginAt: hasLastLogin
        ? faker.date.recent({ days: 30, refDate: new Date() })
        : faker.date.recent({ days: 60, refDate: new Date() }),
      failedLoginCount: faker.datatype.boolean(0.1)
        ? faker.number.int({ min: 1, max: 3 })
        : 0,
      onboardingCompletedAt: faker.date.recent({ days: 300, refDate: new Date() }),
      phone: hasPhone ? faker.phone.number() : 'unknown',
      preferredLanguage: faker.helpers.arrayElement(locales),
      timezone: faker.helpers.arrayElement(timezones),
      occupation: faker.helpers.arrayElement(occupations),
      maritalStatusCt: faker.helpers.arrayElement(maritalStatuses),
      educationLevelCt: faker.helpers.arrayElement(educationLevels),
      addressStreet: faker.location.streetAddress(),
      addressCity: faker.location.city(),
      addressState: faker.location.state(),
      addressPostalCode: faker.location.zipCode(),
      addressCountryCt: country,
      // Existing core fields
      genderCt: faker.helpers.arrayElement(genders),
      gradeLevel: faker.helpers.arrayElement(gradeLevels),
      cityCt: city,
      teacherCt: faker.helpers.arrayElement(teachers),
      // Case columns shown in the beneficiaries list table (caseCode/caseType/
      // riskLevelCt/caseStatus). `caseType`/`riskLevelCt` use real catalog codes
      // so the table's lookups resolve; `riskLevelCt` mirrors objectField.riskLevel.
      caseCode: `CASE-${String(i + 1).padStart(4, '0')}`,
      caseType,
      riskLevelCt: riskLevel,
      caseStatus: 'open',
      birthDate: faker.date.birthdate({ min: 16, max: 45, mode: 'age' }),
      photo: `https://i.pravatar.cc/150?u=student${num}`,
      objectField: {
        hobbies: faker.helpers.arrayElements(hobbies, { min: 1, max: 4 }),
        languages: faker.helpers.arrayElements(spokenLangs, { min: 1, max: 3 }),
        program: faker.helpers.arrayElement(programs),
        riskLevel,
        score: faker.number.int({ min: 0, max: 100 }),
        attendanceRate: faker.number.int({ min: 50, max: 100 }),
        sessionsCompleted: faker.number.int({ min: 0, max: 48 }),
        notes: hasNotes
          ? `Case notes for ${firstName} ${lastName}: ${faker.lorem.sentence()}`
          : `No active case notes for ${firstName} ${lastName}.`,
      } as InputJsonValue,
      status: isActive ? 'active' : 'inactive',
      softDelete: false,
      officeId,
      // Always populate at least one tag so the redesigned Tags column is never
      // empty (otherwise the user sees a misleading "no tags" filter state).
      tags: faker.helpers.arrayElements(beneficiaryTags, { min: 1, max: 3 }),
      createdAt,
      lastSyncedAt: faker.date.recent({ days: 30, refDate: new Date() }),
      updatedAt: Date.now(),
    };
    await prisma.beneficiary.upsert({
      where: { id },
      // Re-sync every randomized column on re-run (faker is deterministic per
      // role, so values are stable).
      update: { ...create, updatedAt: Date.now() },
      create,
    });
  }
  console.log(`  ✓ Seeded 25 demo beneficiaries — login with any of them using password "sample" (e.g. sofia.garcia01 / sample)`);

  // Demo catalogs: Skills, Education levels.
  const skillsCatalog = await prisma.catalog.upsert({
    where: { id: 'seed-catalog-skills-0000000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-catalog-skills-0000000000000000', code: 'SKILLS',
      name: 'Professional Skills', description: 'Catalog of professional skills',
      officeId: HQ_OFFICE_ID, updatedAt: Date.now(),
    },
  });

  const educationCatalog = await prisma.catalog.upsert({
    where: { id: 'seed-catalog-education-00000000000000' },
    update: { updatedAt: Date.now() },
    create: {
      id: 'seed-catalog-education-00000000000000', code: 'EDUCATION',
      name: 'Education Levels', description: 'Academic education levels',
      officeId: HQ_OFFICE_ID, updatedAt: Date.now(),
    },
  });

  const skills = ['Communication', 'Leadership', 'Problem Solving', 'Time Management', 'Teamwork'];
  for (let i = 0; i < skills.length; i++) {
    await prisma.catalog_item.upsert({
      where: { id: `seed-item-skill-${i}-00000000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-skill-${i}-00000000000000000`,
        catalogId: skillsCatalog.id, code: `SKILL_${i + 1}`, label: skills[i]!,
        sortOrder: i, updatedAt: Date.now(),
      },
    });
  }

  const levels = ['Primary', 'Secondary', 'High School', 'Vocational', 'University'];
  for (let i = 0; i < levels.length; i++) {
    await prisma.catalog_item.upsert({
      where: { id: `seed-item-education-${i}-00000000000000` },
      update: { updatedAt: Date.now() },
      create: {
        id: `seed-item-education-${i}-00000000000000`,
        catalogId: educationCatalog.id, code: `EDU_${i + 1}`, label: levels[i]!,
        sortOrder: i, updatedAt: Date.now(),
      },
    });
  }
}

// 50 rich address-book contacts (seed-contact-v2-*) + 5 demo notifications.
// NOTE: seed-contact-v2-* rows are wiped by seedMonitoringLogs' deleteMany, so
// they are demo-only and shouldn't be FK-referenced from other domain files.
export async function seedCompleteDemoData(): Promise<void> {
  const now = new Date();
  const past = (d: number) => new Date(now.getTime() - d * 86_400_000);
  const future = (d: number) => new Date(now.getTime() + d * 86_400_000);

  type DemoContact = {
    firstName: string; lastName: string; email: string;
    emails: string[]; phone: string; phones: string[];
    organization: string; jobCt: string; contactTypeCt: string;
    tags: string[]; followUpAt: Date | null; lastContactedAt: Date | null;
    notes: string | null; address: string | null; status: boolean;
    consentGiven: boolean; consentDate: Date | null; languagePref: string | null;
    aiScore: number; accessibilityNotes: string | null;
  };
  const contacts: DemoContact[] = [
    { firstName: 'Ana',        lastName: 'García',      email: 'ana.garcia@techcorp.es',        emails: ['ana.garcia@techcorp.es', 'ana.g@gmail.com'],           phone: '+34 91 123 4567', phones: ['+34 91 123 4567', '+34 600 111 222'], organization: 'TechCorp Solutions',    jobCt: 'CTO',                   contactTypeCt: 'partner',  tags: ['VIP', 'cliente', 'tech'],              followUpAt: past(5),     lastContactedAt: past(12),  notes: 'Clave para la alianza tecnológica. Prefiere reuniones por la mañana.', address: 'Calle Gran Vía 28, Madrid 28013', status: true,  consentGiven: true,  consentDate: past(180), languagePref: 'es', aiScore: 94, accessibilityNotes: null },
    { firstName: 'Carlos',     lastName: 'Mendoza',     email: 'carlos@startupxyz.io',           emails: ['carlos@startupxyz.io'],                                phone: '+34 93 234 5678', phones: ['+34 93 234 5678'],                   organization: 'Startup XYZ',          jobCt: 'CEO & Founder',         contactTypeCt: 'partner',  tags: ['proveedor', 'nuevo'],                  followUpAt: future(7),   lastContactedAt: past(3),   notes: 'Startupero con mucho potencial. Busca inversión serie A.',            address: 'Av. Diagonal 100, Barcelona 08018', status: true,  consentGiven: true,  consentDate: past(90),  languagePref: 'es', aiScore: 78, accessibilityNotes: null },
    { firstName: 'James',      lastName: 'Wilson',      email: 'james.wilson@globaltrade.com',   emails: ['james.wilson@globaltrade.com', 'jwilson@personal.uk'],  phone: '+44 20 7946 0958', phones: ['+44 20 7946 0958', '+44 7911 123456'], organization: 'Global Trade Ltd',    jobCt: 'Director of Operations', contactTypeCt: 'vendor',   tags: ['internacional', 'cliente', 'empresa'],  followUpAt: past(2),     lastContactedAt: past(8),   notes: 'Contacto principal en UK. Reunión pendiente para Q4.',               address: '10 Downing St, London SW1A 2AA', status: true, consentGiven: true, consentDate: past(200), languagePref: 'en', aiScore: 88, accessibilityNotes: null },
    { firstName: 'Liu',        lastName: 'Wei',         email: 'liu.wei@dragoncapital.hk',      emails: ['liu.wei@dragoncapital.hk'],                            phone: '+852 2234 5678', phones: ['+852 2234 5678', '+86 139 0010 0001'], organization: 'Dragon Capital',       jobCt: 'Managing Director',     contactTypeCt: 'investor', tags: ['inversor', 'internacional', 'VIP'],    followUpAt: future(14),  lastContactedAt: past(20),  notes: 'Interesado en proyecto Gamma. Enviar pitch deck antes del 15.',      address: 'One IFC, 1 Harbour View St, HK', status: true, consentGiven: true, consentDate: past(60), languagePref: 'en', aiScore: 91, accessibilityNotes: null },
    { firstName: 'María',      lastName: 'López',       email: 'maria.lopez@consultoria.es',    emails: ['maria.lopez@consultoria.es', 'm.lopez@icloud.com'],    phone: '+34 95 345 6789', phones: ['+34 95 345 6789'],                   organization: 'Consultoría MNO',      jobCt: 'Senior Consultant',     contactTypeCt: 'partner',  tags: ['consultor', 'aliado'],                 followUpAt: future(21),  lastContactedAt: past(5),   notes: 'Especialista en transformación digital. Muy buena recomendadora.',   address: 'Calle Larios 5, Málaga 29005', status: true,  consentGiven: true,  consentDate: past(150), languagePref: 'es', aiScore: 82, accessibilityNotes: null },
    { firstName: 'Priya',      lastName: 'Patel',       email: 'priya.patel@dataflow.io',       emails: ['priya.patel@dataflow.io', 'priya@gmail.com'],          phone: '+1 415 555 0101', phones: ['+1 415 555 0101', '+1 650 555 0202'], organization: 'DataFlow Analytics',   jobCt: 'Head of Data Science',  contactTypeCt: 'vendor',   tags: ['tech', 'nuevo', 'analytics'],          followUpAt: future(3),   lastContactedAt: past(1),   notes: 'PhD en ML. Propuesta de integración de IA para el Q1.',             address: '500 Pine St, San Francisco CA 94108', status: true,  consentGiven: true,  consentDate: past(45), languagePref: 'en', aiScore: 85, accessibilityNotes: null },
    { firstName: 'Roberto',    lastName: 'Fernández',   email: 'r.fernandez@inmobiliariarf.es', emails: ['r.fernandez@inmobiliariarf.es'],                        phone: '+34 91 456 7890', phones: ['+34 91 456 7890', '+34 654 321 987'], organization: 'Inmobiliaria RF',      jobCt: 'Partner',               contactTypeCt: 'investor', tags: ['inversor', 'VIP'],                     followUpAt: past(10),    lastContactedAt: past(30),  notes: 'Inversor inmobiliario. Zona norte de Madrid preferentemente.',        address: 'Paseo de la Castellana 95, Madrid 28046', status: true,  consentGiven: true,  consentDate: past(300), languagePref: 'es', aiScore: 76, accessibilityNotes: null },
    { firstName: 'Sophie',     lastName: 'Martin',      email: 'sophie.martin@francepartner.fr', emails: ['sophie.martin@francepartner.fr', 'sophiemartin@me.com'], phone: '+33 1 42 00 00 00', phones: ['+33 1 42 00 00 00'],             organization: 'France Partner',       jobCt: 'Director Général',      contactTypeCt: 'partner',  tags: ['internacional', 'proveedor'],          followUpAt: future(30),  lastContactedAt: past(45),  notes: 'Contacto en París para la expansión europea.',                       address: '8 Rue de Rivoli, Paris 75004', status: true,  consentGiven: true,  consentDate: past(120), languagePref: 'fr', aiScore: 71, accessibilityNotes: null },
    { firstName: 'Ahmed',      lastName: 'Hassan',      email: 'ahmed.hassan@metrade.ae',       emails: ['ahmed.hassan@metrade.ae', 'ahmed_h@hotmail.com'],      phone: '+971 4 555 0000', phones: ['+971 4 555 0000', '+971 50 100 2000'], organization: 'Middle East Trade',  jobCt: 'CEO',                   contactTypeCt: 'partner',  tags: ['VIP', 'internacional'],               followUpAt: future(10),  lastContactedAt: past(7),   notes: 'Apertura de mercado Oriente Medio. Reunión en Dubai prevista.',      address: 'Dubai International Financial Centre', status: true,  consentGiven: true,  consentDate: past(80), languagePref: 'ar', aiScore: 89, accessibilityNotes: null },
    { firstName: 'Yuki',       lastName: 'Tanaka',      email: 'yuki.tanaka@jptech.co.jp',      emails: ['yuki.tanaka@jptech.co.jp'],                            phone: '+81 3 3456 7890', phones: ['+81 3 3456 7890'],                   organization: 'Japan Tech KK',        jobCt: 'Software Engineer',     contactTypeCt: 'vendor',   tags: ['tech', 'nuevo'],                       followUpAt: null,        lastContactedAt: past(60),  notes: null,                                                                 address: '1-1 Marunouchi, Chiyoda-ku, Tokyo', status: false, consentGiven: false, consentDate: null, languagePref: 'en', aiScore: 55, accessibilityNotes: null },
    { firstName: 'Isabella',   lastName: 'Rossi',       email: 'isabella.rossi@modaitalia.it',  emails: ['isabella.rossi@modaitalia.it', 'isabella@gmail.com'],  phone: '+39 02 1234 5678', phones: ['+39 02 1234 5678', '+39 338 987 6543'], organization: 'Moda Italia SpA',  jobCt: 'Creative Director',     contactTypeCt: 'vendor',   tags: ['cliente', 'proveedor'],               followUpAt: future(15),  lastContactedAt: past(14),  notes: 'Colaboración en línea de producto premium.',                         address: 'Via Montenapoleone 10, Milano 20121', status: true,  consentGiven: true,  consentDate: past(220), languagePref: 'it', aiScore: 73, accessibilityNotes: null },
    { firstName: 'Michael',    lastName: 'Brown',       email: 'michael.brown@techventures.us', emails: ['michael.brown@techventures.us', 'mike.b@outlook.com'],  phone: '+1 212 555 0100', phones: ['+1 212 555 0100', '+1 917 555 0200'], organization: 'Tech Ventures NYC',  jobCt: 'Venture Partner',       contactTypeCt: 'investor', tags: ['inversor', 'VIP', 'internacional'],    followUpAt: past(1),     lastContactedAt: past(2),   notes: 'Interesado en ronda B. Networking en NY la próxima semana.',         address: '350 Fifth Ave, New York NY 10118', status: true,  consentGiven: true,  consentDate: past(110), languagePref: 'en', aiScore: 93, accessibilityNotes: null },
    { firstName: 'Fatima',     lastName: 'Al-Rashidi',  email: 'fatima.alrashidi@kw.gov',       emails: ['fatima.alrashidi@kw.gov'],                             phone: '+965 2234 5678', phones: ['+965 2234 5678'],                    organization: 'Kuwait Ministry',      jobCt: 'Director of Programs',  contactTypeCt: 'client',   tags: ['internacional', 'cliente'],           followUpAt: future(20),  lastContactedAt: past(30),  notes: 'Proyecto de digitalización gubernamental. Requiere NDA firmado.',    address: 'Arabian Gulf Street, Kuwait City', status: true,  consentGiven: true,  consentDate: past(50), languagePref: 'ar', aiScore: 80, accessibilityNotes: 'Documentos en árabe cuando sea posible' },
    { firstName: 'Pedro',      lastName: 'Alves',       email: 'pedro.alves@brasilinv.com.br',  emails: ['pedro.alves@brasilinv.com.br', 'pedroalves@gmail.com'], phone: '+55 11 3456 7890', phones: ['+55 11 3456 7890', '+55 21 9876 5432'], organization: 'Brasil Investimentos', jobCt: 'Director',            contactTypeCt: 'investor', tags: ['inversor', 'internacional', 'aliado'], followUpAt: future(45),  lastContactedAt: past(20),  notes: 'Expansión LATAM. Maneja fondo de €50M.',                             address: 'Av. Paulista 1000, São Paulo SP 01310-100', status: true,  consentGiven: true,  consentDate: past(70), languagePref: 'pt', aiScore: 84, accessibilityNotes: null },
    { firstName: 'Laura',      lastName: 'Müller',      email: 'laura.muller@berlintec.de',     emails: ['laura.muller@berlintec.de', 'lauram@protonmail.com'],  phone: '+49 30 1234 5678', phones: ['+49 30 1234 5678', '+49 171 234 5678'], organization: 'Berlin Tech GmbH',  jobCt: 'Product Manager',       contactTypeCt: 'partner',  tags: ['tech', 'aliado'],                      followUpAt: future(7),   lastContactedAt: past(4),   notes: 'Colaboración en roadmap de producto. Reunión Zoom jueves.',          address: 'Alexanderplatz 1, Berlin 10178', status: true,  consentGiven: true,  consentDate: past(95), languagePref: 'de', aiScore: 79, accessibilityNotes: null },
    { firstName: 'Diego',      lastName: 'Ramírez',     email: 'diego.ramirez@mxconsult.mx',    emails: ['diego.ramirez@mxconsult.mx'],                          phone: '+52 55 5678 9012', phones: ['+52 55 5678 9012'],                organization: 'MX Consulting',        jobCt: 'Managing Partner',      contactTypeCt: 'partner',  tags: ['consultor', 'aliado', 'nuevo'],        followUpAt: past(3),     lastContactedAt: past(9),   notes: 'Especialista en operaciones México-España.',                          address: 'Paseo de la Reforma 250, CDMX 06600', status: true,  consentGiven: true,  consentDate: past(30), languagePref: 'es', aiScore: 77, accessibilityNotes: null },
    { firstName: 'Emma',       lastName: 'Johansson',   email: 'emma.johansson@nordictec.se',   emails: ['emma.johansson@nordictec.se', 'emma.j@icloud.com'],    phone: '+46 8 1234 5678', phones: ['+46 8 1234 5678'],                   organization: 'Nordic TEC AB',        jobCt: 'UX Lead',               contactTypeCt: 'vendor',   tags: ['tech', 'nuevo'],                       followUpAt: future(12),  lastContactedAt: past(6),   notes: 'Referente en diseño de sistemas escandinavos.',                      address: 'Drottninggatan 50, Stockholm 111 21', status: true,  consentGiven: true,  consentDate: past(40), languagePref: 'en', aiScore: 68, accessibilityNotes: null },
    { firstName: 'Hiroshi',    lastName: 'Yamamoto',    email: 'hiroshi.yamamoto@nipponb.jp',   emails: ['hiroshi.yamamoto@nipponb.jp'],                         phone: '+81 6 6789 0123', phones: ['+81 6 6789 0123', '+81 90 1234 5678'], organization: 'Nippon Business',    jobCt: 'General Manager',       contactTypeCt: 'client',   tags: ['cliente', 'internacional'],           followUpAt: past(8),     lastContactedAt: past(25),  notes: 'Cliente desde 2022. Contrato de mantenimiento anual por renovar.',   address: '2-3-3 Marunouchi, Osaka', status: true,  consentGiven: true,  consentDate: past(400), languagePref: 'en', aiScore: 86, accessibilityNotes: null },
    { firstName: 'Valentina',  lastName: 'Moreno',      email: 'valentina.moreno@bog.co',       emails: ['valentina.moreno@bog.co', 'vmoreno@hotmail.com'],      phone: '+57 1 234 5678', phones: ['+57 1 234 5678', '+57 310 987 6543'],  organization: 'Bogotá Org',          jobCt: 'Program Director',      contactTypeCt: 'client',   tags: ['cliente', 'nuevo', 'aliado'],         followUpAt: future(25),  lastContactedAt: past(11),  notes: 'Proyecto de inclusión digital en Latinoamérica.',                    address: 'Carrera 7 # 32-25, Bogotá 110311', status: true,  consentGiven: true,  consentDate: past(55), languagePref: 'es', aiScore: 72, accessibilityNotes: null },
    { firstName: 'Oliver',     lastName: 'Dubois',      email: 'oliver.dubois@parisvc.fr',      emails: ['oliver.dubois@parisvc.fr', 'oliver.d@gmail.com'],      phone: '+33 6 12 34 56 78', phones: ['+33 6 12 34 56 78'],             organization: 'Paris VC',             jobCt: 'Investment Analyst',    contactTypeCt: 'investor', tags: ['inversor', 'internacional'],          followUpAt: past(15),    lastContactedAt: past(15),  notes: 'Fondo francés de €200M. Interés en edtech.',                         address: '55 Rue du Faubourg Saint-Honoré, Paris', status: true,  consentGiven: true,  consentDate: past(130), languagePref: 'fr', aiScore: 83, accessibilityNotes: null },
    { firstName: 'Nadia',      lastName: 'Kovać',       email: 'nadia.kovac@zagreb.hr',         emails: ['nadia.kovac@zagreb.hr'],                               phone: '+385 1 234 5678', phones: ['+385 1 234 5678'],                   organization: 'Zagreb Digital',       jobCt: 'CEO',                   contactTypeCt: 'partner',  tags: ['aliado', 'nuevo'],                     followUpAt: future(18),  lastContactedAt: past(22),  notes: 'Socio emergente en Europa del Este.',                                address: 'Trg Bana Jelačića 1, Zagreb 10000', status: true,  consentGiven: false, consentDate: null, languagePref: 'en', aiScore: 61, accessibilityNotes: null },
    { firstName: 'Samuel',     lastName: 'Okonkwo',     email: 'samuel.okonkwo@lagosbiz.ng',    emails: ['samuel.okonkwo@lagosbiz.ng', 'samuel_o@yahoo.com'],    phone: '+234 1 234 5678', phones: ['+234 1 234 5678', '+234 802 345 6789'], organization: 'Lagos Business Hub', jobCt: 'Co-Founder',            contactTypeCt: 'partner',  tags: ['aliado', 'nuevo', 'internacional'],    followUpAt: future(40),  lastContactedAt: past(35),  notes: 'Hub de emprendimiento en Nigeria. Posible distribución África.',      address: 'Victoria Island, Lagos', status: true,  consentGiven: true,  consentDate: past(25), languagePref: 'en', aiScore: 65, accessibilityNotes: null },
    { firstName: 'Carla',      lastName: 'Bianchi',     email: 'carla.bianchi@romalaw.it',      emails: ['carla.bianchi@romalaw.it'],                            phone: '+39 06 2345 6789', phones: ['+39 06 2345 6789'],                organization: 'Roma Law & Associates', jobCt: 'Senior Attorney',      contactTypeCt: 'vendor',   tags: ['consultor', 'empresa'],               followUpAt: past(20),    lastContactedAt: past(40),  notes: 'Asesoría legal para contratos internacionales.',                      address: 'Piazza Navona 10, Roma 00186', status: false, consentGiven: true, consentDate: past(500), languagePref: 'it', aiScore: 58, accessibilityNotes: null },
    { firstName: 'Ravi',       lastName: 'Krishnamurthy', email: 'ravi.k@bangaloreit.in',     emails: ['ravi.k@bangaloreit.in', 'ravi.k@gmail.com'],            phone: '+91 80 4567 8901', phones: ['+91 80 4567 8901', '+91 98765 43210'], organization: 'Bangalore IT',       jobCt: 'Engineering Manager',   contactTypeCt: 'vendor',   tags: ['tech', 'proveedor'],                   followUpAt: future(5),   lastContactedAt: past(3),   notes: 'Equipo de desarrollo offshore. SLA de 24h.',                         address: 'MG Road, Bengaluru 560001', status: true,  consentGiven: true,  consentDate: past(100), languagePref: 'en', aiScore: 80, accessibilityNotes: null },
    { firstName: 'Anna',       lastName: 'Kowalski',     email: 'anna.kowalski@warsawtech.pl',  emails: ['anna.kowalski@warsawtech.pl'],                         phone: '+48 22 345 6789', phones: ['+48 22 345 6789', '+48 501 234 567'],  organization: 'Warsaw Tech',         jobCt: 'Head of Marketing',     contactTypeCt: 'client',   tags: ['cliente', 'nuevo'],                    followUpAt: future(9),   lastContactedAt: past(7),   notes: 'Cliente potencial para plan enterprise.',                            address: 'ul. Nowy Świat 50, Warszawa 00-363', status: true,  consentGiven: true,  consentDate: past(15), languagePref: 'en', aiScore: 70, accessibilityNotes: null },
    { firstName: 'Fernando',   lastName: 'Silva',        email: 'fernando.silva@lisbon.pt',     emails: ['fernando.silva@lisbon.pt', 'f.silva@sapo.pt'],          phone: '+351 21 345 6789', phones: ['+351 21 345 6789'],                organization: 'Lisbon Partners',      jobCt: 'Business Developer',    contactTypeCt: 'partner',  tags: ['aliado', 'proveedor'],                 followUpAt: null,        lastContactedAt: past(50),  notes: null,                                                                 address: 'Praça do Comércio, Lisboa 1100-148', status: true,  consentGiven: false, consentDate: null, languagePref: 'pt', aiScore: 63, accessibilityNotes: null },
    { firstName: 'Amina',      lastName: 'Diallo',       email: 'amina.diallo@dakar.sn',        emails: ['amina.diallo@dakar.sn'],                               phone: '+221 33 456 7890', phones: ['+221 33 456 7890'],                organization: 'Dakar NGO Alliance',   jobCt: 'Executive Director',    contactTypeCt: 'client',   tags: ['cliente', 'internacional'],           followUpAt: future(60),  lastContactedAt: past(90),  notes: 'ONG activa en educación en África Occidental.',                      address: 'Avenue Cheikh Anta Diop, Dakar', status: false, consentGiven: true, consentDate: past(365), languagePref: 'fr', aiScore: 52, accessibilityNotes: null },
    { firstName: 'Juan Carlos', lastName: 'Vega',        email: 'jc.vega@bogotacorp.co',        emails: ['jc.vega@bogotacorp.co', 'jcvega@gmail.com'],           phone: '+57 4 567 8901', phones: ['+57 4 567 8901', '+57 316 234 5678'],  organization: 'Bogotá Corp',         jobCt: 'VP of Sales',           contactTypeCt: 'client',   tags: ['cliente', 'VIP'],                     followUpAt: past(4),     lastContactedAt: past(4),   notes: 'Gran cuenta enterprise. Renovación de contrato en octubre.',        address: 'Carrera 11 # 93-16, Bogotá', status: true,  consentGiven: true,  consentDate: past(250), languagePref: 'es', aiScore: 87, accessibilityNotes: null },
    { firstName: 'Mei',        lastName: 'Chen',         email: 'mei.chen@shanghaiex.cn',       emails: ['mei.chen@shanghaiex.cn', 'meichen@qq.com'],            phone: '+86 21 6789 0123', phones: ['+86 21 6789 0123', '+86 139 1234 5678'], organization: 'Shanghai Exchange', jobCt: 'Head of Partnerships',  contactTypeCt: 'partner',  tags: ['internacional', 'aliado', 'empresa'],  followUpAt: future(22),  lastContactedAt: past(18),  notes: 'Contacto estratégico para el mercado chino.',                       address: '100 Century Ave, Pudong, Shanghai', status: true,  consentGiven: true,  consentDate: past(75), languagePref: 'en', aiScore: 90, accessibilityNotes: null },
    { firstName: 'Alexandre',  lastName: 'Dupont',       email: 'a.dupont@belgiumvc.be',        emails: ['a.dupont@belgiumvc.be'],                               phone: '+32 2 234 5678', phones: ['+32 2 234 5678', '+32 494 123 456'],   organization: 'Belgium Ventures',    jobCt: 'General Partner',       contactTypeCt: 'investor', tags: ['inversor', 'internacional'],          followUpAt: past(7),     lastContactedAt: past(14),  notes: 'Fondo de €80M. Portfolio en fintech y healthtech.',                  address: 'Avenue Louise 200, Brussels 1050', status: true,  consentGiven: true,  consentDate: past(160), languagePref: 'fr', aiScore: 81, accessibilityNotes: null },
    { firstName: 'Ingrid',     lastName: 'Hansen',       email: 'ingrid.hansen@oslo.no',        emails: ['ingrid.hansen@oslo.no', 'ingrid.h@gmail.com'],          phone: '+47 22 12 34 56', phones: ['+47 22 12 34 56'],                   organization: 'Oslo Innovation',      jobCt: 'Innovation Manager',    contactTypeCt: 'partner',  tags: ['aliado', 'tech'],                      followUpAt: future(33),  lastContactedAt: past(27),  notes: 'Hub de innovación noruego. Co-organización de hackathon.',            address: 'Karl Johans Gate 1, Oslo 0154', status: true,  consentGiven: true,  consentDate: past(85), languagePref: 'en', aiScore: 74, accessibilityNotes: null },
    { firstName: 'Kenji',      lastName: 'Nakamura',     email: 'kenji.nakamura@tokyofin.jp',   emails: ['kenji.nakamura@tokyofin.jp', 'kenji_n@yahoo.co.jp'],   phone: '+81 3 9012 3456', phones: ['+81 3 9012 3456'],                   organization: 'Tokyo Finance',        jobCt: 'CFO',                   contactTypeCt: 'client',   tags: ['cliente', 'VIP', 'internacional'],    followUpAt: past(12),    lastContactedAt: past(12),  notes: 'CFO con decisión de compra. Proyecto de auditoría digital.',         address: '2-1 Nihonbashi, Chuo-ku, Tokyo', status: true,  consentGiven: true,  consentDate: past(190), languagePref: 'en', aiScore: 88, accessibilityNotes: null },
    { firstName: 'Patricia',   lastName: 'Gómez',        email: 'patricia.gomez@madridhub.es',  emails: ['patricia.gomez@madridhub.es', 'p.gomez@gmail.com'],    phone: '+34 91 567 8901', phones: ['+34 91 567 8901', '+34 620 111 333'], organization: 'Madrid Hub',           jobCt: 'Community Manager',     contactTypeCt: 'partner',  tags: ['aliado', 'nuevo'],                     followUpAt: future(8),   lastContactedAt: past(2),   notes: 'Red de contactos muy amplia. Clave para eventos de networking.',      address: 'Calle Fuencarral 18, Madrid 28004', status: true,  consentGiven: true,  consentDate: past(20), languagePref: 'es', aiScore: 67, accessibilityNotes: null },
    { firstName: 'Thomas',     lastName: 'Klein',        email: 'thomas.klein@munich.de',       emails: ['thomas.klein@munich.de'],                              phone: '+49 89 2345 6789', phones: ['+49 89 2345 6789', '+49 170 345 6789'], organization: 'Munich Solutions',  jobCt: 'Solutions Architect',   contactTypeCt: 'vendor',   tags: ['tech', 'proveedor'],                   followUpAt: null,        lastContactedAt: past(75),  notes: null,                                                                 address: 'Marienplatz 1, München 80331', status: false, consentGiven: true, consentDate: past(700), languagePref: 'de', aiScore: 50, accessibilityNotes: null },
    { firstName: 'Elif',       lastName: 'Şahin',        email: 'elif.sahin@istanbulco.tr',     emails: ['elif.sahin@istanbulco.tr', 'elif.s@hotmail.com'],       phone: '+90 212 345 6789', phones: ['+90 212 345 6789', '+90 532 123 4567'], organization: 'Istanbul Co.',      jobCt: 'Managing Director',     contactTypeCt: 'partner',  tags: ['internacional', 'empresa'],           followUpAt: future(16),  lastContactedAt: past(16),  notes: 'Puente entre mercados europeo y turco.',                             address: 'Büyükdere Cad. 100, Şişli, Istanbul', status: true,  consentGiven: true,  consentDate: past(105), languagePref: 'en', aiScore: 76, accessibilityNotes: null },
    { firstName: 'Kwame',      lastName: 'Asante',       email: 'kwame.asante@accra.gh',        emails: ['kwame.asante@accra.gh'],                               phone: '+233 30 234 5678', phones: ['+233 30 234 5678'],                 organization: 'Accra Digital',        jobCt: 'CTO',                   contactTypeCt: 'vendor',   tags: ['tech', 'nuevo', 'internacional'],      followUpAt: future(50),  lastContactedAt: past(100), notes: 'Soluciones tecnológicas para el sector público en Ghana.',           address: 'Independence Avenue, Accra', status: false, consentGiven: false, consentDate: null, languagePref: 'en', aiScore: 48, accessibilityNotes: null },
    { firstName: 'Natalia',    lastName: 'Sokolova',     email: 'natalia.s@warsawlaw.pl',       emails: ['natalia.s@warsawlaw.pl', 'natalia.sokolova@gmail.com'], phone: '+48 12 456 7890', phones: ['+48 12 456 7890'],                   organization: 'Warsaw Law Firm',      jobCt: 'Legal Counsel',         contactTypeCt: 'vendor',   tags: ['consultor', 'empresa'],               followUpAt: past(6),     lastContactedAt: past(20),  notes: 'Especialista en GDPR y protección de datos.',                        address: 'ul. Floriańska 5, Kraków 31-019', status: true,  consentGiven: true,  consentDate: past(140), languagePref: 'en', aiScore: 69, accessibilityNotes: null },
    { firstName: 'Andrés',     lastName: 'Castillo',     email: 'andres.castillo@chile.cl',     emails: ['andres.castillo@chile.cl', 'a.castillo@outlook.com'],  phone: '+56 2 2345 6789', phones: ['+56 2 2345 6789', '+56 9 8765 4321'],  organization: 'Chile Ventures',      jobCt: 'Investor Relations',    contactTypeCt: 'investor', tags: ['inversor', 'aliado', 'nuevo'],         followUpAt: future(28),  lastContactedAt: past(13),  notes: 'Fondo de pensiones chileno con interés en startups europeas.',        address: 'Av. El Bosque Norte 0177, Las Condes, Santiago', status: true,  consentGiven: true,  consentDate: past(35), languagePref: 'es', aiScore: 75, accessibilityNotes: null },
    { firstName: 'Miriam',     lastName: 'Bloch',        email: 'miriam.bloch@telaviv.il',      emails: ['miriam.bloch@telaviv.il', 'miriam.bloch@gmail.com'],    phone: '+972 3 456 7890', phones: ['+972 3 456 7890', '+972 52 234 5678'],  organization: 'Tel Aviv Innovations', jobCt: 'Founder',             contactTypeCt: 'partner',  tags: ['VIP', 'aliado', 'tech'],              followUpAt: past(9),     lastContactedAt: past(9),   notes: 'Ecosistema de startups israelí. Aceleradora top 10 global.',        address: 'Rotschild Blvd 16, Tel Aviv 6688115', status: true,  consentGiven: true,  consentDate: past(55), languagePref: 'en', aiScore: 92, accessibilityNotes: null },
    { firstName: 'Hassan',     lastName: 'Bouali',       email: 'hassan.bouali@casablanca.ma',  emails: ['hassan.bouali@casablanca.ma'],                         phone: '+212 5 22 34 56 78', phones: ['+212 5 22 34 56 78'],          organization: 'Casablanca Trade',     jobCt: 'Export Manager',        contactTypeCt: 'vendor',   tags: ['proveedor', 'internacional'],          followUpAt: future(35),  lastContactedAt: past(55),  notes: 'Proveedor logístico para África del Norte.',                          address: 'Boulevard de la Corniche, Casablanca 20000', status: true,  consentGiven: true,  consentDate: past(170), languagePref: 'fr', aiScore: 62, accessibilityNotes: null },
    { firstName: 'Elena',      lastName: 'Petrova',      email: 'elena.petrova@sofia.bg',       emails: ['elena.petrova@sofia.bg', 'elenapet@abv.bg'],            phone: '+359 2 234 5678', phones: ['+359 2 234 5678'],                   organization: 'Sofia Digital',        jobCt: 'Product Owner',         contactTypeCt: 'client',   tags: ['cliente', 'tech'],                     followUpAt: future(19),  lastContactedAt: past(10),  notes: 'Adopción temprana del módulo de IA.',                                address: 'ul. Vitosha 1, Sofia 1000', status: true,  consentGiven: true,  consentDate: past(60), languagePref: 'en', aiScore: 71, accessibilityNotes: null },
    { firstName: 'Marco',      lastName: 'Ferreira',     email: 'marco.ferreira@portosol.pt',   emails: ['marco.ferreira@portosol.pt', 'mferreira@gmail.com'],   phone: '+351 22 345 6789', phones: ['+351 22 345 6789'],                organization: 'Porto Solutions',      jobCt: 'Sales Director',        contactTypeCt: 'client',   tags: ['cliente', 'proveedor'],               followUpAt: past(18),    lastContactedAt: past(28),  notes: 'Gran cliente B2B. Facturación anual €120K.',                          address: 'Rua das Flores 100, Porto 4050-262', status: true,  consentGiven: true,  consentDate: past(280), languagePref: 'pt', aiScore: 83, accessibilityNotes: null },
    { firstName: 'Arjun',      lastName: 'Mehta',        email: 'arjun.mehta@mumbaivc.in',      emails: ['arjun.mehta@mumbaivc.in', 'arjunm@gmail.com'],         phone: '+91 22 6789 0123', phones: ['+91 22 6789 0123', '+91 99876 54321'], organization: 'Mumbai Ventures',    jobCt: 'Principal',             contactTypeCt: 'investor', tags: ['inversor', 'internacional', 'nuevo'],  followUpAt: future(11),  lastContactedAt: past(5),   notes: 'Venture de India con foco en EdTech y HealthTech.',                   address: 'Bandra Kurla Complex, Mumbai 400051', status: true,  consentGiven: true,  consentDate: past(22), languagePref: 'en', aiScore: 85, accessibilityNotes: null },
    { firstName: 'Cecilia',    lastName: 'Lindqvist',    email: 'c.lindqvist@malmotec.se',      emails: ['c.lindqvist@malmotec.se'],                             phone: '+46 40 234 5678', phones: ['+46 40 234 5678', '+46 73 234 5678'],  organization: 'Malmö TEC',           jobCt: 'Head of Design',        contactTypeCt: 'vendor',   tags: ['tech', 'aliado'],                      followUpAt: null,        lastContactedAt: past(42),  notes: null,                                                                 address: 'Stortorget 1, Malmö 211 34', status: true,  consentGiven: true,  consentDate: past(88), languagePref: 'en', aiScore: 64, accessibilityNotes: null },
    { firstName: 'Omar',       lastName: 'Al-Farsi',     email: 'omar.alfarsi@oman.om',         emails: ['omar.alfarsi@oman.om'],                                phone: '+968 2456 7890', phones: ['+968 2456 7890', '+968 9876 5432'],    organization: 'Oman Digital',         jobCt: 'CIO',                   contactTypeCt: 'client',   tags: ['cliente', 'internacional', 'empresa'], followUpAt: future(26),  lastContactedAt: past(32),  notes: 'Transformación digital del gobierno de Omán.',                       address: 'Ruwi High Street, Muscat 100', status: true,  consentGiven: true,  consentDate: past(48), languagePref: 'ar', aiScore: 78, accessibilityNotes: 'Preferencia por videollamadas en lugar de presencial' },
    { firstName: 'Sofía',      lastName: 'Vargas',       email: 'sofia.vargas@buenosaires.ar',  emails: ['sofia.vargas@buenosaires.ar', 'sofia.v@outlook.com'],  phone: '+54 11 5678 9012', phones: ['+54 11 5678 9012'],                organization: 'Buenos Aires Digital', jobCt: 'Digital Transformation Lead', contactTypeCt: 'client', tags: ['cliente', 'nuevo'],              followUpAt: past(14),    lastContactedAt: past(14),  notes: 'Piloto de digitalización en sector público argentino.',              address: 'Av. Corrientes 1500, Buenos Aires C1042', status: true,  consentGiven: true,  consentDate: past(18), languagePref: 'es', aiScore: 73, accessibilityNotes: null },
    { firstName: 'Jan',        lastName: 'De Vries',     email: 'jan.devries@amsterdam.nl',     emails: ['jan.devries@amsterdam.nl', 'jan.devries@gmail.com'],   phone: '+31 20 234 5678', phones: ['+31 20 234 5678'],                   organization: 'Amsterdam Tech',       jobCt: 'CEO',                   contactTypeCt: 'partner',  tags: ['aliado', 'empresa'],                   followUpAt: future(6),   lastContactedAt: past(3),   notes: 'Ecosistema tecnológico de Países Bajos. Muy bien conectado.',          address: 'Dam Square 1, Amsterdam 1012', status: true,  consentGiven: true,  consentDate: past(65), languagePref: 'en', aiScore: 81, accessibilityNotes: null },
    { firstName: 'Aiko',       lastName: 'Fujimoto',     email: 'aiko.fujimoto@kyoto.jp',       emails: ['aiko.fujimoto@kyoto.jp'],                              phone: '+81 75 234 5678', phones: ['+81 75 234 5678'],                   organization: 'Kyoto Culture Lab',    jobCt: 'Research Director',     contactTypeCt: 'partner',  tags: ['internacional', 'aliado'],            followUpAt: future(90),  lastContactedAt: past(180), notes: 'Lab de investigación cultural. Proyecto de digitalización de patrimonio.', address: 'Higashiyama-ku, Kyoto 605-0862', status: false, consentGiven: true, consentDate: past(900), languagePref: 'en', aiScore: 44, accessibilityNotes: null },
    { firstName: 'Beatriz',    lastName: 'Santos',       email: 'beatriz.santos@recife.br',     emails: ['beatriz.santos@recife.br', 'beatriz_s@gmail.com'],     phone: '+55 81 3456 7890', phones: ['+55 81 3456 7890'],                organization: 'Recife TechHub',       jobCt: 'Director de Innovación', contactTypeCt: 'partner', tags: ['aliado', 'nuevo', 'tech'],           followUpAt: future(38),  lastContactedAt: past(24),  notes: 'Hub de innovación del Nordeste brasileño.',                          address: 'Marco Zero, Recife PE 50030-230', status: true,  consentGiven: true,  consentDate: past(28), languagePref: 'pt', aiScore: 69, accessibilityNotes: null },
    { firstName: 'Viktor',     lastName: 'Novák',        email: 'viktor.novak@prague.cz',       emails: ['viktor.novak@prague.cz', 'vnovak@gmail.com'],          phone: '+420 2 1234 5678', phones: ['+420 2 1234 5678'],                organization: 'Prague Ventures',      jobCt: 'Investment Director',   contactTypeCt: 'investor', tags: ['inversor', 'internacional'],          followUpAt: past(11),    lastContactedAt: past(11),  notes: 'Fondo checo de €40M. Especializado en SaaS y deep tech.',           address: 'Václavské náměstí 1, Prague 110 00', status: true,  consentGiven: true,  consentDate: past(143), languagePref: 'en', aiScore: 79, accessibilityNotes: null },
  ];

  for (let i = 0; i < contacts.length; i++) {
    const c = contacts[i]!;
    const id = `seed-contact-v2-${String(i).padStart(2, '0')}-000000000000000000`;
    await prisma.address_book.upsert({
      where: { id },
      update: {
        email: c.email, emails: c.emails as InputJsonValue, phone: c.phone, phones: c.phones as InputJsonValue,
        organization: c.organization, contactTypeCt: c.contactTypeCt, jobCt: c.jobCt,
        tags: c.tags as InputJsonValue, followUpAt: c.followUpAt, lastContactedAt: c.lastContactedAt,
        notes: c.notes, address: c.address, status: c.status,
        consentGiven: c.consentGiven, consentDate: c.consentDate, languagePref: c.languagePref,
        aiScore: c.aiScore, accessibilityNotes: c.accessibilityNotes,
      },
      create: {
        id, firstName: c.firstName, lastName: c.lastName,
        email: c.email, emails: c.emails as InputJsonValue, phone: c.phone, phones: c.phones as InputJsonValue,
        organization: c.organization, contactTypeCt: c.contactTypeCt, jobCt: c.jobCt,
        tags: c.tags as InputJsonValue, followUpAt: c.followUpAt, lastContactedAt: c.lastContactedAt,
        notes: c.notes, address: c.address, status: c.status,
        consentGiven: c.consentGiven, consentDate: c.consentDate, languagePref: c.languagePref,
        aiScore: c.aiScore, accessibilityNotes: c.accessibilityNotes,
        officeId: HQ_OFFICE_ID, createdBy: ADMIN_USER_ID,
      },
    });
  }

  // 5 demo notifications for the admin user.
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
        type: 1, read: false,
      },
    });
  }
}

// ─── Org model: centers, services, activities, pathway, donations ──────────
// Tier 1 coverage extension: drives /admin/centers + /admin/services +
// /admin/activities + /admin/pathways + /admin/donations. All FKs look up
// real beneficiaries at runtime (instead of hard-coded `seed-beneficiary-NN`
// ids, which would race with seedCompleteDemoData's 14-zero vs 15-zero id
// formats).
export async function seedOrgModel(): Promise<void> {
  const centers = [
    { id: 'seed-center-tutoring-0000000000000', code: 'TUTORING',   name: 'Tutoring Center',   description: 'Academic tutoring for youth and adults.',         icon: 'pi pi-book',          color: '#4f46e5' },
    { id: 'seed-center-mentorship-00000000',   code: 'MENTORSHIP', name: 'Mentorship Center', description: 'Long-term one-to-one mentor pairing.',             icon: 'pi pi-users',         color: '#0f766e' },
    { id: 'seed-center-scholarship-00000000',  code: 'SCHOLARSHIP',name: 'Scholarship Center',description: 'Scholarship funding and renewal support.',         icon: 'pi pi-star',          color: '#b45309' },
  ];
  for (const c of centers) {
    await prisma.center.upsert({
      where: { id: c.id },
      update: { name: c.name, description: c.description, icon: c.icon, color: c.color, updatedAt: 10 },
      create: { id: c.id, code: c.code, name: c.name, description: c.description, icon: c.icon, color: c.color, updatedAt: 10 },
    });
  }

  const services = [
    { id: 'seed-svc-academic-tutor-0000000000', code: 'AC_TUTOR',    name: 'Academic tutoring',    description: 'Weekly group + 1:1 sessions in core subjects.' },
    { id: 'seed-svc-mentor-pair-000000000000', code: 'MENTOR_PAIR', name: 'Mentor pairing',       description: 'Quarterly match with vetted volunteer mentors.' },
    { id: 'seed-svc-scholarship-0000000000000',code: 'SCHOLARSHIP', name: 'Scholarship fund',     description: 'Need-based scholarship processing and renewal.' },
    { id: 'seed-svc-vocational-00000000000000',code: 'VOCATIONAL',  name: 'Vocational training',  description: 'Trade-skills bootcamps: cooking, sewing, IT.' },
    { id: 'seed-svc-arts-program-000000000000',code: 'ARTS_PROG',   name: 'Arts program',         description: 'Music, theater and visual arts workshops.' },
  ];
  for (const s of services) {
    await prisma.service.upsert({
      where: { id: s.id },
      update: { name: s.name, description: s.description, updatedAt: 10 },
      create: { id: s.id, code: s.code, name: s.name, description: s.description, updatedAt: 10 },
    });
  }

  const activities = [
    { id: 'seed-act-weekly-tutor-000000000000',code: 'WK_TUTOR',   name: 'Weekly tutoring',   description: 'Two 60-min sessions per week.' },
    { id: 'seed-act-mentor-meet-0000000000000',code: 'MENTOR_MT',  name: 'Mentor meeting',    description: 'Bi-weekly 1:1 mentor + mentee meeting.' },
    { id: 'seed-act-renewal-0000000000000000', code: 'SCHOL_REN',  name: 'Scholarship renewal', description: 'Annual paperwork + transcript collection.' },
    { id: 'seed-act-career-day-00000000000000',code: 'CAREER_DAY', name: 'Career day',        description: 'Half-day career exploration event.' },
  ];
  for (const a of activities) {
    await prisma.activity.upsert({
      where: { id: a.id },
      update: { name: a.name, description: a.description, updatedAt: 10 },
      create: { id: a.id, code: a.code, name: a.name, description: a.description, updatedAt: 10 },
    });
  }

  const centerServicePairs: Array<{ centerId: string; serviceId: string; sortOrder: number }> = [
    { centerId: 'seed-center-tutoring-0000000000000', serviceId: 'seed-svc-academic-tutor-0000000000', sortOrder: 10 },
    { centerId: 'seed-center-tutoring-0000000000000', serviceId: 'seed-svc-vocational-00000000000000', sortOrder: 20 },
    { centerId: 'seed-center-mentorship-00000000',   serviceId: 'seed-svc-mentor-pair-000000000000', sortOrder: 10 },
    { centerId: 'seed-center-mentorship-00000000',   serviceId: 'seed-svc-arts-program-000000000000', sortOrder: 20 },
    { centerId: 'seed-center-scholarship-00000000',  serviceId: 'seed-svc-scholarship-0000000000000', sortOrder: 10 },
  ];
  for (let i = 0; i < centerServicePairs.length; i++) {
    const p = centerServicePairs[i]!;
    const id = `seed-cs-${i.toString().padStart(2, '0')}-0000000000000000000000`.slice(0, 50);
    await prisma.center_service.upsert({
      where: { id },
      update: { sortOrder: p.sortOrder, status: true, updatedAt: 10 },
      create: { id, centerId: p.centerId, serviceId: p.serviceId, sortOrder: p.sortOrder, status: true, updatedAt: 10 },
    });
  }

  const serviceActivityPairs: Array<{ serviceId: string; activityId: string; sortOrder: number }> = [
    { serviceId: 'seed-svc-academic-tutor-0000000000', activityId: 'seed-act-weekly-tutor-000000000000', sortOrder: 10 },
    { serviceId: 'seed-svc-mentor-pair-000000000000', activityId: 'seed-act-mentor-meet-0000000000000', sortOrder: 10 },
    { serviceId: 'seed-svc-scholarship-0000000000000',activityId: 'seed-act-renewal-0000000000000000', sortOrder: 10 },
    { serviceId: 'seed-svc-vocational-00000000000000',activityId: 'seed-act-career-day-00000000000000', sortOrder: 10 },
  ];
  for (let i = 0; i < serviceActivityPairs.length; i++) {
    const p = serviceActivityPairs[i]!;
    const id = `seed-sa-${i.toString().padStart(2, '0')}-0000000000000000000000`.slice(0, 50);
    await prisma.service_activity.upsert({
      where: { id },
      update: { sortOrder: p.sortOrder, status: true, updatedAt: 10 },
      create: { id, serviceId: p.serviceId, activityId: p.activityId, sortOrder: p.sortOrder, status: true, updatedAt: 10 },
    });
  }

  const officeIds = [HQ_OFFICE_ID, 'seed-office-north-00000000000000', 'seed-office-south-00000000000000'];
  let ocIdx = 0;
  for (const officeId of officeIds) {
    for (let i = 0; i < centers.length; i++) {
      const c = centers[i]!;
      const id = `seed-oc-${ocIdx.toString().padStart(2, '0')}-0000000000000000000000`.slice(0, 50);
      ocIdx += 1;
      await prisma.office_center.upsert({
        where: { id },
        update: { sortOrder: (i + 1) * 10, status: true, updatedAt: 10 },
        create: { id, centerId: c.id, officeId, sortOrder: (i + 1) * 10, status: true, updatedAt: 10 },
      });
    }
  }

  for (let i = 0; i < centers.length; i++) {
    const c = centers[i]!;
    const id = `seed-crd-${i.toString().padStart(2, '0')}-0000000000000000000000`.slice(0, 50);
    await prisma.center_required_doc.upsert({
      where: { id },
      update: { sortOrder: 10, status: true, updatedAt: 10 },
      create: { id, centerId: c.id, dmsDefId: 'seed-dmsdef-general-0000000000000', sortOrder: 10, status: true, updatedAt: 10 },
    });
  }

  for (let i = 0; i < services.length; i++) {
    const s = services[i]!;
    const id = `seed-srd-${i.toString().padStart(2, '0')}-0000000000000000000000`.slice(0, 50);
    await prisma.service_required_doc.upsert({
      where: { id },
      update: { sortOrder: 10, status: true, updatedAt: 10 },
      create: { id, serviceId: s.id, dmsDefId: 'seed-dmsdef-general-0000000000000', sortOrder: 10, status: true, updatedAt: 10 },
    });
  }

  // Look up the first 6 real beneficiaries so enrollments / engagements /
  // donations resolve to whatever seedDemoData / seedCompleteDemoData produced.
  const realBeneficiaries = await prisma.beneficiary.findMany({
    select: { id: true }, take: 6, orderBy: { id: 'asc' },
  });
  if (realBeneficiaries.length === 0) {
    console.log('  ⚠ skip seedOrgModel beneficiary sub-entities (no beneficiaries in DB)');
    return;
  }

  for (let i = 0; i < realBeneficiaries.length; i++) {
    const num = (i + 1).toString().padStart(2, '0');
    const beneficiaryId = realBeneficiaries[i]!.id;
    const centerId = centers[i % centers.length]!.id;
    const id = `seed-enroll-${num}-00000000000000000000000000`.slice(0, 50);
    await prisma.center_enrollment.upsert({
      where: { id },
      update: { status: 'open', notes: 'Auto-seeded enrollment.', updatedAt: 10 },
      create: {
        id, beneficiaryId, centerId, status: 'open', enrolledBy: ADMIN_USER_ID,
        notes: 'Auto-seeded enrollment for demo.', updatedAt: 10,
      },
    });
    const noteId = `seed-enroll-note-${num}-00000000000000000000000`.slice(0, 50);
    await prisma.enrollment_note.upsert({
      where: { id: noteId },
      update: { body: 'Initial intake complete; assigned primary caseworker.' },
      create: { id: noteId, enrollmentId: id, body: 'Initial intake complete; assigned primary caseworker.', createdBy: ADMIN_USER_ID },
    });
  }

  // Logged hours: 1–2 activity events per demo beneficiary (previously only the
  // first beneficiary got events, which left every other Hours tab empty). Each
  // event also gets an activity_event_specialist join row marking its creator —
  // the same shape the app writes via activity-event.service.ts.
  //
  // The creator/specialist rotates across real staff users (superadmin included)
  // so the global /log-hours page — which lists the CURRENT user's events
  // (specialist OR createdBy, see activity-event.service.ts) — shows a healthy set
  // for the documented dev login (superadmin@ga10.com), not just admin.
  //
  // Deterministic (index-derived values + stable ids) and idempotent: we clear the
  // prior seeded rows (old single-beneficiary format included) then recreate.
  await prisma.activity_event_specialist.deleteMany({ where: { id: { startsWith: 'seed-evtsp-' } } });
  await prisma.activity_event.deleteMany({ where: { id: { startsWith: 'seed-evt-' } } });

  // Build the specialist pool from staff users that actually exist (avoids FK
  // errors), preserving order so superadmin leads the rotation.
  const specialistCandidates = ['seed-ur-super_admin', 'seed-ur-admin', 'seed-ur-editor', 'seed-ur-auditor', ADMIN_USER_ID];
  const existingStaff = await prisma.user.findMany({
    where: { id: { in: specialistCandidates } }, select: { id: true },
  });
  const specialistPool = specialistCandidates.filter((id) => existingStaff.some((u) => u.id === id));
  const pool = specialistPool.length > 0 ? specialistPool : [ADMIN_USER_ID];

  const allDemoBeneficiaries = await prisma.beneficiary.findMany({
    where: { id: { startsWith: 'seed-beneficiary-' } },
    select: { id: true }, orderBy: { id: 'asc' },
  });
  const HOUR_VALUES = [0.5, 1, 1.5, 2, 2.5, 3];
  const DAY_MS = 86_400_000;
  for (let b = 0; b < allDemoBeneficiaries.length; b++) {
    const beneficiaryId = allDemoBeneficiaries[b]!.id;
    const eventCount = 1 + (b % 2); // 1 or 2 events per beneficiary
    for (let k = 0; k < eventCount; k++) {
      const seq = b * 2 + k; // unique sequence per (beneficiary, k)
      const activity = activities[seq % activities.length]!;
      const center = centers[seq % centers.length]!;
      const service = services[seq % services.length]!;
      const specialistId = pool[seq % pool.length]!;
      const evtId = `seed-evt-${b.toString().padStart(2, '0')}-${k}-0000000000000000000000`.slice(0, 50);
      await prisma.activity_event.create({
        data: {
          id: evtId, beneficiaryId, activityId: activity.id,
          centerId: center.id, serviceId: service.id,
          hours: HOUR_VALUES[seq % HOUR_VALUES.length]!,
          hoursKind: k % 2 === 0 ? 'direct' : 'indirect',
          notes: 'Auto-seeded session.',
          eventDate: new Date(Date.now() - ((seq % 30) + 1) * DAY_MS),
          createdBy: specialistId,
        },
      });
      const spId = `seed-evtsp-${b.toString().padStart(2, '0')}-${k}-000000000000000000`.slice(0, 50);
      await prisma.activity_event_specialist.create({
        data: { id: spId, activityEventId: evtId, userId: specialistId, isCreator: true },
      });
    }
  }

  const pathwayId = 'seed-pathway-youth-dev-00000000000000';
  await prisma.pathway.upsert({
    where: { id: pathwayId },
    update: { name: 'Youth Development Pathway', description: 'Long-term engagement combining tutoring + mentorship.', updatedAt: 10 },
    create: {
      id: pathwayId, code: 'YOUTH_DEV', name: 'Youth Development Pathway',
      description: 'Long-term engagement combining tutoring + mentorship.', updatedAt: 10,
    },
  });
  for (let i = 0; i < Math.min(3, realBeneficiaries.length); i++) {
    const num = (i + 1).toString().padStart(2, '0');
    const id = `seed-eng-${num}-00000000000000000000000000000`.slice(0, 50);
    await prisma.engagement.upsert({
      where: { id },
      update: { engagementStatus: 'open' },
      create: {
        id, beneficiaryId: realBeneficiaries[i]!.id, pathwayId,
        engagementStatus: 'open', subscribedBy: ADMIN_USER_ID,
        notes: 'Auto-seeded pathway engagement.',
      },
    });
  }

  const items = [
    { id: 'seed-ditem-rice-bag-000000000000000', code: 'RICE_BAG', name: 'Rice bag (5kg)', categoryCt: 'food',     unitCt: 'piece' },
    { id: 'seed-ditem-cash-0000000000000000000', code: 'CASH_USD', name: 'Cash donation',   categoryCt: 'monetary', unitCt: 'USD'   },
    { id: 'seed-ditem-school-kit-00000000000000',code: 'SCHL_KIT', name: 'School kit',      categoryCt: 'supplies', unitCt: 'piece' },
    { id: 'seed-ditem-coffee-kg-0000000000000000',code: 'COFFEE',  name: 'Coffee (kg)',     categoryCt: 'food',     unitCt: 'kg'    },
  ];
  for (const it of items) {
    await prisma.donation_item.upsert({
      where: { id: it.id },
      update: { name: it.name, categoryCt: it.categoryCt, unitCt: it.unitCt, updatedAt: 10 },
      create: { id: it.id, code: it.code, name: it.name, categoryCt: it.categoryCt, unitCt: it.unitCt, updatedAt: 10 },
    });
  }

  for (let i = 0; i < 5; i++) {
    const num = (i + 1).toString().padStart(2, '0');
    const donationId = `seed-donation-${num}-00000000000000000000`.slice(0, 50);
    const item = items[i % items.length]!;
    const beneficiaryId = realBeneficiaries[i % realBeneficiaries.length]!.id;
    await prisma.donation.upsert({
      where: { id: donationId },
      update: { notes: 'Auto-seeded donation.' },
      create: {
        id: donationId, beneficiaryId,
        donatedAt: new Date(Date.now() - (i + 1) * 30 * 86_400_000),
        notes: 'Auto-seeded donation.', createdBy: ADMIN_USER_ID,
      },
    });
    const lineId = `seed-dline-${num}-0000000000000000000000`.slice(0, 50);
    await prisma.donation_line.upsert({
      where: { id: lineId },
      update: { quantity: 1 + i },
      create: { id: lineId, donationId, donationItemId: item.id, quantity: 1 + i },
    });
  }
}

// Avoid the unused-import warning when no Prisma.X type is referenced.
type _PrismaSample = Prisma.donationCreateManyInput;
