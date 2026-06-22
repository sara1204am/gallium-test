// Casper longitudinal demo seed.
//
// Fills the three gaps the faker demo seed (seed-beneficiary.ts + seed-outcomes.ts)
// left open versus the imported legacy dataset, so `pnpm db:reset` produces a
// complete, code-only demo (no binary snapshot needed):
//
//   1. measurement              — longitudinal series per beneficiary × indicator,
//                                  with a realistic trend that respects scale polarity
//                                  (PROF/LIKERT improve upward, RISK improves downward).
//                                  Powers the Outcomes tab, the 11 Insights reports and
//                                  the case-management dashboard widgets.
//   2. beneficiary_form_assignment + form_response
//                                — feedback-survey forms-on-case spread across the
//                                  Sub-C approval lifecycle (draft / pending_approval /
//                                  approved / rejected) so the FormsTab + /validations UX
//                                  has live data.
//   3. beneficiary_contact      — 1–3 contacts per beneficiary.
//
// Idempotent: every block deletes its own seed rows (scoped to the
// `seed-beneficiary-%` cohort / the feedback-survey form) before re-inserting,
// so re-running never duplicates. Depends on seedDemoData (beneficiaries),
// seedForms (form_definition) and seedOutcomes (indicators/scales/options) having
// run first — it is invoked from seed.ts main() right after seedOutcomes().

import { faker } from '@faker-js/faker';
import { ADMIN_USER_ID, PrismaClient, type InputJsonValue } from './seed-shared';

const prisma = new PrismaClient();

const SEED_BENEFICIARY_PREFIX = 'seed-beneficiary-';
const FEEDBACK_FORM_ID = 'seed-form-feedback-000000000000000';
const DAY_MS = 86_400_000;

// Core indicators measured for EVERY beneficiary so the key dashboard charts are
// dense; each beneficiary additionally gets a random handful of the rest.
const CORE_INDICATOR_CODES = [
  'overall_case_risk', // RISK_LEVEL — also drives beneficiary.riskLevelCt
  'parental_confidence',
  'knowledge_skills_gained',
  'satisfaction_usefulness',
  'family_housing',
  'family_safety',
  'parent_change_motivation',
  'child_communication',
  'child_emotional_regulation',
] as const;

type IndicatorRow = { id: string; code: string; scaleId: string; scaleCode: string };
type OptionRow = { code: string; rank: number };

// ─── Trend builder ──────────────────────────────────────────────────────────

// Produce `points` scale-option codes forming a gentle trend from a worse baseline
// toward a better outcome, respecting the scale's polarity. Returns the chosen
// option (code + rank) for each timepoint.
function buildTrend(scaleCode: string, options: OptionRow[], points: number): OptionRow[] {
  const ranks = options.map((o) => o.rank);
  const minR = Math.min(...ranks);
  const maxR = Math.max(...ranks);
  const mid = Math.round((minR + maxR) / 2);
  // Every ordinal scale we seed improves with a higher rank EXCEPT RISK_LEVEL,
  // where a lower rank (less risk) is the better outcome.
  const improvesUpward = scaleCode !== 'RISK_LEVEL';

  let startRank: number;
  let endRank: number;
  if (improvesUpward) {
    startRank = faker.number.int({ min: minR, max: mid });
    endRank = faker.number.int({ min: startRank, max: maxR });
  } else {
    startRank = faker.number.int({ min: mid, max: maxR });
    endRank = faker.number.int({ min: minR, max: startRank });
  }

  const series: OptionRow[] = [];
  for (let i = 0; i < points; i++) {
    const t = points === 1 ? 1 : i / (points - 1);
    let r = startRank + (endRank - startRank) * t;
    r += faker.number.float({ min: -0.4, max: 0.4 }); // jitter
    r = Math.max(minR, Math.min(maxR, Math.round(r)));
    // Map the rank back to the closest real option.
    const opt = options.reduce(
      (best, o) => (Math.abs(o.rank - r) < Math.abs(best.rank - r) ? o : best),
      options[0]!,
    );
    series.push(opt);
  }
  return series;
}

// ─── 1. Measurements ──────────────────────────────────────────────────────────

