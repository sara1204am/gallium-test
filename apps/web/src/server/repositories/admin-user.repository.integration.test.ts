import { describe, it, expect } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import { describeIntegration, withRollback } from '@/test/integration';
import * as repo from './admin-user.repository';

// admin-user.repository types its first arg as PrismaClient; inside withRollback we
// hold a TransactionClient, so we cast. The plain query helpers run fine on a tx.
// `createUserDirect` and `upsertCasbinUserPolicies` open their OWN prisma.$transaction
// (not available on a TransactionClient → can't nest in an interactive tx), so they
// are exercised only through the round-trips that don't need them.

const now = () => Date.now();

async function seedUser(
  tx: PrismaClient,
  over: Partial<{ email: string; username: string; firstName: string; lastName: string; status: string; softDelete: boolean; emailVerified: boolean }> = {},
) {
  return tx.user.create({
    data: {
      email: over.email ?? `au-${Math.random().toString(36).slice(2, 8)}@x.io`,
      username: over.username ?? `au-${Math.random().toString(36).slice(2, 8)}`,
      firstName: over.firstName ?? 'Au',
      lastName: over.lastName ?? 'User',
      status: over.status ?? 'active',
      emailVerified: over.emailVerified ?? false,
      softDelete: over.softDelete ?? false,
      updatedAt: now(),
    },
  });
}

describeIntegration('admin-user.repository (integration)', () => {
  it('listUsers returns non-deleted rows, mapped roles/offices, and honours search', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const role = await tx.role.create({ data: { name: 'au-role', updatedAt: now() } });
      const office = await tx.office.create({ data: { code: 'au-off', name: 'Au Office', updatedAt: now() } });

      const alice = await seedUser(tx, { firstName: 'AliceUniq', email: 'au-alice@x.io', username: 'au-alice' });
      const gone = await seedUser(tx, { firstName: 'GoneUniq', softDelete: true, email: 'au-gone@x.io', username: 'au-gone' });

      await tx.role_mapping.create({ data: { roleId: role.id, userId: alice.id, softDelete: false, status: true, updatedAt: now() } });
      await tx.user_office.create({ data: { userId: alice.id, officeId: office.id, softDelete: false, status: true, updatedAt: now() } });

      const res = await repo.listUsers(tx, { filters: { search: 'AliceUniq' } });
      const row = res.rows.find((r) => r.id === alice.id);
      expect(row).toBeDefined();
      expect(row!.roles).toContainEqual({ id: role.id, name: 'au-role' });
      expect(row!.offices).toContainEqual({ id: office.id, code: 'au-off', name: 'Au Office' });
      expect(res.rows.some((r) => r.id === gone.id)).toBe(false); // soft-deleted excluded
    });
  });

  it('findUserById returns the mapped row and null for soft-deleted', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const live = await seedUser(tx, { firstName: 'Live' });
      const dead = await seedUser(tx, { softDelete: true });
      expect(await repo.findUserById(tx, live.id)).toMatchObject({ id: live.id, firstName: 'Live' });
      expect(await repo.findUserById(tx, dead.id)).toBeNull();
    });
  });

  it('updateUserFields persists changes; softDeleteUser hides + deactivates', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const u = await seedUser(tx);
      await repo.updateUserFields(tx, u.id, { firstName: 'Renamed', status: 'suspended' });
      expect(await repo.findUserById(tx, u.id)).toMatchObject({ firstName: 'Renamed', status: 'suspended' });

      await repo.softDeleteUser(tx, u.id);
      expect(await repo.findUserById(tx, u.id)).toBeNull();
      const raw = await tx.user.findUnique({ where: { id: u.id } });
      expect(raw).toMatchObject({ softDelete: true, status: 'inactive' });
    });
  });

  it('add/removeRoleToUser and add/removeOfficeToUser toggle softDelete via the relations', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const u = await seedUser(tx);
      const role = await tx.role.create({ data: { name: 'au-role2', updatedAt: now() } });
      const office = await tx.office.create({ data: { code: 'au-off2', name: 'O2', updatedAt: now() } });

      await repo.addRoleToUser(tx, u.id, role.id);
      await repo.addOfficeToUser(tx, u.id, office.id);
      let row = await repo.findUserById(tx, u.id);
      expect(row!.roles.map((r) => r.id)).toContain(role.id);
      expect(row!.offices.map((o) => o.id)).toContain(office.id);

      // Idempotent re-add (upsert / find-then-update path) stays single + active.
      await repo.addRoleToUser(tx, u.id, role.id);
      await repo.addOfficeToUser(tx, u.id, office.id);

      await repo.removeRoleFromUser(tx, u.id, role.id);
      await repo.removeOfficeFromUser(tx, u.id, office.id);
      row = await repo.findUserById(tx, u.id);
      // DEFAULT_SELECT filters softDelete:false relations → removed ones disappear.
      expect(row!.roles.map((r) => r.id)).not.toContain(role.id);
      expect(row!.offices.map((o) => o.id)).not.toContain(office.id);
    });
  });

  it('listRoles returns non-deleted roles sorted by name', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      await tx.role.create({ data: { name: 'au-zeta', updatedAt: now() } });
      await tx.role.create({ data: { name: 'au-alpha', updatedAt: now() } });
      await tx.role.create({ data: { name: 'au-deleted', softDelete: true, updatedAt: now() } });

      const roles = await repo.listRoles(tx);
      const names = roles.map((r) => r.name).filter((n) => n.startsWith('au-'));
      expect(names).toContain('au-alpha');
      expect(names).toContain('au-zeta');
      expect(names).not.toContain('au-deleted');
      // Globally sorted asc → alpha precedes zeta.
      expect(names.indexOf('au-alpha')).toBeLessThan(names.indexOf('au-zeta'));
    });
  });

  it('listCasbinUserPolicies maps p/p_deny rows to grant/deny entries', async () => {
    await withRollback(async (txc) => {
      const tx = txc as unknown as PrismaClient;
      const u = await seedUser(tx);
      const sub = `user:${u.id}`;
      await tx.casbin_rule.create({ data: { ptype: 'p', v0: sub, v1: 'beneficiary', v2: 'read' } });
      await tx.casbin_rule.create({ data: { ptype: 'p_deny', v0: sub, v1: 'beneficiary', v2: 'delete' } });
      // Different subject + a non-policy ptype must be ignored.
      await tx.casbin_rule.create({ data: { ptype: 'g', v0: sub, v1: 'role:x' } });
      await tx.casbin_rule.create({ data: { ptype: 'p', v0: 'user:other', v1: 'x', v2: 'read' } });

      const policies = await repo.listCasbinUserPolicies(tx, u.id);
      expect(policies).toContainEqual({ resource: 'beneficiary', action: 'read', effect: 'grant' });
      expect(policies).toContainEqual({ resource: 'beneficiary', action: 'delete', effect: 'deny' });
      expect(policies).toHaveLength(2);
    });
  });
});
