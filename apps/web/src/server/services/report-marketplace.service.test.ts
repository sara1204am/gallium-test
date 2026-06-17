/**
 * Tests for report-marketplace.service.
 *
 * Covers (Phase 1 P0 security):
 *  - BL-01 ACL: read (`report:marketplace`) gates list/import; publish
 *    (`report:publish`) gates publish/unpublish. Denied → ForbiddenError.
 *  - BL-02 IDOR: importReportTemplate only resolves published, non-deleted
 *    sources (findFirst filter) and 404s otherwise.
 *
 * Boundary mocks: the `prisma` singleton and the `enforceForUser` ACL helper.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/server/prisma', () => ({
  prisma: {
    reportTemplate: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      groupBy: vi.fn(),
    },
    reportTemplateVersion: { create: vi.fn(), findMany: vi.fn().mockResolvedValue([]), findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock('@/server/auth/acl', () => ({ enforceForUser: vi.fn() }));

import { prisma } from '@/server/prisma';
import { enforceForUser } from '@/server/auth/acl';
import { ConflictError, ForbiddenError, NotFoundError } from '@/server/http/errors';
import {
  listPublishedTemplates,
  publishReportTemplate,
  unpublishReportTemplate,
  importReportTemplate,
  submitForReview,
  approveTemplate,
  rejectTemplate,
  deprecateTemplate,
  restoreTemplate,
  getSourceUpdates,
  syncImportedTemplate,
  dismissSourceUpdate,
} from './report-marketplace.service';

const pt = prisma.reportTemplate as unknown as {
  findMany: ReturnType<typeof vi.fn>;
  findUnique: ReturnType<typeof vi.fn>;
  findFirst: ReturnType<typeof vi.fn>;
  create: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
  groupBy: ReturnType<typeof vi.fn>;
};
const tx = prisma.$transaction as unknown as ReturnType<typeof vi.fn>;
const ptv = prisma.reportTemplateVersion as unknown as {
  create: ReturnType<typeof vi.fn>;
  findMany: ReturnType<typeof vi.fn>;
  findUnique: ReturnType<typeof vi.fn>;
};

const editor = { userId: 'u-editor', roles: ['editor'] };
const viewer = { userId: 'u-viewer', roles: ['viewer'] };

beforeEach(() => {
  vi.mocked(enforceForUser).mockReset();
  pt.findMany.mockReset();
  pt.findUnique.mockReset();
  pt.findFirst.mockReset();
  pt.create.mockReset();
  pt.update.mockReset();
  pt.groupBy.mockReset();
  tx.mockReset();
  ptv.findUnique.mockReset();
});

// ─── BL-01 ACL: read gate ───────────────────────────────────────────────────

describe('listPublishedTemplates — ACL read gate', () => {
  it('throws ForbiddenError when report:marketplace read is denied', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(false);
    await expect(listPublishedTemplates({ limit: 10 }, viewer)).rejects.toBeInstanceOf(ForbiddenError);
    expect(enforceForUser).toHaveBeenCalledWith(prisma, viewer.userId, viewer.roles, 'report:marketplace', 'read');
    expect(pt.findMany).not.toHaveBeenCalled();
  });

  it('returns items when read is permitted and hides deprecated (BL-03)', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findMany.mockResolvedValue([{ id: 't1', name: 'A' }]);
    const result = await listPublishedTemplates({ limit: 10 }, editor);
    expect(pt.findMany).toHaveBeenCalledOnce();
    const whereArg = (pt.findMany.mock.calls[0]?.[0] as { where: Record<string, unknown> }).where;
    expect(whereArg).toMatchObject({ isPublished: true, lifecycleStatus: { not: 'deprecated' } });
    expect(result.items).toHaveLength(1);
  });
});

// ─── BL-01 ACL: publish gate ────────────────────────────────────────────────

describe('publishReportTemplate / unpublishReportTemplate — ACL publish gate', () => {
  it('publish throws ForbiddenError when report:publish write is denied', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(false);
    await expect(publishReportTemplate('t1', viewer)).rejects.toBeInstanceOf(ForbiddenError);
    expect(enforceForUser).toHaveBeenCalledWith(prisma, viewer.userId, viewer.roles, 'report:publish', 'write');
    expect(pt.findUnique).not.toHaveBeenCalled();
  });

  it('unpublish throws ForbiddenError when report:publish write is denied', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(false);
    await expect(unpublishReportTemplate('t1', viewer)).rejects.toBeInstanceOf(ForbiddenError);
    expect(pt.update).not.toHaveBeenCalled();
  });

  it('publish enforces ownership even when ACL allows (not_owner)', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findUnique.mockResolvedValue({ ownerId: 'someone-else', softDelete: false });
    await expect(publishReportTemplate('t1', editor)).rejects.toBeInstanceOf(ForbiddenError);
    expect(pt.update).not.toHaveBeenCalled();
  });

  it('publish succeeds for an authorized owner and syncs lifecycleStatus (BL-03)', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findUnique.mockResolvedValue({ ownerId: editor.userId, softDelete: false });
    pt.update.mockResolvedValue({ id: 't1', isPublished: true });
    const result = await publishReportTemplate('t1', editor);
    const updateArg = pt.update.mock.calls[0]?.[0] as { data: { isPublished: boolean; lifecycleStatus: string } };
    expect(updateArg.data).toMatchObject({ isPublished: true, lifecycleStatus: 'published' });
    expect(result).toMatchObject({ id: 't1', isPublished: true });
  });
});

// ─── BL-01 + BL-02: import ACL + IDOR ───────────────────────────────────────

describe('importReportTemplate — ACL read gate + IDOR guard', () => {
  it('throws ForbiddenError when report:marketplace read is denied', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(false);
    await expect(importReportTemplate('src1', viewer)).rejects.toBeInstanceOf(ForbiddenError);
    expect(pt.findFirst).not.toHaveBeenCalled();
  });

  it('only resolves published, non-deleted sources (IDOR guard)', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValue(null);
    await expect(importReportTemplate('src1', editor)).rejects.toBeInstanceOf(NotFoundError);
    expect(pt.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'src1', isPublished: true, softDelete: false },
      }),
    );
    expect(pt.create).not.toHaveBeenCalled();
  });

  it('clones a published source into the caller workspace and flags internal datasources', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValue({
      name: 'Ficha', description: null, category: 'general', tags: [], version: '1.0',
      engine: 'auto', canvasJson: {}, datasources: [{ type: 'internal' }], parameters: [],
      thumbnail: null, requiresSignature: false, signatureReason: null,
    });
    pt.create.mockResolvedValue({ id: 'new-id', name: 'Ficha (copy)' });

    const result = await importReportTemplate('src1', editor);

    expect(pt.create).toHaveBeenCalledOnce();
    const createArg = pt.create.mock.calls[0]?.[0] as { data: { ownerId: string; isPublished: boolean; lifecycleStatus: string } };
    expect(createArg.data.ownerId).toBe(editor.userId);
    expect(createArg.data.isPublished).toBe(false);
    expect(createArg.data.lifecycleStatus).toBe('draft');
    expect(result).toMatchObject({ id: 'new-id', requiresDatasourceSetup: true });
  });

  // BL-06: datasource reconfiguration classification.
  const cases: Array<[Record<string, unknown>, boolean, string]> = [
    [{ type: 'prisma-query', model: 'Beneficiary' }, true, 'prisma own-DB'],
    [{ type: 'rest-api', url: '/api/beneficiarios' }, true, 'relative/internal REST'],
    [{ type: 'graphql', url: '/graphql' }, true, 'relative GraphQL'],
    [{ type: 'static', data: [] }, false, 'static'],
    [{ type: 'rest-api', url: 'https://public.example.com/data' }, false, 'absolute/public REST'],
  ];
  it.each(cases)('classifies datasource %o → requiresDatasourceSetup=%s (%s)', async (ds, expected) => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValue({
      name: 'T', description: null, category: 'general', tags: [], version: '1.0',
      engine: 'auto', canvasJson: {}, datasources: [ds], parameters: [],
      thumbnail: null, requiresSignature: false, signatureReason: null,
    });
    pt.create.mockResolvedValue({ id: 'new-id', name: 'T (copy)' });

    const result = await importReportTemplate('src1', editor);
    expect(result.requiresDatasourceSetup).toBe(expected);
  });

  it('returns the names of datasources needing reconfiguration', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValue({
      name: 'T', description: null, category: 'general', tags: [], version: '1.0',
      engine: 'auto', canvasJson: {},
      datasources: [{ type: 'static', data: [] }, { type: 'internal', name: 'Padrón' }],
      parameters: [], thumbnail: null, requiresSignature: false, signatureReason: null,
    });
    pt.create.mockResolvedValue({ id: 'new-id', name: 'T (copy)' });

    const result = await importReportTemplate('src1', editor) as { datasourcesToReconfigure: string[] };
    expect(result.datasourcesToReconfigure).toEqual(['Padrón']);
  });
});

// ─── BL-04: lifecycle transitions (state machine + ACL) ─────────────────────

describe('lifecycle transitions', () => {
  it('submitForReview: draft → in_review (owner only)', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValue({ id: 't1', ownerId: editor.userId, lifecycleStatus: 'draft', version: '1.0', canvasJson: {} });
    pt.update.mockResolvedValue({ id: 't1', lifecycleStatus: 'in_review', isPublished: false });
    await submitForReview('t1', editor);
    const data = (pt.update.mock.calls[0]?.[0] as { data: Record<string, unknown> }).data;
    expect(data).toMatchObject({ lifecycleStatus: 'in_review', isPublished: false });
  });

  it('submitForReview: rejects non-owner with ForbiddenError', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValue({ id: 't1', ownerId: 'someone-else', lifecycleStatus: 'draft', version: '1.0', canvasJson: {} });
    await expect(submitForReview('t1', editor)).rejects.toBeInstanceOf(ForbiddenError);
    expect(pt.update).not.toHaveBeenCalled();
  });

  it('submitForReview: rejects invalid source state with ConflictError', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValue({ id: 't1', ownerId: editor.userId, lifecycleStatus: 'published', version: '1.0', canvasJson: {} });
    await expect(submitForReview('t1', editor)).rejects.toBeInstanceOf(ConflictError);
  });

  it('approveTemplate: in_review → published, syncs isPublished + snapshots version, gated by report:publish', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValue({ id: 't1', ownerId: editor.userId, lifecycleStatus: 'in_review', version: '1.0', canvasJson: {} });
    tx.mockResolvedValue([{ id: 't1' }, { id: 'v1' }]);
    const result = await approveTemplate('t1', editor);
    expect(tx).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ id: 't1', lifecycleStatus: 'published', isPublished: true });
  });

  it('approveTemplate: denied when report:publish is missing', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(false);
    await expect(approveTemplate('t1', viewer)).rejects.toBeInstanceOf(ForbiddenError);
    expect(pt.findFirst).not.toHaveBeenCalled();
  });

  it('approveTemplate: rejects when not in_review (ConflictError)', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValue({ id: 't1', ownerId: editor.userId, lifecycleStatus: 'draft', version: '1.0', canvasJson: {} });
    await expect(approveTemplate('t1', editor)).rejects.toBeInstanceOf(ConflictError);
    expect(tx).not.toHaveBeenCalled();
  });

  it('rejectTemplate: in_review → draft', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValue({ id: 't1', ownerId: editor.userId, lifecycleStatus: 'in_review', version: '1.0', canvasJson: {} });
    pt.update.mockResolvedValue({ id: 't1', lifecycleStatus: 'draft', isPublished: false });
    await rejectTemplate('t1', editor);
    const data = (pt.update.mock.calls[0]?.[0] as { data: Record<string, unknown> }).data;
    expect(data).toMatchObject({ lifecycleStatus: 'draft', isPublished: false });
  });

  it('deprecateTemplate: published → deprecated, KEEPS isPublished untouched (stays functional)', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValue({ id: 't1', ownerId: editor.userId, lifecycleStatus: 'published', version: '1.0', canvasJson: {} });
    pt.update.mockResolvedValue({ id: 't1', lifecycleStatus: 'deprecated', isPublished: true });
    await deprecateTemplate('t1', editor);
    const data = (pt.update.mock.calls[0]?.[0] as { data: Record<string, unknown> }).data;
    expect(data.lifecycleStatus).toBe('deprecated');
    expect(data).not.toHaveProperty('isPublished'); // not flipped → consumers keep working
  });

  it('deprecateTemplate: rejects when not published (ConflictError)', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValue({ id: 't1', ownerId: editor.userId, lifecycleStatus: 'draft', version: '1.0', canvasJson: {} });
    await expect(deprecateTemplate('t1', editor)).rejects.toBeInstanceOf(ConflictError);
  });

  it('restoreTemplate: deprecated → published', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValue({ id: 't1', ownerId: editor.userId, lifecycleStatus: 'deprecated', version: '1.0', canvasJson: {} });
    pt.update.mockResolvedValue({ id: 't1', lifecycleStatus: 'published', isPublished: true });
    await restoreTemplate('t1', editor);
    const data = (pt.update.mock.calls[0]?.[0] as { data: Record<string, unknown> }).data;
    expect(data).toMatchObject({ lifecycleStatus: 'published', isPublished: true });
  });
});

// ─── BL-05: source-update detection + sync/ignore ───────────────────────────

describe('getSourceUpdates — detection', () => {
  it('flags copies whose source published version is newer than recorded sourceVersion', async () => {
    // Only published sources are returned by the query (isPublished filter), so a
    // saved-but-unpublished draft never appears here and never flags an update.
    pt.findMany.mockResolvedValue([
      { id: 'srcA', version: '3' },
      { id: 'srcB', version: '1' },
    ]);
    const result = await getSourceUpdates([
      { id: 'copyA', sourceTemplateId: 'srcA', sourceVersion: '2' }, // 3 > 2 → updated
      { id: 'copyB', sourceTemplateId: 'srcB', sourceVersion: '1' }, // 1 == 1 → not
      { id: 'copyC', sourceTemplateId: null, sourceVersion: null },  // not imported
    ]);
    expect([...result]).toEqual(['copyA']);
  });

  it('returns empty set without querying when no copies are linked', async () => {
    const result = await getSourceUpdates([{ id: 'x', sourceTemplateId: null, sourceVersion: null }]);
    expect(result.size).toBe(0);
    expect(pt.findMany).not.toHaveBeenCalled();
  });
});

describe('syncImportedTemplate / dismissSourceUpdate', () => {
  it('sync pulls the PUBLISHED snapshot (not the live draft) + re-baselines provenance', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst
      .mockResolvedValueOnce({ id: 't1', ownerId: editor.userId, sourceTemplateId: 'src1', version: '1' }) // copy
      .mockResolvedValueOnce({ canvasJson: { draft: true }, datasources: [], parameters: [], version: '2', updatedAt: 999, publishedVersionId: 'pv1' }); // source
    ptv.findUnique.mockResolvedValue({ id: 'pv1', canvasJson: { published: true }, datasources: [], parameters: [] });
    tx.mockResolvedValue([{}, {}]);
    const result = await syncImportedTemplate('t1', editor);
    expect(ptv.findUnique).toHaveBeenCalledWith({ where: { id: 'pv1' } });
    // The copy receives the PUBLISHED canvas, never the source's { draft: true } draft.
    const data = (pt.update.mock.calls[0]?.[0] as { data: Record<string, unknown> }).data;
    expect(data.canvasJson).toEqual({ published: true });
    expect(data).toMatchObject({ sourceVersion: '2' });
    expect(tx).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ id: 't1', synced: true });
  });

  it('sync rejects a non-imported template (ConflictError)', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValueOnce({ id: 't1', ownerId: editor.userId, sourceTemplateId: null, version: '1.0' });
    await expect(syncImportedTemplate('t1', editor)).rejects.toBeInstanceOf(ConflictError);
  });

  it('sync rejects non-owner (ForbiddenError)', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst.mockResolvedValueOnce({ id: 't1', ownerId: 'other', sourceTemplateId: 'src1', version: '1.0' });
    await expect(syncImportedTemplate('t1', editor)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('ignore re-baselines sourceUpdatedAt without pulling content', async () => {
    vi.mocked(enforceForUser).mockResolvedValue(true);
    pt.findFirst
      .mockResolvedValueOnce({ id: 't1', ownerId: editor.userId, sourceTemplateId: 'src1', version: '1.0' })
      .mockResolvedValueOnce({ updatedAt: 999, version: '2.0' });
    pt.update.mockResolvedValue({ id: 't1' });
    await dismissSourceUpdate('t1', editor);
    const data = (pt.update.mock.calls[0]?.[0] as { data: Record<string, unknown> }).data;
    expect(data).toMatchObject({ sourceUpdatedAt: 999, sourceVersion: '2.0' });
    expect(tx).not.toHaveBeenCalled();
  });
});
