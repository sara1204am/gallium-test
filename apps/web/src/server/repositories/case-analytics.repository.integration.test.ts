import { describe, it, expect } from 'vitest';
import type { Prisma, PrismaClient } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './case-analytics.repository';

// case-analytics.repository is read-only office-scoped aggregation (Prisma groupBy +
// raw Prisma.sql with date_trunc). It types its first arg as PrismaClient; inside
// withRollback we hold a TransactionClient, so we cast — $queryRaw works on a tx.
//
// All assertions scope to ONE freshly-seeded office so the shared (Casper-seeded)
// test DB can't pollute counts: we pass `officeIds: [office.id]`.

const now = () => Date.now();
type Tx = Prisma.TransactionClient;

const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

async function seedOffice(tx: Tx, code: string) {
  return tx.office.create({ data: { code, name: `Office ${code}`, updatedAt: now() } });
}

async function seedBeneficiary(
  tx: Tx,
  officeId: string,
  over: Partial<{ caseStatus: string; caseArchivedAt: Date | null; createdAt: Date; softDelete: boolean; genderCt: string; birthDate: Date }> = {},
) {
  return tx.beneficiary.create({
    data: {
      firstName: 'Ca',
      lastName: `B${Math.random().toString(36).slice(2, 6)}`,
      officeId,
      caseStatus: over.caseStatus ?? 'open',
      caseArchivedAt: over.caseArchivedAt ?? null,
      softDelete: over.softDelete ?? false,
      ...(over.createdAt ? { createdAt: over.createdAt } : {}),
      ...(over.genderCt ? { genderCt: over.genderCt } : {}),
      ...(over.birthDate ? { birthDate: over.birthDate } : {}),
      updatedAt: now(),
    },
  });
}

async function seedCenterWithService(tx: Tx, prefix: string, serviceName: string) {
  const center = await tx.center.create({ data: { code: `${prefix}-c`, name: `Center ${prefix}`, updatedAt: now() } });
  const service = await tx.service.create({ data: { code: `${prefix}-s`, name: serviceName, updatedAt: now() } });
  await tx.center_service.create({ data: { centerId: center.id, serviceId: service.id, updatedAt: now() } });
  return { center, service };
}

async function seedEnrollment(
  tx: Tx,
  beneficiaryId: string,
  centerId: string,
  over: Partial<{ status: string; enrolledAt: Date; closedAt: Date | null }> = {},
) {
  return tx.center_enrollment.create({
    data: {
      beneficiaryId,
      centerId,
      status: over.status ?? 'open',
      enrolledAt: over.enrolledAt ?? new Date(),
      closedAt: over.closedAt ?? null,
      updatedAt: now(),
    },
  });
}

async function seedActivityEvent(tx: Tx, beneficiaryId: string, activityId: string, hours: number, eventDate: Date) {
  return tx.activity_event.create({
    data: { beneficiaryId, activityId, hours, eventDate, updatedAt: now() },
  });
}

async function seedFormAssignment(
  tx: Tx,
  beneficiaryId: string,
  formDefinitionId: string,
  over: Partial<{ formStatus: string; assignedAt: Date; approvedAt: Date | null }> = {},
) {
  return tx.beneficiary_form_assignment.create({
    data: {
      beneficiaryId,
      formDefinitionId,
      ...(over.formStatus ? { formStatus: over.formStatus } : {}),
      ...(over.assignedAt ? { assignedAt: over.assignedAt } : {}),
      approvedAt: over.approvedAt ?? null,
    },
  });
}

