// Unit tests for the concrete search providers. Each provider owns a Prisma
// query (prefix-first + substring fallback, token-aware) and a result mapper.
// We mock Prisma at the boundary: a per-model `findMany` whose `where` clause we
// assert (scope wiring, soft-delete, status filters) and whose rows drive the
// mapper assertions.

import { describe, expect, it, vi } from 'vitest';
import { SEARCH_PROVIDERS } from './providers';
import type { ProviderQueryArgs } from './types';

type FindMany = ReturnType<typeof vi.fn>;

/** Build a fake PrismaClient exposing just the models the providers touch. */
function fakePrisma(rowsByModel: Record<string, unknown[]>): {
  prisma: ProviderQueryArgs['prisma'];
  calls: Record<string, FindMany>;
} {
  const calls: Record<string, FindMany> = {};
  const models = ['beneficiary', 'dms', 'form_definition', 'reportTemplate', 'office', 'user'];
  const client: Record<string, { findMany: FindMany }> = {};
  for (const m of models) {
    const fn = vi.fn().mockResolvedValue(rowsByModel[m] ?? []);
    calls[m] = fn;
    client[m] = { findMany: fn };
  }
  return { prisma: client as unknown as ProviderQueryArgs['prisma'], calls };
}

const byType = (type: string) => {
  const p = SEARCH_PROVIDERS.find((x) => x.type === type);
  if (!p) throw new Error(`no provider ${type}`);
  return p;
};

const baseArgs = (over: Partial<ProviderQueryArgs>): ProviderQueryArgs => ({
  prisma: over.prisma!,
  term: 'ana',
  limit: 10,
  scope: undefined,
  userId: 'user-1',
  ...over,
});

describe('SEARCH_PROVIDERS registry', () => {
  it('declares one provider per searchable entity', () => {
    expect(SEARCH_PROVIDERS.map((p) => p.type).sort()).toEqual(
      ['beneficiaries', 'documents', 'forms', 'offices', 'reports', 'users'],
    );
  });
});

describe('beneficiaryProvider', () => {
  it('maps rows to result items (full name, email sublabel, href)', async () => {
    const { prisma } = fakePrisma({
      beneficiary: [{ id: 'b1', firstName: 'Ana', lastName: 'Ruiz', email: 'ana@test.com' }],
    });
    const items = await byType('beneficiaries').search(baseArgs({ prisma }));
    expect(items).toEqual([
      { id: 'b1', label: 'Ana Ruiz', sublabel: 'ana@test.com', href: '/beneficiaries/b1' },
    ]);
  });

  it('falls back to email then id for the label when names are absent', async () => {
    const { prisma } = fakePrisma({
      beneficiary: [{ id: 'b2', firstName: null, lastName: null, email: 'only@mail.com' }],
    });
    const [item] = await byType('beneficiaries').search(baseArgs({ prisma }));
    expect(item!.label).toBe('only@mail.com');
  });

  it('applies officeId scope when a scope allowlist is provided', async () => {
    const { prisma, calls } = fakePrisma({ beneficiary: [] });
    await byType('beneficiaries').search(baseArgs({ prisma, scope: ['o1', 'o2'] }));
    expect(calls.beneficiary!.mock.calls[0]![0].where).toMatchObject({
      softDelete: false,
      officeId: { in: ['o1', 'o2'] },
    });
  });

  it('omits the officeId filter when scope is undefined (cross-office)', async () => {
    const { prisma, calls } = fakePrisma({ beneficiary: [] });
    await byType('beneficiaries').search(baseArgs({ prisma, scope: undefined }));
    expect(calls.beneficiary!.mock.calls[0]![0].where.officeId).toBeUndefined();
  });

  it('runs only the prefix pass when it already fills the limit', async () => {
    const rows = Array.from({ length: 10 }, (_, i) => ({
      id: `b${i}`, firstName: 'Ana', lastName: 'R', email: 'a@a.com',
    }));
    const { prisma, calls } = fakePrisma({ beneficiary: rows });
    await byType('beneficiaries').search(baseArgs({ prisma, limit: 10 }));
    expect(calls.beneficiary).toHaveBeenCalledTimes(1); // no substring fallback
  });

  it('runs a substring fallback and de-dupes when the prefix pass is thin', async () => {
    const fn = vi.fn()
      .mockResolvedValueOnce([{ id: 'b1', firstName: 'Ana', lastName: 'R', email: 'a@a.com' }]) // prefix
      .mockResolvedValueOnce([
        { id: 'b1', firstName: 'Ana', lastName: 'R', email: 'a@a.com' }, // dup
        { id: 'b2', firstName: 'Bana', lastName: 'S', email: 'b@b.com' }, // new
      ]);
    const prisma = { beneficiary: { findMany: fn } } as unknown as ProviderQueryArgs['prisma'];
    const items = await byType('beneficiaries').search(baseArgs({ prisma, limit: 10 }));
    expect(fn).toHaveBeenCalledTimes(2);
    expect(items.map((i) => i.id)).toEqual(['b1', 'b2']);
  });
});