export async function seedMeasurementsDemo(): Promise<void> {
  const beneficiaries = await prisma.beneficiary.findMany({
    where: { id: { startsWith: SEED_BENEFICIARY_PREFIX } },
    select: { id: true, officeId: true },
    orderBy: { id: 'asc' },
  });
  if (beneficiaries.length === 0) {
    console.log('  • seedMeasurementsDemo skipped (no seed beneficiaries found)');
    return;
  }

  // Indicators + their scale code, and the non-NA ordered options per scale.
  const indicatorsRaw = await prisma.indicator.findMany({
    where: { softDelete: false },
    select: { id: true, code: true, scaleId: true, scale: { select: { code: true } } },
  });
  const indicators: IndicatorRow[] = indicatorsRaw.map((i) => ({
    id: i.id,
    code: i.code,
    scaleId: i.scaleId,
    scaleCode: i.scale.code,
  }));
  const byCode = new Map(indicators.map((i) => [i.code, i]));

  const optionRows = await prisma.scale_option.findMany({
    where: { softDelete: false, isNA: false, rank: { not: null } },
    select: { scaleId: true, code: true, rank: true },
    orderBy: { rank: 'asc' },
  });
  const optionsByScale = new Map<string, OptionRow[]>();
  for (const o of optionRows) {
    const list = optionsByScale.get(o.scaleId) ?? [];
    list.push({ code: o.code, rank: o.rank as number });
    optionsByScale.set(o.scaleId, list);
  }

  // Idempotency: drop every measurement belonging to the seed cohort, then rebuild.
  await prisma.measurement.deleteMany({
    where: { beneficiaryId: { startsWith: SEED_BENEFICIARY_PREFIX } },
  });

  faker.seed(20260621);

  const coreIndicators = CORE_INDICATOR_CODES.map((c) => byCode.get(c)).filter(
    (i): i is IndicatorRow => Boolean(i),
  );
  const extraPool = indicators.filter((i) => !CORE_INDICATOR_CODES.includes(i.code as never));

  type MeasurementCreate = {
    indicatorId: string;
    beneficiaryId: string;
    officeId: string | null;
    scaleId: string;
    valueNum: number;
    valueCode: string;
    measuredOn: Date;
    sourceFieldName: string;
    sourceFormDefinitionId: string;
    updatedAt: number;
  };

  const rows: MeasurementCreate[] = [];
  // riskLevelCt is the latest overall_case_risk value per beneficiary.
  const latestRiskByBeneficiary = new Map<string, string>();

  for (const b of beneficiaries) {
    const extras = faker.helpers.arrayElements(extraPool, { min: 3, max: 6 });
    const chosen = [...coreIndicators, ...extras];

    for (const ind of chosen) {
      const options = optionsByScale.get(ind.scaleId);
      if (!options || options.length === 0) continue;

      const points = faker.number.int({ min: 4, max: 6 });
      const intervalDays = faker.number.int({ min: 40, max: 60 });
      const trend = buildTrend(ind.scaleCode, options, points);

      trend.forEach((opt, i) => {
        // Oldest point first; newest near today.
        const daysAgo = (points - 1 - i) * intervalDays + faker.number.int({ min: 0, max: 10 });
        const measuredOn = new Date(Date.now() - daysAgo * DAY_MS);
        rows.push({
          indicatorId: ind.id,
          beneficiaryId: b.id,
          officeId: b.officeId,
          scaleId: ind.scaleId,
          valueNum: opt.rank,
          valueCode: opt.code,
          measuredOn,
          sourceFieldName: ind.code,
          sourceFormDefinitionId: 'seed-demo',
          updatedAt: Date.now(),
        });
        if (ind.code === 'overall_case_risk' && i === trend.length - 1) {
          latestRiskByBeneficiary.set(b.id, opt.code);
        }
      });
    }
  }

  await prisma.measurement.createMany({ data: rows });
  console.log(
    `  ✓ measurements (${rows.length}) across ${beneficiaries.length} beneficiaries with longitudinal trends`,
  );

  // Denormalize the latest risk onto the beneficiary for the risk dashboards.
  for (const [beneficiaryId, riskCode] of latestRiskByBeneficiary) {
    await prisma.beneficiary.update({
      where: { id: beneficiaryId },
      data: { riskLevelCt: riskCode, updatedAt: Date.now() },
    });
  }
  console.log(`  ✓ beneficiary.riskLevelCt updated for ${latestRiskByBeneficiary.size} beneficiaries`);
}

// ─── 2. Forms-on-case (Sub-C approval lifecycle) ───────────────────────────────

type LifecycleSpec = {
  formStatus: 'draft' | 'pending_approval' | 'approved' | 'rejected';
  status: string; // assignment status
  responseStatus: string; // form_response.status
  approved: boolean;
  rejected: boolean;
};

const LIFECYCLE: LifecycleSpec[] = [
  { formStatus: 'approved', status: 'completed', responseStatus: 'submitted', approved: true, rejected: false },
  { formStatus: 'pending_approval', status: 'submitted', responseStatus: 'submitted', approved: false, rejected: false },
  { formStatus: 'rejected', status: 'submitted', responseStatus: 'submitted', approved: false, rejected: true },
  { formStatus: 'draft', status: 'pending', responseStatus: 'draft', approved: false, rejected: false },
];

const RISK_CODES = ['none', 'low', 'medium', 'high', 'critical'] as const;