describeIntegration('case-analytics.repository (integration)', () => {
  // ── Prisma-groupBy aggregates ─────────────────────────────────────────────
  it('caseStatusCounts / activeCaseCount / casesPerOffice over a scoped office', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const office = await seedOffice(tx, 'ca-st');
      await seedBeneficiary(tx, office.id, { caseStatus: 'open' });
      await seedBeneficiary(tx, office.id, { caseStatus: 'open' });
      await seedBeneficiary(tx, office.id, { caseStatus: 'closed' });
      await seedBeneficiary(tx, office.id, { caseStatus: 'open', caseArchivedAt: new Date() }); // archived → not active
      await seedBeneficiary(tx, office.id, { caseStatus: 'open', softDelete: true }); // excluded

      const counts = await repo.caseStatusCounts(tx, { officeIds: [office.id] });
      const map = Object.fromEntries(counts.map((c) => [c.caseStatus, c.count]));
      expect(map['open']).toBe(3); // 2 plain + 1 archived; softDeleted excluded
      expect(map['closed']).toBe(1);

      // open AND caseArchivedAt null → 2
      expect(await repo.activeCaseCount(tx, { officeIds: [office.id] })).toBe(2);

      const perOffice = await repo.casesPerOffice(tx, { officeIds: [office.id] });
      expect(perOffice).toEqual([{ officeId: office.id, count: 4 }]); // all non-deleted in this office

      // Empty scope ([]) returns nothing.
      expect(await repo.activeCaseCount(tx, { officeIds: [] })).toBe(0);
    });
  });

  it('activeEnrollmentBeneficiaryCount counts distinct beneficiaries with an open enrollment', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const office = await seedOffice(tx, 'ca-en');
      const { center } = await seedCenterWithService(tx, 'ca-en', 'Tutoring');
      const b1 = await seedBeneficiary(tx, office.id);
      const b2 = await seedBeneficiary(tx, office.id);

      await seedEnrollment(tx, b1.id, center.id, { status: 'open' });
      await seedEnrollment(tx, b1.id, center.id, { status: 'open' }); // 2nd open for same benef → still distinct=1
      await seedEnrollment(tx, b2.id, center.id, { status: 'closed' }); // closed → ignored

      expect(await repo.activeEnrollmentBeneficiaryCount(tx, { officeIds: [office.id] })).toBe(1);
    });
  });

  it('enrollmentsByService (raw SQL multi-hop join) groups open enrollments by service name', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const office = await seedOffice(tx, 'ca-sv');
      const { center, service } = await seedCenterWithService(tx, 'ca-sv', 'CounselingUniq');
      const b1 = await seedBeneficiary(tx, office.id);
      const b2 = await seedBeneficiary(tx, office.id);
      await seedEnrollment(tx, b1.id, center.id, { status: 'open' });
      await seedEnrollment(tx, b2.id, center.id, { status: 'open' });

      const rows = await repo.enrollmentsByService(tx, { officeIds: [office.id] });
      const row = rows.find((r) => r.serviceName === 'CounselingUniq');
      expect(row).toBeDefined();
      expect(row!.count).toBe(2);
      void service;
    });
  });

  // ── Form-assignment aggregates ────────────────────────────────────────────
  it('formsPendingValidationCount / formStatusBreakdown scoped via beneficiary office', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const office = await seedOffice(tx, 'ca-fs');
      const benef = await seedBeneficiary(tx, office.id);
      const form = await tx.form_definition.create({ data: { slug: 'ca-fs-form', name: 'F', fields: [], updatedAt: now() } });

      await seedFormAssignment(tx, benef.id, form.id, { formStatus: 'pending_approval' });
      await seedFormAssignment(tx, benef.id, form.id, { formStatus: 'pending_approval' });
      await seedFormAssignment(tx, benef.id, form.id, { formStatus: 'approved', approvedAt: new Date() });

      expect(await repo.formsPendingValidationCount(tx, { officeIds: [office.id] })).toBe(2);

      const breakdown = await repo.formStatusBreakdown(tx, { officeIds: [office.id] });
      const map = Object.fromEntries(breakdown.map((r) => [r.formStatus, r.count]));
      expect(map['pending_approval']).toBe(2);
      expect(map['approved']).toBe(1);
    });
  });

  it('formsFinalizedThisWeek / avgDaysToFinalize from approved assignments', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const office = await seedOffice(tx, 'ca-fin');
      const benef = await seedBeneficiary(tx, office.id);
      const form = await tx.form_definition.create({ data: { slug: 'ca-fin-form', name: 'F', fields: [], updatedAt: now() } });

      // Approved today, assigned 4 days ago → counts this week, 4-day finalize.
      await seedFormAssignment(tx, benef.id, form.id, {
        formStatus: 'approved',
        assignedAt: daysAgo(4),
        approvedAt: new Date(),
      });
      // Approved long ago → not this week, but still in avg.
      await seedFormAssignment(tx, benef.id, form.id, {
        formStatus: 'approved',
        assignedAt: daysAgo(46),
        approvedAt: daysAgo(40),
      });

      expect(await repo.formsFinalizedThisWeek(tx, { officeIds: [office.id] })).toBe(1);
      // avg of 4 and 6 days = 5.0
      expect(await repo.avgDaysToFinalize(tx, { officeIds: [office.id] })).toBe(5);

      // No approved rows for an empty scope → null.
      expect(await repo.avgDaysToFinalize(tx, { officeIds: [] })).toBeNull();
    });
  });

  // ── Weekly time-series (raw date_trunc) ───────────────────────────────────
  it('newIntakesByWeek buckets beneficiary.created_at by week', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const office = await seedOffice(tx, 'ca-wk');
      await seedBeneficiary(tx, office.id, { createdAt: daysAgo(2) });
      await seedBeneficiary(tx, office.id, { createdAt: daysAgo(3) }); // same ISO week as above (likely)
      await seedBeneficiary(tx, office.id, { createdAt: daysAgo(40) }); // older week

      const rows = await repo.newIntakesByWeek(tx, { officeIds: [office.id], weeks: 12 });
      const total = rows.reduce((s, r) => s + r.count, 0);
      expect(total).toBe(3);
      expect(rows.every((r) => r.week instanceof Date)).toBe(true);
      expect(rows.every((r) => typeof r.count === 'number')).toBe(true);
    });
  });

  it('formsFinalizedByWeek buckets approved_at by week', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const office = await seedOffice(tx, 'ca-fw');
      const benef = await seedBeneficiary(tx, office.id);
      const form = await tx.form_definition.create({ data: { slug: 'ca-fw-form', name: 'F', fields: [], updatedAt: now() } });
      await seedFormAssignment(tx, benef.id, form.id, { formStatus: 'approved', assignedAt: daysAgo(10), approvedAt: daysAgo(5) });
      await seedFormAssignment(tx, benef.id, form.id, { formStatus: 'approved', assignedAt: daysAgo(10), approvedAt: daysAgo(3) });

      const rows = await repo.formsFinalizedByWeek(tx, { officeIds: [office.id], weeks: 12 });
      expect(rows.reduce((s, r) => s + r.count, 0)).toBe(2);
    });
  });

  it('activityHoursByWeek sums activity_event.hours by week', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const office = await seedOffice(tx, 'ca-ah');
      const benef = await seedBeneficiary(tx, office.id);
      const activity = await tx.activity.create({ data: { code: 'ca-ah-a', name: 'Act', updatedAt: now() } });
      await seedActivityEvent(tx, benef.id, activity.id, 2.5, daysAgo(2));
      await seedActivityEvent(tx, benef.id, activity.id, 1.5, daysAgo(3));

      const rows = await repo.activityHoursByWeek(tx, { officeIds: [office.id], weeks: 12 });
      const total = rows.reduce((s, r) => s + r.hours, 0);
      expect(total).toBeCloseTo(4, 1);
    });
  });

  // ── Snapshot / monthly / demographics ─────────────────────────────────────
  it('caseloadSnapshotRows returns open enrollments + latest activity date', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const office = await seedOffice(tx, 'ca-snap');
      const { center } = await seedCenterWithService(tx, 'ca-snap', 'Svc');
      const benef = await seedBeneficiary(tx, office.id);
      const activity = await tx.activity.create({ data: { code: 'ca-sn-a', name: 'Act', updatedAt: now() } });
      const enrollment = await seedEnrollment(tx, benef.id, center.id, { status: 'open' });
      await seedActivityEvent(tx, benef.id, activity.id, 1, daysAgo(5));
      const latest = daysAgo(1);
      await seedActivityEvent(tx, benef.id, activity.id, 1, latest);

      const rows = await repo.caseloadSnapshotRows(tx, { officeIds: [office.id] });
      const row = rows.find((r) => r.beneficiaryId === benef.id);
      expect(row).toBeDefined();
      expect(row!.enrollmentId).toBe(enrollment.id);
      expect(row!.centerId).toBe(center.id);
      expect(row!.officeId).toBe(office.id);
      // MAX(event_date) → the more recent event.
      expect(row!.lastActivityDate).not.toBeNull();
      expect(Math.abs(row!.lastActivityDate!.getTime() - latest.getTime())).toBeLessThan(2000);
    });
  });

  it('monthlyCounts aggregates beneficiaries / enrollments / forms / hours in a window', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const office = await seedOffice(tx, 'ca-mo');
      const { center } = await seedCenterWithService(tx, 'ca-mo', 'Svc');
      const activity = await tx.activity.create({ data: { code: 'ca-mo-a', name: 'Act', updatedAt: now() } });
      const form = await tx.form_definition.create({ data: { slug: 'ca-mo-form', name: 'F', fields: [], updatedAt: now() } });

      const start = daysAgo(20);
      const end = daysAgo(0);
      const inRange = daysAgo(10);

      const benef = await seedBeneficiary(tx, office.id, { createdAt: inRange });
      await seedEnrollment(tx, benef.id, center.id, { status: 'open', enrolledAt: inRange });
      // Started BEFORE the window but closed inside it → counts only as a closure.
      await seedEnrollment(tx, benef.id, center.id, { status: 'closed', enrolledAt: daysAgo(30), closedAt: inRange });
      await seedFormAssignment(tx, benef.id, form.id, { formStatus: 'approved', approvedAt: inRange });
      await seedActivityEvent(tx, benef.id, activity.id, 3, inRange);
      // Out of range → excluded.
      await seedActivityEvent(tx, benef.id, activity.id, 99, daysAgo(40));

      const res = await repo.monthlyCounts(tx, { officeIds: [office.id], start, end });
      expect(res.newBeneficiaries).toBe(1);
      expect(res.enrollmentsStarted).toBe(1);
      expect(res.enrollmentsClosed).toBe(1);
      expect(res.formsApproved).toBe(1);
      expect(res.activityHours).toBeCloseTo(3, 1);
    });
  });

  it('ageGenderRows returns birthDate + genderCt for non-deleted beneficiaries', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const office = await seedOffice(tx, 'ca-ag');
      const benef = await seedBeneficiary(tx, office.id, { genderCt: 'female', birthDate: new Date('2000-05-15') });
      await seedBeneficiary(tx, office.id, { softDelete: true, genderCt: 'male' });

      const rows = await repo.ageGenderRows(tx, { officeIds: [office.id] });
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ beneficiaryId: benef.id, genderCt: 'female' });
      expect(rows[0]!.birthDate).not.toBeNull();
    });
  });
});
