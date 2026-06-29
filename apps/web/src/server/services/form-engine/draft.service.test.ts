// Form Engine draft autosave service tests. Prisma is faked. Covers:
//  - form-not-found 404,
//  - first save → create,
//  - second save → upsert (update) of the existing draft,
//  - getDraft hit + miss.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveDraft, getDraft } from './draft.service';
import { NotFoundError } from '../../http/errors';

function makeCtx() {
  return {
    ip: '10.0.0.1',
    prisma: {
      form_definition: { findUnique: vi.fn() },
      form_response: { findFirst: vi.fn(), update: vi.fn(), create: vi.fn() },
    },
  };
}

let ctx: ReturnType<typeof makeCtx>;
beforeEach(() => {
  ctx = makeCtx();
});

const input = { formId: 'f1', values: { a: 1 } };

describe('saveDraft', () => {
  it('throws NotFoundError when the form definition is missing', async () => {
    ctx.prisma.form_definition.findUnique.mockResolvedValue(null);
    await expect(saveDraft(ctx as never, 'u1', input)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('creates a new draft when none exists', async () => {
    const submittedAt = new Date('2026-06-20T00:00:00.000Z');
    ctx.prisma.form_definition.findUnique.mockResolvedValue({ id: 'f1', version: 3 });
    ctx.prisma.form_response.findFirst.mockResolvedValue(null);
    ctx.prisma.form_response.create.mockResolvedValue({ id: 'resp-1', submittedAt });
    const res = await saveDraft(ctx as never, 'u1', input);
    expect(res).toEqual({ id: 'resp-1', savedAt: submittedAt.toISOString() });
    expect(ctx.prisma.form_response.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          formDefinitionId: 'f1',
          userId: 'u1',
          status: 'draft',
          schemaVersion: 3,
          ipAddress: '10.0.0.1',
        }),
      }),
    );
    expect(ctx.prisma.form_response.update).not.toHaveBeenCalled();
  });

  it('updates the existing draft instead of creating a duplicate', async () => {
    const submittedAt = new Date('2026-06-21T00:00:00.000Z');
    ctx.prisma.form_definition.findUnique.mockResolvedValue({ id: 'f1', version: 5 });
    ctx.prisma.form_response.findFirst.mockResolvedValue({ id: 'existing-1' });
    ctx.prisma.form_response.update.mockResolvedValue({ id: 'existing-1', submittedAt });
    const res = await saveDraft(ctx as never, 'u1', input);
    expect(res).toEqual({ id: 'existing-1', savedAt: submittedAt.toISOString() });
    expect(ctx.prisma.form_response.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'existing-1' }, data: expect.objectContaining({ schemaVersion: 5 }) }),
    );
    expect(ctx.prisma.form_response.create).not.toHaveBeenCalled();
  });
});

describe('getDraft', () => {
  it('returns null when no draft row matches', async () => {
    ctx.prisma.form_response.findFirst.mockResolvedValue(null);
    await expect(getDraft(ctx as never, 'u1', 'f1')).resolves.toBeNull();
  });

  it('returns the draft id/values/savedAt when found', async () => {
    const submittedAt = new Date('2026-06-22T00:00:00.000Z');
    ctx.prisma.form_response.findFirst.mockResolvedValue({ id: 'r1', values: { x: 9 }, submittedAt });
    await expect(getDraft(ctx as never, 'u1', 'f1', { recordId: 'rec-1' })).resolves.toEqual({
      id: 'r1',
      values: { x: 9 },
      savedAt: submittedAt.toISOString(),
    });
  });
});