describe('documentProvider', () => {
  it('maps rows and filters non-pending, soft-deleted, scoped', async () => {
    const { prisma, calls } = fakePrisma({
      dms: [{ id: 'd1', name: 'Contract', fileName: 'contract.pdf' }],
    });
    const items = await byType('documents').search(baseArgs({ prisma, scope: ['o1'] }));
    expect(items).toEqual([
      { id: 'd1', label: 'Contract', sublabel: 'contract.pdf', href: '/dms/d1' },
    ]);
    expect(calls.dms!.mock.calls[0]![0].where).toMatchObject({
      softDelete: false,
      scanStatus: { not: 'PENDING' },
      officeId: { in: ['o1'] },
    });
  });
});

describe('formProvider', () => {
  it('maps rows, uses description||slug sublabel and editor href; never office-scoped', async () => {
    const { prisma, calls } = fakePrisma({
      form_definition: [{ id: 'f1', name: 'Intake', slug: 'intake', description: 'Intake form' }],
    });
    const items = await byType('forms').search(baseArgs({ prisma, scope: ['o1'] }));
    expect(items).toEqual([
      { id: 'f1', label: 'Intake', sublabel: 'Intake form', href: '/admin/form-engine/editor/intake' },
    ]);
    // scope must NOT leak into the where for a global entity.
    expect(calls.form_definition!.mock.calls[0]![0].where).toMatchObject({ status: 'active' });
    expect(calls.form_definition!.mock.calls[0]![0].where.officeId).toBeUndefined();
  });
});

describe('reportProvider', () => {
  it('scopes templates to the calling user (ownerId) and maps category sublabel', async () => {
    const { prisma, calls } = fakePrisma({
      reportTemplate: [{ id: 'r1', name: 'Monthly', category: 'finance' }],
    });
    const items = await byType('reports').search(baseArgs({ prisma, userId: 'owner-7' }));
    expect(items).toEqual([
      { id: 'r1', label: 'Monthly', sublabel: 'finance', href: '/reports/designer/r1' },
    ]);
    expect(calls.reportTemplate!.mock.calls[0]![0].where).toMatchObject({ ownerId: 'owner-7' });
  });
});

describe('officeProvider', () => {
  it('scopes by the office OWN id (not officeId) and maps city||code sublabel', async () => {
    const { prisma, calls } = fakePrisma({
      office: [{ id: 'o1', name: 'HQ', code: 'HQ1', addressCity: 'Madrid' }],
    });
    const items = await byType('offices').search(baseArgs({ prisma, scope: ['o1'] }));
    expect(items).toEqual([
      { id: 'o1', label: 'HQ', sublabel: 'Madrid', href: '/admin/offices/o1' },
    ]);
    expect(calls.office!.mock.calls[0]![0].where).toMatchObject({ id: { in: ['o1'] } });
  });

  it('falls back to code for the label when name is null', async () => {
    const { prisma } = fakePrisma({
      office: [{ id: 'o2', name: null, code: 'BR2', addressCity: null }],
    });
    const [item] = await byType('offices').search(baseArgs({ prisma }));
    expect(item!.label).toBe('BR2');
    expect(item!.sublabel).toBe('BR2');
  });
});

describe('userProvider', () => {
  it('maps rows and is never office-scoped', async () => {
    const { prisma, calls } = fakePrisma({
      user: [{ id: 'u1', firstName: 'Bob', lastName: 'Lee', email: 'b@l.com', username: 'bob' }],
    });
    const items = await byType('users').search(baseArgs({ prisma, scope: ['o1'] }));
    expect(items).toEqual([
      { id: 'u1', label: 'Bob Lee', sublabel: 'b@l.com', href: '/admin/users/u1' },
    ]);
    expect(calls.user!.mock.calls[0]![0].where.officeId).toBeUndefined();
  });

  it('falls back to username then email for the label', async () => {
    const { prisma } = fakePrisma({
      user: [{ id: 'u2', firstName: null, lastName: null, email: null, username: 'jdoe' }],
    });
    const [item] = await byType('users').search(baseArgs({ prisma }));
    expect(item!.label).toBe('jdoe');
  });
});

describe('token-aware matching', () => {
  it('ANDs one OR-group per whitespace token', async () => {
    const { prisma, calls } = fakePrisma({ beneficiary: [] });
    await byType('beneficiaries').search(baseArgs({ prisma, term: 'Miguel Sanchez' }));
    const where = calls.beneficiary!.mock.calls[0]![0].where;
    expect(where.AND).toHaveLength(2); // one group per token
    expect(where.AND[0].OR[0]).toMatchObject({ firstName: { startsWith: 'Miguel', mode: 'insensitive' } });
  });
});
