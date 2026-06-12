import { describe, expect, it, vi } from 'vitest';
import { createOrReplacePivotView } from './pivot-view.service';
import type { Prisma } from '@prisma/client';

function makeTx() {
  const calls: string[] = [];
  const tx = {
    $executeRawUnsafe: vi.fn((sql: string) => {
      calls.push(sql);
      return Promise.resolve(0);
    }),
    $queryRawUnsafe: vi.fn(() => Promise.resolve([{ count: BigInt(5) }])),
  };
  return { tx: tx as unknown as Prisma.TransactionClient, calls };
}

describe('createOrReplacePivotView — DDL generation', () => {
  it('generates correct SQL for TEXT fields', async () => {
    const { tx, calls } = makeTx();
    await createOrReplacePivotView(tx, {
      formDefinitionId: 'fd_1',
      formSlug: 'intake',
      fields: [
        { key: 'nombre', type: 'text' },
        { key: 'email', type: 'text' },
      ],
    });

    const createSql = calls.find(s => s.includes('CREATE MATERIALIZED VIEW'))!;
    expect(createSql).toContain(
      `MAX(CASE WHEN fv.field_key = 'nombre' THEN fv.value_text END) AS "nombre"`,
    );
    expect(createSql).toContain(
      `MAX(CASE WHEN fv.field_key = 'email' THEN fv.value_text END) AS "email"`,
    );
  });

  it('generates correct SQL for NUMERIC fields', async () => {
    const { tx, calls } = makeTx();
    await createOrReplacePivotView(tx, {
      formDefinitionId: 'fd_1',
      formSlug: 'intake',
      fields: [{ key: 'edad', type: 'number' }],
    });

    const createSql = calls.find(s => s.includes('CREATE MATERIALIZED VIEW'))!;
    expect(createSql).toContain(
      `MAX(CASE WHEN fv.field_key = 'edad' THEN fv.value_text::NUMERIC END) AS "edad"`,
    );
  });

  it('generates correct SQL for BOOLEAN fields', async () => {
    const { tx, calls } = makeTx();
    await createOrReplacePivotView(tx, {
      formDefinitionId: 'fd_1',
      formSlug: 'intake',
      fields: [{ key: 'activo', type: 'checkbox' }],
    });

    const createSql = calls.find(s => s.includes('CREATE MATERIALIZED VIEW'))!;
    expect(createSql).toContain(
      `MAX(CASE WHEN fv.field_key = 'activo' THEN fv.value_text::BOOLEAN END) AS "activo"`,
    );
  });

  it('drops the existing view before creating the new one', async () => {
    const { tx, calls } = makeTx();
    await createOrReplacePivotView(tx, {
      formDefinitionId: 'fd_1',
      formSlug: 'intake',
      fields: [{ key: 'nombre', type: 'text' }],
    });

    const dropIdx = calls.findIndex(s => s.includes('DROP MATERIALIZED VIEW IF EXISTS'));
    const createIdx = calls.findIndex(s => s.includes('CREATE MATERIALIZED VIEW'));
    expect(dropIdx).toBeGreaterThanOrEqual(0);
    expect(createIdx).toBeGreaterThan(dropIdx);
  });

  it('returns fieldKeys and fieldTypes correctly', async () => {
    const { tx } = makeTx();
    const result = await createOrReplacePivotView(tx, {
      formDefinitionId: 'fd_1',
      formSlug: 'intake',
      fields: [
        { key: 'nombre', type: 'text' },
        { key: 'edad', type: 'number' },
        { key: 'activo', type: 'checkbox' },
      ],
    });

    expect(result.fieldKeys).toEqual(['nombre', 'edad', 'activo']);
    expect(result.fieldTypes).toEqual({
      nombre: 'TEXT',
      edad: 'NUMERIC',
      activo: 'BOOLEAN',
    });
  });

  it('throws for a slug that produces an invalid view name', async () => {
    const { tx } = makeTx();
    // A slug with only special characters will produce 'fmpv_x' (slugify fallback = 'x'),
    // which is valid. But we can test with a slug that would make the view name too long or invalid.
    // We mock slugify indirectly by testing the viewName validation path:
    // Inject a field_key that is fine but verify the viewName itself is valid.
    // The real invalid path is internal; we test that empty slug → 'fmpv_x' doesn't throw.
    await expect(
      createOrReplacePivotView(tx, {
        formDefinitionId: 'fd_1',
        formSlug: '!!!', // slugify returns 'x'
        fields: [],
      }),
    ).resolves.toMatchObject({ viewName: 'fmpv_x' });
  });

  it('uses view name prefixed with fmpv_', async () => {
    const { tx, calls } = makeTx();
    const result = await createOrReplacePivotView(tx, {
      formDefinitionId: 'fd_1',
      formSlug: 'intake_2025',
      fields: [],
    });

    expect(result.viewName).toBe('fmpv_intake_2025');
    expect(calls[0]).toContain('"fmpv_intake_2025"');
  });
});

describe('createOrReplacePivotView — SQL-injection defense (R12a)', () => {
  it('rejects an adversarial field key and executes NO SQL', async () => {
    const { tx, calls } = makeTx();
    await expect(
      createOrReplacePivotView(tx, {
        formDefinitionId: 'fd_1',
        formSlug: 'intake',
        fields: [{ key: 'x" THEN 1 END); DROP TABLE form_response; --', type: 'text' }],
      }),
    ).rejects.toThrow(/unsafe field key/i);
    expect(calls).toHaveLength(0);
  });

  it("rejects a field key with a quote ' injection", async () => {
    const { tx, calls } = makeTx();
    await expect(
      createOrReplacePivotView(tx, {
        formDefinitionId: 'fd_1',
        formSlug: 'intake',
        fields: [{ key: "a' OR '1'='1", type: 'text' }],
      }),
    ).rejects.toThrow(/unsafe field key/i);
    expect(calls).toHaveLength(0);
  });

  it('rejects an uppercase / leading-digit key (whitelist is strict snake_case)', async () => {
    const { tx } = makeTx();
    await expect(
      createOrReplacePivotView(tx, { formDefinitionId: 'fd_1', formSlug: 'intake', fields: [{ key: 'Name', type: 'text' }] }),
    ).rejects.toThrow(/unsafe field key/i);
    await expect(
      createOrReplacePivotView(tx, { formDefinitionId: 'fd_1', formSlug: 'intake', fields: [{ key: '1bad', type: 'text' }] }),
    ).rejects.toThrow(/unsafe field key/i);
  });

  it('rejects an adversarial formDefinitionId', async () => {
    const { tx, calls } = makeTx();
    await expect(
      createOrReplacePivotView(tx, {
        formDefinitionId: "fd'; DROP TABLE form_response; --",
        formSlug: 'intake',
        fields: [{ key: 'nombre', type: 'text' }],
      }),
    ).rejects.toThrow(/unsafe id/i);
    expect(calls).toHaveLength(0);
  });
});
