// REG-011 — formDefinition version-aware pull (composite cursor).
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../http/context';
import { pullFormDefinitions } from './sync-form-definition.service';

function makeCtx(rows: Array<{ id: string; version: number; updatedAt: number; slug: string; name: string; description: string | null; fields: unknown; status: string }>) {
  const findMany = vi.fn().mockResolvedValue(rows);
  const prisma = { form_definition: { findMany } };
  return { ctx: { prisma } as unknown as RequestContext, findMany };
}

const row = (id: string, version: number, updatedAt: number) => ({
  id,
  version,
  updatedAt,
  slug: `slug-${id}`,
  name: `Form ${id}`,
  description: null,
  fields: [],
  status: 'active',
});

describe('REG-011 pullFormDefinitions', () => {
  it('filters by composite (updatedAt, version) cursor', async () => {
    const { ctx, findMany } = makeCtx([row('fd-1', 2, 1000)]);
    await pullFormDefinitions(ctx, { updatedAt: 900, version: 1, limit: 50 });
    const arg = findMany.mock.calls[0]?.[0] as { where: { OR: unknown[] }; orderBy: unknown };
    expect(arg.where.OR).toEqual([
      { updatedAt: { gt: 900 } },
      { updatedAt: 900, version: { gt: 1 } },
    ]);
    expect(arg.orderBy).toEqual([{ updatedAt: 'asc' }, { version: 'asc' }]);
  });

  it('returns the new version + a resumable composite cursor', async () => {
    const { ctx } = makeCtx([row('fd-1', 3, 1000)]);
    const page = await pullFormDefinitions(ctx, { updatedAt: null, version: null, limit: 50 });
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({ id: 'fd-1', version: 3 });
    expect(page.items[0]?.data).toMatchObject({ version: 3, status: 'active' });
    expect(page.cursor).toEqual({ updatedAt: 1000, version: 3 });
    expect(page.hasMore).toBe(false);
  });

  it('reports hasMore and trims the overshoot row', async () => {
    const { ctx } = makeCtx([row('a', 1, 1), row('b', 1, 2), row('c', 1, 3)]);
    const page = await pullFormDefinitions(ctx, { updatedAt: null, version: null, limit: 2 });
    expect(page.hasMore).toBe(true);
    expect(page.items.map((i) => i.id)).toEqual(['a', 'b']);
    expect(page.cursor).toEqual({ updatedAt: 2, version: 1 });
  });

  it('returns a null cursor when caught up (no rows)', async () => {
    const { ctx } = makeCtx([]);
    const page = await pullFormDefinitions(ctx, { updatedAt: 5, version: 1, limit: 50 });
    expect(page.items).toHaveLength(0);
    expect(page.cursor).toBeNull();
    expect(page.hasMore).toBe(false);
  });
});
