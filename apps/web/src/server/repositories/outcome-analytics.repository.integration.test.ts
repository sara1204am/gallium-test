import { it, expect } from 'vitest';
import type { Prisma, PrismaClient } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './outcome-analytics.repository';

// Read-only raw aggregates over measurement/engagement. $queryRaw runs fine
// inside the rollback tx; the param is typed PrismaClient so we cast. We seed
// our own office + rows and scope every assertion to that fresh office id so
// pre-existing Casper data in the shared test DB can't bleed in.
const asDb = (tx: Prisma.TransactionClient) => tx as unknown as PrismaClient;
const now = () => Date.now();

async function seedOffice(tx: Prisma.TransactionClient, suffix: string) {
  return tx.office.create({ data: { code: `off-oa-${suffix}-${Date.now()}` } });
}
async function seedScale(tx: Prisma.TransactionClient, code: string, kind = 'ordinal') {
  return tx.measurement_scale.create({ data: { code, name: `Scale ${code}`, kind, updatedAt: now() } });
}
async function seedIndicator(tx: Prisma.TransactionClient, code: string, scaleId: string) {
  return tx.indicator.create({
    data: { code, name: `Indicator ${code}`, scale: { connect: { id: scaleId } }, updatedAt: now() },
  });
}
async function seedBeneficiary(tx: Prisma.TransactionClient, officeId?: string) {
  return tx.beneficiary.create({ data: { firstName: 'OA', lastName: 'B', officeId, updatedAt: now() } });
}

describeIntegration('outcome-analytics.repository (integration)', () => {
  it('measurementsForRollup returns joined rows ASC by measuredOn, office + indicator scoped', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const office = await seedOffice(tx, 'roll');
      const scale = await seedScale(tx, `OA_SCALE_${Date.now()}`);
      const indA = await seedIndicator(tx, `oa_ind_a_${Date.now()}`, scale.id);
      const indB = await seedIndicator(tx, `oa_ind_b_${Date.now()}`, scale.id);
      const benef = await seedBeneficiary(tx, office.id);

      const mk = (indicatorId: string, on: string, valueNum: number, valueCode: string) =>
        tx.measurement.create({
          data: {
            indicatorId, beneficiaryId: benef.id, scaleId: scale.id, officeId: office.id,
            valueNum, valueCode, measuredOn: new Date(on), sourceFieldName: 'q1', updatedAt: now(),
          },
        });
      const older = await mk(indA.id, '2026-01-01T00:00:00Z', 1, 'low');
      const newer = await mk(indA.id, '2026-03-01T00:00:00Z', 3, 'high');
      await mk(indB.id, '2026-02-01T00:00:00Z', 2, 'mid');

      // Office-scoped: all three rows, ASC by measuredOn.
      const scoped = await repo.measurementsForRollup(db, { officeIds: [office.id] });
      expect(scoped).toHaveLength(3);
      const times = scoped.map((r) => r.measuredOn.getTime());
      expect(times).toEqual([...times].sort((a, b) => a - b)); // ASC by measuredOn
      // Join populated.
      expect(scoped[0]!.scaleCode).toBe(scale.code);
      expect(scoped.find((r) => r.indicatorId === indA.id)!.indicatorCode).toBe(indA.code);

      // indicatorId filter narrows to indA's two rows (older then newer).
      const onlyA = await repo.measurementsForRollup(db, { officeIds: [office.id], indicatorId: indA.id });
      expect(onlyA.map((r) => r.measuredOn.getTime())).toEqual([
        older.measuredOn.getTime(),
        newer.measuredOn.getTime(),
      ]);

      // indicatorCode + scaleCodes filters.
      const byCode = await repo.measurementsForRollup(db, {
        officeIds: [office.id], indicatorCode: indB.code, scaleCodes: [scale.code],
      });
      expect(byCode).toHaveLength(1);
      expect(byCode[0]!.valueCode).toBe('mid');
    });
  });

  it('measurementsForRollup with empty officeIds matches nothing (sentinel)', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const office = await seedOffice(tx, 'empty');
      const scale = await seedScale(tx, `OA_EMPTY_${Date.now()}`);
      const ind = await seedIndicator(tx, `oa_ind_e_${Date.now()}`, scale.id);
      const benef = await seedBeneficiary(tx, office.id);
      await tx.measurement.create({
        data: {
          indicatorId: ind.id, beneficiaryId: benef.id, scaleId: scale.id, officeId: office.id,
          valueNum: 1, measuredOn: new Date(), sourceFieldName: 'q1', updatedAt: now(),
        },
      });
      // officeIds: [] → '__none__' sentinel → zero rows.
      expect(await repo.measurementsForRollup(db, { officeIds: [] })).toEqual([]);
    });
  });

  it('engagementsByPathway counts OPEN engagements per pathway, office-scoped', async () => {
    await withRollback(async (tx) => {
      const db = asDb(tx);
      const office = await seedOffice(tx, 'eng');
      const pathway = await tx.pathway.create({
        data: { code: `oa-pw-${Date.now()}`.slice(0, 16), name: 'PathwayUniq', updatedAt: now() },
      });
      const benef = await seedBeneficiary(tx, office.id);

      const mkEng = (status: string) =>
        tx.engagement.create({
          data: { beneficiaryId: benef.id, pathwayId: pathway.id, engagementStatus: status, updatedAt: now() },
        });
      await mkEng('open');
      await mkEng('open');
      await mkEng('closed'); // excluded

      const rows = await repo.engagementsByPathway(db, { officeIds: [office.id] });
      const ours = rows.find((r) => r.pathwayCode === pathway.code);
      expect(ours).toBeDefined();
      expect(ours!.count).toBe(2);
      expect(ours!.pathwayName).toBe('PathwayUniq');

      // Empty office scope → none of ours.
      const none = await repo.engagementsByPathway(db, { officeIds: [] });
      expect(none.find((r) => r.pathwayCode === pathway.code)).toBeUndefined();
    });
  });
});
