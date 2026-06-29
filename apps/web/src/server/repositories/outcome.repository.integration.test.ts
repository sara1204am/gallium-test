import { describe, it, expect } from 'vitest';
import type { Prisma, PrismaClient } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './outcome.repository';

// outcome.repository takes Tx = PrismaClient | TransactionClient, so the rollback
// tx is passed directly. Codes are short (scale code VarChar(40), indicator code
// VarChar(80), option code VarChar(40)); we prefix with out-/scl-/ind- and keep
// them within limits.

const now = () => Date.now();

type Tx = Prisma.TransactionClient;

async function seedScale(tx: Tx, code: string, kind = 'ordinal') {
  return tx.measurement_scale.create({
    data: { code, name: `Scale ${code}`, kind, updatedAt: now() },
  });
}

async function seedIndicator(tx: Tx, code: string, scaleId: string, domain?: string) {
  return tx.indicator.create({
    data: {
      code,
      name: `Indicator ${code}`,
      ...(domain ? { domain } : {}),
      scale: { connect: { id: scaleId } },
      updatedAt: now(),
    },
  });
}

async function seedBeneficiary(tx: Tx) {
  return tx.beneficiary.create({
    data: { firstName: 'Out', lastName: 'Benef', updatedAt: now() },
  });
}

async function seedFormDef(tx: Tx, slug: string) {
  return tx.form_definition.create({
    data: { slug, name: `Form ${slug}`, fields: [], updatedAt: now() },
  });
}