export async function seedFormsOnCaseDemo(): Promise<void> {
  const form = await prisma.form_definition.findUnique({
    where: { id: FEEDBACK_FORM_ID },
    select: { id: true },
  });
  if (!form) {
    console.log('  • seedFormsOnCaseDemo skipped (feedback-survey form not found)');
    return;
  }
  const beneficiaries = await prisma.beneficiary.findMany({
    where: { id: { startsWith: SEED_BENEFICIARY_PREFIX } },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  if (beneficiaries.length === 0) {
    console.log('  • seedFormsOnCaseDemo skipped (no seed beneficiaries found)');
    return;
  }

  // Idempotency: clear this form's assignments + responses for the seed cohort.
  await prisma.beneficiary_form_assignment.deleteMany({
    where: { formDefinitionId: FEEDBACK_FORM_ID, beneficiaryId: { startsWith: SEED_BENEFICIARY_PREFIX } },
  });
  await prisma.form_response.deleteMany({
    where: {
      formDefinitionId: FEEDBACK_FORM_ID,
      recordModel: 'beneficiary',
      recordId: { startsWith: SEED_BENEFICIARY_PREFIX },
    },
  });

  faker.seed(20260622);

  let assignments = 0;
  for (const b of beneficiaries) {
    // 2–4 forms-on-case per beneficiary, drawn from the lifecycle specs.
    const specs = faker.helpers.arrayElements(LIFECYCLE, { min: 2, max: 4 });
    for (const spec of specs) {
      const assignedAt = faker.date.recent({ days: 120 });
      const isDraft = spec.formStatus === 'draft';
      const decidedAt = spec.approved || spec.rejected ? faker.date.recent({ days: 20 }) : null;

      const values: InputJsonValue = {
        overall_rating: String(faker.number.int({ min: 2, max: 5 })),
        hours_per_week: faker.number.int({ min: 1, max: 20 }),
        started_on: faker.date.past({ years: 1 }).toISOString().slice(0, 10),
        comment: faker.lorem.sentence(),
        contact_back: faker.datatype.boolean(),
        risk: faker.helpers.arrayElement(RISK_CODES),
      };

      const response = await prisma.form_response.create({
        data: {
          formDefinitionId: FEEDBACK_FORM_ID,
          userId: ADMIN_USER_ID,
          values,
          submittedAt: assignedAt,
          recordId: b.id,
          recordModel: 'beneficiary',
          schemaVersion: 1,
          status: spec.responseStatus,
        },
        select: { id: true },
      });

      await prisma.beneficiary_form_assignment.create({
        data: {
          beneficiaryId: b.id,
          formDefinitionId: FEEDBACK_FORM_ID,
          assignedAt,
          assignedBy: ADMIN_USER_ID,
          dueAt: new Date(assignedAt.getTime() + 14 * DAY_MS),
          completedAt: isDraft ? null : assignedAt,
          status: spec.status,
          formStatus: spec.formStatus,
          approvalRequired: true,
          // Both 'admin' (admin@ga10.com) and 'super_admin' (default dev login
          // superadmin@ga10.com) can approve, so the /validations queue is populated
          // for the documented dev login.
          approverRoles: ['admin', 'super_admin'] as InputJsonValue,
          approvedBy: spec.approved || spec.rejected ? ADMIN_USER_ID : null,
          approvedAt: decidedAt,
          rejectionReason: spec.rejected ? 'Inconsistent risk rating — please review and resubmit.' : null,
          note: `Linked response ${response.id}`,
        },
      });
      assignments++;
    }
  }
  console.log(
    `  ✓ forms-on-case: ${assignments} feedback-survey assignments + responses (draft/pending/approved/rejected)`,
  );
}

// ─── 3. Beneficiary contacts ───────────────────────────────────────────────────

const RELATIONSHIPS = ['mother', 'father', 'guardian', 'grandparent', 'sibling', 'aunt_uncle'] as const;

export async function seedBeneficiaryContacts(): Promise<void> {
  const beneficiaries = await prisma.beneficiary.findMany({
    where: { id: { startsWith: SEED_BENEFICIARY_PREFIX } },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  if (beneficiaries.length === 0) {
    console.log('  • seedBeneficiaryContacts skipped (no seed beneficiaries found)');
    return;
  }

  await prisma.beneficiary_contact.deleteMany({
    where: { beneficiaryId: { startsWith: SEED_BENEFICIARY_PREFIX } },
  });

  faker.seed(20260623);

  const rows: {
    beneficiaryId: string;
    firstName: string;
    lastName: string;
    relationship: string;
    primaryContact: boolean;
    phone: string;
    email: string;
    notes: string | null;
    createdBy: string;
  }[] = [];

  for (const b of beneficiaries) {
    const count = faker.number.int({ min: 1, max: 3 });
    const rels = faker.helpers.arrayElements(RELATIONSHIPS, count);
    rels.forEach((relationship, idx) => {
      const firstName = faker.person.firstName();
      const lastName = faker.person.lastName();
      rows.push({
        beneficiaryId: b.id,
        firstName,
        lastName,
        relationship,
        primaryContact: idx === 0,
        phone: faker.phone.number(),
        email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}@example.org`,
        notes: faker.datatype.boolean(0.4) ? faker.lorem.sentence() : null,
        createdBy: ADMIN_USER_ID,
      });
    });
  }

  await prisma.beneficiary_contact.createMany({ data: rows });
  console.log(`  ✓ beneficiary_contact (${rows.length}) across ${beneficiaries.length} beneficiaries`);
}

// ─── Orchestrator ──────────────────────────────────────────────────────────────

export async function seedCasperDemo(): Promise<void> {
  await seedBeneficiaryContacts();
  await seedFormsOnCaseDemo();
  await seedMeasurementsDemo();
}
