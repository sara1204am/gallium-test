// Unit tests for the search-index backfill + per-entity index sources.
// Boundaries mocked: the embedding service (no real AI call) and the
// search-index repository (no real DB write). Prisma is a fake whose per-model
// `findMany` returns fixture rows.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@prisma/client';

const { embedBatch, upsertSearchEntry } = vi.hoisted(() => ({
  embedBatch: vi.fn(),
  upsertSearchEntry: vi.fn(),
}));

vi.mock('@/server/ai/embedding', () => ({
  embedBatch,
  fmtVector: (v: number[]) => `[${v.join(',')}]`,
}));
vi.mock('@/server/repositories/search-index.repository', () => ({
  upsertSearchEntry,
}));

import { INDEX_SOURCES, indexAuthFor, backfillSearchIndex } from './indexer';

function fakePrisma(rowsByModel: Record<string, unknown[]>): PrismaClient {
  const models = ['beneficiary', 'dms', 'form_definition', 'office', 'user'];
  const client: Record<string, { findMany: ReturnType<typeof vi.fn> }> = {};
  for (const m of models) {
    client[m] = { findMany: vi.fn().mockResolvedValue(rowsByModel[m] ?? []) };
  }
  return client as unknown as PrismaClient;
}

beforeEach(() => {
  embedBatch.mockReset();
  upsertSearchEntry.mockReset();
  upsertSearchEntry.mockResolvedValue(undefined);
});

describe('INDEX_SOURCES', () => {
  it('covers beneficiary/dms/form_definition/office/user but NOT reports', () => {
    const types = INDEX_SOURCES.map((s) => s.type).sort();
    expect(types).toEqual(['beneficiary', 'dms', 'form_definition', 'office', 'user']);
    expect(types).not.toContain('report');
  });

  it('joins selected columns into a " · " content string (beneficiary)', async () => {
    const prisma = fakePrisma({
      beneficiary: [{ id: 'b1', firstName: 'Ana', lastName: 'Ruiz', email: 'a@a.com', username: null, officeId: 'o1' }],
    });
    const src = INDEX_SOURCES.find((s) => s.type === 'beneficiary')!;
    const rows = await src.fetch(prisma);
    expect(rows).toEqual([{ entityId: 'b1', content: 'Ana · Ruiz · a@a.com', officeId: 'o1' }]);
  });

  it('uses slug as entityId and null office for form_definition', async () => {
    const prisma = fakePrisma({
      form_definition: [{ slug: 'intake', name: 'Intake', description: 'desc' }],
    });
    const src = INDEX_SOURCES.find((s) => s.type === 'form_definition')!;
    const rows = await src.fetch(prisma);
    expect(rows).toEqual([{ entityId: 'intake', content: 'Intake · intake · desc', officeId: null }]);
  });

  it('scopes an office by its own id (officeId === id)', async () => {
    const prisma = fakePrisma({
      office: [{ id: 'o1', name: 'HQ', code: 'HQ1', addressCity: 'Madrid' }],
    });
    const src = INDEX_SOURCES.find((s) => s.type === 'office')!;
    const rows = await src.fetch(prisma);
    expect(rows[0]).toMatchObject({ entityId: 'o1', officeId: 'o1' });
  });
});

describe('indexAuthFor', () => {
  it('returns the source metadata for a known type', () => {
    expect(indexAuthFor('beneficiary')).toMatchObject({
      permission: 'beneficiary:*',
      scopeResource: 'beneficiary:*',
    });
    expect(indexAuthFor('user')).toMatchObject({ scopeResource: null });
  });

  it('returns undefined for an unknown / non-indexed type (e.g. report)', () => {
    expect(indexAuthFor('report')).toBeUndefined();
  });
});

describe('backfillSearchIndex', () => {
  it('embeds and upserts every non-empty row, reporting per-type counts', async () => {
    const prisma = fakePrisma({
      beneficiary: [{ id: 'b1', firstName: 'Ana', lastName: 'R', email: 'a@a.com', username: null, officeId: 'o1' }],
      user: [{ id: 'u1', firstName: 'Bob', lastName: 'L', email: 'b@b.com', username: 'bob' }],
    });
    // Embed returns one vector per input row.
    embedBatch.mockImplementation((texts: string[]) => Promise.resolve(texts.map(() => [0.1, 0.2])));

    const results = await backfillSearchIndex(prisma);

    expect(upsertSearchEntry).toHaveBeenCalledWith(prisma, expect.objectContaining({
      entityType: 'beneficiary',
      entityId: 'b1',
      vectorStr: '[0.1,0.2]',
      officeId: 'o1',
    }));
    const beneficiary = results.find((r) => r.type === 'beneficiary')!;
    expect(beneficiary.indexed).toBe(1);
    const user = results.find((r) => r.type === 'user')!;
    expect(user.indexed).toBe(1);
  });

  it('skips rows whose joined content is empty (no embed, no upsert)', async () => {
    const prisma = fakePrisma({
      beneficiary: [{ id: 'empty', firstName: null, lastName: null, email: null, username: null, officeId: null }],
    });
    embedBatch.mockResolvedValue([]);
    const results = await backfillSearchIndex(prisma);
    // empty-content row filtered out before embedding → embed called with []
    expect(embedBatch).not.toHaveBeenCalledWith(['']);
    expect(results.find((r) => r.type === 'beneficiary')!.indexed).toBe(0);
  });

  it('skips a row when its embedding vector is empty', async () => {
    const prisma = fakePrisma({
      user: [{ id: 'u1', firstName: 'Bob', lastName: 'L', email: 'b@b.com', username: 'bob' }],
    });
    embedBatch.mockResolvedValue([[]]); // empty vector → skip upsert
    const results = await backfillSearchIndex(prisma);
    expect(upsertSearchEntry).not.toHaveBeenCalled();
    expect(results.find((r) => r.type === 'user')!.indexed).toBe(0);
  });

  it('invokes onProgress per batch', async () => {
    const prisma = fakePrisma({
      user: [{ id: 'u1', firstName: 'Bob', lastName: 'L', email: 'b@b.com', username: 'bob' }],
    });
    embedBatch.mockResolvedValue([[0.5]]);
    const onProgress = vi.fn();
    await backfillSearchIndex(prisma, onProgress);
    expect(onProgress).toHaveBeenCalledWith(expect.stringMatching(/^user: 1\/1$/));
  });

  it('returns a result entry for every source even when it has no rows', async () => {
    const prisma = fakePrisma({});
    embedBatch.mockResolvedValue([]);
    const results = await backfillSearchIndex(prisma);
    expect(results.map((r) => r.type).sort()).toEqual(
      ['beneficiary', 'dms', 'form_definition', 'office', 'user'],
    );
    expect(results.every((r) => r.indexed === 0)).toBe(true);
  });
});