describeIntegration('outcome.repository (integration)', () => {
  // ── Scales + options ──────────────────────────────────────────────────────
  it('listScales / findScaleById round-trip with ordered options and soft-delete filtering', async () => {
    await withRollback(async (tx) => {
      const scale = await seedScale(tx, 'scl-rt');
      const o2 = await repo.createScaleOption(tx, { scaleId: scale.id, code: 'b', label: 'Mid', rank: 2, sortOrder: 2 });
      const o1 = await repo.createScaleOption(tx, { scaleId: scale.id, code: 'a', label: 'Low', rank: 1, sortOrder: 1 });
      const naOpt = await repo.createScaleOption(tx, { scaleId: scale.id, code: 'na', label: 'N/A', isNA: true, sortOrder: 3 });

      const listed = await repo.listScales(tx);
      expect(listed.some((s) => s.id === scale.id)).toBe(true);

      const full = await repo.findScaleById(tx, scale.id);
      expect(full).not.toBeNull();
      // include: options ordered by sortOrder asc.
      expect(full!.options.map((o) => o.id)).toEqual([o1.id, o2.id, naOpt.id]);
      expect(full!.options.find((o) => o.id === naOpt.id)!.isNA).toBe(true);
    });
  });

  it('scale-option update / checkScaleOptionCodeExists / softDelete', async () => {
    await withRollback(async (tx) => {
      const scale = await seedScale(tx, 'scl-opt');
      const opt = await repo.createScaleOption(tx, { scaleId: scale.id, code: 'high', label: 'High', sortOrder: 1 });

      expect(await repo.checkScaleOptionCodeExists(tx, scale.id, 'high')).toBe(true);
      expect(await repo.checkScaleOptionCodeExists(tx, scale.id, 'high', opt.id)).toBe(false); // excluded self
      expect(await repo.checkScaleOptionCodeExists(tx, scale.id, 'nope')).toBe(false);

      const updated = await repo.updateScaleOption(tx, opt.id, { label: 'Very High', rank: 5 });
      expect(updated).toMatchObject({ label: 'Very High', rank: 5 });

      await repo.softDeleteScaleOption(tx, opt.id);
      expect(await repo.findScaleOptionById(tx, opt.id)).toBeNull();
      expect(await repo.checkScaleOptionCodeExists(tx, scale.id, 'high')).toBe(false);
    });
  });

  // ── Indicators ────────────────────────────────────────────────────────────
  it('indicator create / list (with scale join + search + paging) / find / softDelete', async () => {
    await withRollback(async (tx) => {
      const scale = await seedScale(tx, 'scl-ind');
      const ind = await repo.createIndicator(tx, {
        code: 'ind-housing',
        name: 'HousingUniq',
        domain: 'safety',
        scale: { connect: { id: scale.id } },
      } as Prisma.indicatorCreateInput);

      expect(await repo.checkIndicatorCodeExists(tx, 'ind-housing')).toBe(true);
      expect(await repo.checkIndicatorCodeExists(tx, 'ind-missing')).toBe(false);
      expect(await repo.findIndicatorById(tx, ind.id)).toMatchObject({ code: 'ind-housing' });

      const page = await repo.listIndicators(tx, { limit: 25, search: 'HousingUniq' });
      const row = page.rows.find((r) => r.id === ind.id);
      expect(row).toBeDefined();
      expect(row!.scaleCode).toBe('scl-ind'); // scale join populated
      expect(row!.scaleName).toBe('Scale scl-ind');
      expect(page.total).toBeGreaterThanOrEqual(1);

      const updated = await repo.updateIndicator(tx, ind.id, { name: 'Renamed' });
      expect(updated.name).toBe('Renamed');

      await repo.softDeleteIndicator(tx, ind.id);
      expect(await repo.findIndicatorById(tx, ind.id)).toBeNull();
      const after = await repo.listIndicators(tx, { limit: 25, search: 'Renamed' });
      expect(after.rows.some((r) => r.id === ind.id)).toBe(false);
    });
  });

  it('listIndicators paginates via nextCursor', async () => {
    await withRollback(async (tx) => {
      const scale = await seedScale(tx, 'scl-pg');
      // Distinct names so global ordering is deterministic within our slice.
      for (const n of ['pg-aaa', 'pg-bbb', 'pg-ccc']) {
        await seedIndicator(tx, `ind-${n}`, scale.id);
      }
      const first = await repo.listIndicators(tx, { limit: 1, search: 'Indicator ind-pg-' });
      expect(first.rows).toHaveLength(1);
      expect(first.nextCursor).toBeTruthy();
      const second = await repo.listIndicators(tx, { limit: 1, search: 'Indicator ind-pg-', cursor: first.nextCursor });
      expect(second.rows).toHaveLength(1);
      expect(second.rows[0]!.id).not.toBe(first.rows[0]!.id);
    });
  });

  // ── Bindings ──────────────────────────────────────────────────────────────
  it('binding create / list (by formDefinition) / find / update / softDelete', async () => {
    await withRollback(async (tx) => {
      const scale = await seedScale(tx, 'scl-bnd');
      const ind = await seedIndicator(tx, 'ind-bnd', scale.id);
      const form = await seedFormDef(tx, 'frm-bnd');

      const binding = await repo.createBinding(tx, {
        formDefinition: { connect: { id: form.id } },
        fieldName: 'q_housing',
        indicator: { connect: { id: ind.id } },
        scale: { connect: { id: scale.id } },
      } as Prisma.indicator_field_bindingCreateInput);

      expect(await repo.findBindingById(tx, binding.id)).toMatchObject({ fieldName: 'q_housing' });

      const list = await repo.listBindings(tx, { formDefinitionId: form.id, limit: 25 });
      expect(list.rows.map((b) => b.id)).toContain(binding.id);
      expect(list.total).toBe(1);

      const updated = await repo.updateBinding(tx, binding.id, { fieldName: 'q_housing_v2' });
      expect(updated.fieldName).toBe('q_housing_v2');

      await repo.softDeleteBinding(tx, binding.id);
      expect(await repo.findBindingById(tx, binding.id)).toBeNull();
      const after = await repo.listBindings(tx, { formDefinitionId: form.id, limit: 25 });
      expect(after.rows.some((b) => b.id === binding.id)).toBe(false);
    });
  });

  // ── Measurements ──────────────────────────────────────────────────────────
  it('listMeasurements returns rows desc by measuredOn, filtered by indicator', async () => {
    await withRollback(async (tx) => {
      const scale = await seedScale(tx, 'scl-msr');
      const indA = await seedIndicator(tx, 'ind-msr-a', scale.id);
      const indB = await seedIndicator(tx, 'ind-msr-b', scale.id);
      const benef = await seedBeneficiary(tx);

      const mk = (indicatorId: string, measuredOn: Date, valueNum: number) =>
        tx.measurement.create({
          data: {
            indicatorId,
            beneficiaryId: benef.id,
            scaleId: scale.id,
            valueNum,
            measuredOn,
            sourceFieldName: 'q1',
            updatedAt: now(),
          },
        });

      const older = await mk(indA.id, new Date('2026-01-01T00:00:00Z'), 1);
      const newer = await mk(indA.id, new Date('2026-03-01T00:00:00Z'), 3);
      await mk(indB.id, new Date('2026-02-01T00:00:00Z'), 2);

      const all = await repo.listMeasurements(tx, benef.id);
      expect(all).toHaveLength(3);
      // desc by measuredOn → newest first.
      expect(all[0]!.id).toBe(newer.id);

      const onlyA = await repo.listMeasurements(tx, benef.id, indA.id);
      expect(onlyA.map((m) => m.id).sort()).toEqual([older.id, newer.id].sort());
      expect(onlyA.every((m) => m.indicatorId === indA.id)).toBe(true);
    });
  });
});
