import { describe, it, expect } from 'vitest';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './activity.repository';

// Smoke test for the integration harness + a representative repository.
describeIntegration('activity.repository (integration)', () => {
  // `code` is VarChar(16); rollback isolates each test so short static codes are safe.
  it('create → findById/findByCode/checkCodeExists round-trip', async () => {
    await withRollback(async (tx) => {
      const created = await repo.create(tx, { code: 'act-rt', name: 'Reading', status: true });
      expect(created.id).toBeTruthy();
      expect(await repo.findById(tx, created.id)).toMatchObject({ code: 'act-rt', name: 'Reading' });
      expect(await repo.findByCode(tx, 'act-rt')).toMatchObject({ id: created.id });
      expect(await repo.checkCodeExists(tx, 'act-rt')).toBe(true);
      expect(await repo.checkCodeExists(tx, 'nope-missing')).toBe(false);
    });
  });

  it('softDelete hides the row from findById/findByCode', async () => {
    await withRollback(async (tx) => {
      const created = await repo.create(tx, { code: 'act-del', name: 'X', status: true });
      await repo.softDelete(tx, created.id);
      expect(await repo.findById(tx, created.id)).toBeNull();
      expect(await repo.findByCode(tx, 'act-del')).toBeNull();
    });
  });

  it('list filters soft-deleted rows and honours search', async () => {
    await withRollback(async (tx) => {
      await repo.create(tx, { code: 'act-alpha', name: 'AlphaUniq', status: true });
      const beta = await repo.create(tx, { code: 'act-beta', name: 'BetaUniq', status: true });
      await repo.softDelete(tx, beta.id);

      const res = await repo.list(tx, { limit: 50, search: 'AlphaUniq' });
      expect(res.rows.some((r) => r.name === 'AlphaUniq')).toBe(true);
      expect(res.rows.some((r) => r.id === beta.id)).toBe(false); // soft-deleted excluded
    });
  });
});
