import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

// ── Mocks ──────────────────────────────────────────────────────────────────
// All stubs live in vi.hoisted so the (hoisted) vi.mock factories can reference
// them directly — no wrapper closures, so tsc keeps each fn's call signature.
const m = vi.hoisted(() => ({
  reportTemplate: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  isReportPublisher: vi.fn(),
  verifyApiKey: vi.fn(),
  effectiveTemplateParameters: vi.fn(),
  getTemplateActivity: vi.fn(),
  thumbElements: vi.fn(),
  publishTemplateVersion: vi.fn(),
  buildParamsValidator: vi.fn(),
}));
const {
  reportTemplate,
  isReportPublisher,
  verifyApiKey,
  effectiveTemplateParameters,
  getTemplateActivity,
  thumbElements,
  publishTemplateVersion,
  buildParamsValidator,
} = m;

vi.mock('@/server/prisma', () => ({ prisma: { reportTemplate: m.reportTemplate } }));
vi.mock('@/server/services/report-acl.service', () => ({ isReportPublisher: m.isReportPublisher }));
vi.mock('@/server/services/report-api-key.service', () => ({ verifyApiKey: m.verifyApiKey }));
vi.mock('@/server/reports/template-parameters', () => ({
  effectiveTemplateParameters: m.effectiveTemplateParameters,
}));
vi.mock('@/server/reports/template-activity.service', () => ({
  getTemplateActivity: m.getTemplateActivity,
}));
vi.mock('@/server/reports/thumb-elements', () => ({ thumbElements: m.thumbElements }));
vi.mock('@/server/reports/publish-template', () => ({ publishTemplateVersion: m.publishTemplateVersion }));
vi.mock('@/server/reports/params-validator', () => ({ buildParamsValidator: m.buildParamsValidator }));

import {
  listOwnedTemplates,
  createBlankTemplate,
  findOwnedTemplate,
  createWizardTemplate,
  getTemplateForParams,
  softDeleteTemplate,
  getTemplateActivityForUser,
  getTemplateThumbnailElements,
  setTemplatePublished,
  getPublishedTemplateBySlug,
  getV1TemplateMeta,
  getV1PreviewData,
} from './report-template.service';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../http/errors';

const auth = { userId: 'u1', roles: ['editor'] };

beforeEach(() => {
  vi.clearAllMocks();
  effectiveTemplateParameters.mockReturnValue([{ key: 'p1' }]);
  thumbElements.mockReturnValue([{ type: 'text' }]);
});

describe('report-template — owned-template queries', () => {
  it('listOwnedTemplates filters by owner + not-deleted', async () => {
    reportTemplate.findMany.mockResolvedValue([{ id: 't1' }]);
    await listOwnedTemplates('u1');
    expect(reportTemplate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ownerId: 'u1', softDelete: false } }),
    );
  });

  it('findOwnedTemplate scopes to id + owner', async () => {
    reportTemplate.findFirst.mockResolvedValue({ id: 't1' });
    await findOwnedTemplate('u1', 't1');
    expect(reportTemplate.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 't1', ownerId: 'u1', softDelete: false } }),
    );
  });

  it('createBlankTemplate stamps ownerId and a default canvas', async () => {
    reportTemplate.create.mockResolvedValue({ id: 'new', name: 'Blank' });
    await createBlankTemplate('u1', 'Blank');
    const data = reportTemplate.create.mock.calls[0]![0].data;
    expect(data.ownerId).toBe('u1');
    expect(data.name).toBe('Blank');
    expect(data.canvasJson).toMatchObject({ schemaVersion: 1 });
  });

  it('createWizardTemplate trims name and derives effective parameters from datasources', async () => {
    reportTemplate.create.mockResolvedValue({ id: 'new', name: 'Wiz' });
    await createWizardTemplate('u1', {
      name: '  Wiz  ',
      datasource: { kind: 'static' },
      blankCanvas: { schemaVersion: 1 },
    });
    const data = reportTemplate.create.mock.calls[0]![0].data;
    expect(data.name).toBe('Wiz');
    expect(data.ownerId).toBe('u1');
    expect(effectiveTemplateParameters).toHaveBeenCalledWith([{ kind: 'static' }]);
  });
});

describe('report-template — getTemplateForParams', () => {
  it('throws NotFoundError when absent', async () => {
    reportTemplate.findFirst.mockResolvedValue(null);
    await expect(getTemplateForParams('missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns the template with effective parameters merged in', async () => {
    reportTemplate.findFirst.mockResolvedValue({
      id: 't1', name: 'T', datasources: [{ kind: 'static' }], parameters: [],
    });
    const res = await getTemplateForParams('t1');
    expect(res.parameters).toEqual([{ key: 'p1' }]);
    expect(effectiveTemplateParameters).toHaveBeenCalledWith([{ kind: 'static' }], []);
  });
});

describe('report-template — owner-or-publisher authorization', () => {
  it('softDeleteTemplate 404s when absent', async () => {
    reportTemplate.findFirst.mockResolvedValue(null);
    await expect(softDeleteTemplate('x', auth)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('softDeleteTemplate forbids a non-owner non-publisher', async () => {
    reportTemplate.findFirst.mockResolvedValue({ id: 't1', ownerId: 'someone-else' });
    isReportPublisher.mockResolvedValue(false);
    await expect(softDeleteTemplate('t1', auth)).rejects.toMatchObject({
      constructor: ForbiddenError,
      code: 'not_your_template',
    });
  });

  it('softDeleteTemplate allows the owner and soft-deletes', async () => {
    reportTemplate.findFirst.mockResolvedValue({ id: 't1', ownerId: 'u1' });
    isReportPublisher.mockResolvedValue(false);
    await softDeleteTemplate('t1', auth);
    expect(reportTemplate.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 't1' }, data: expect.objectContaining({ softDelete: true }) }),
    );
  });

  it('softDeleteTemplate allows an admin publisher who is not the owner', async () => {
    reportTemplate.findFirst.mockResolvedValue({ id: 't1', ownerId: 'other' });
    isReportPublisher.mockResolvedValue(true);
    await expect(softDeleteTemplate('t1', auth)).resolves.toBeUndefined();
    expect(reportTemplate.update).toHaveBeenCalled();
  });

  it('getTemplateActivityForUser 404s when absent', async () => {
    reportTemplate.findFirst.mockResolvedValue(null);
    await expect(getTemplateActivityForUser('x', auth)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getTemplateActivityForUser returns activity for the owner', async () => {
    reportTemplate.findFirst.mockResolvedValue({ id: 't1', ownerId: 'u1' });
    isReportPublisher.mockResolvedValue(false);
    getTemplateActivity.mockResolvedValue([{ id: 'a1' }]);
    await expect(getTemplateActivityForUser('t1', auth)).resolves.toEqual([{ id: 'a1' }]);
  });
});

describe('report-template — thumbnails', () => {
  it('returns null when the template is not found / not accessible', async () => {
    reportTemplate.findFirst.mockResolvedValue(null);
    await expect(getTemplateThumbnailElements('x', 'u1')).resolves.toBeNull();
  });

  it('returns slim page-0 elements when found', async () => {
    reportTemplate.findFirst.mockResolvedValue({ canvasJson: {} });
    await expect(getTemplateThumbnailElements('t1', 'u1')).resolves.toEqual([{ type: 'text' }]);
  });
});

describe('report-template — setTemplatePublished', () => {
  it('404s when absent', async () => {
    reportTemplate.findFirst.mockResolvedValue(null);
    await expect(setTemplatePublished('x', auth, true)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('conflicts when publishing a template in_review (must use approval flow)', async () => {
    reportTemplate.findFirst.mockResolvedValue({ id: 't1', ownerId: 'u1', lifecycleStatus: 'in_review' });
    isReportPublisher.mockResolvedValue(true);
    await expect(setTemplatePublished('t1', auth, true)).rejects.toMatchObject({
      constructor: ConflictError,
      code: 'use_approval_flow',
    });
  });

  it('publishes a draft via publishTemplateVersion', async () => {
    reportTemplate.findFirst.mockResolvedValue({ id: 't1', ownerId: 'u1', lifecycleStatus: 'draft' });
    isReportPublisher.mockResolvedValue(true);
    await setTemplatePublished('t1', auth, true);
    expect(publishTemplateVersion).toHaveBeenCalledWith(
      { reportTemplate },
      expect.objectContaining({ templateId: 't1', userId: 'u1' }),
    );
  });

  it('unpublishing reverts the row to draft', async () => {
    reportTemplate.findFirst.mockResolvedValue({ id: 't1', ownerId: 'u1', lifecycleStatus: 'published' });
    isReportPublisher.mockResolvedValue(true);
    await setTemplatePublished('t1', auth, false);
    expect(reportTemplate.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ isPublished: false, lifecycleStatus: 'draft' }) }),
    );
  });
});

describe('report-template — public + v1 API', () => {
  it('getPublishedTemplateBySlug 404s when no published match', async () => {
    reportTemplate.findFirst.mockResolvedValue(null);
    await expect(getPublishedTemplateBySlug('nope')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getPublishedTemplateBySlug returns id+name+params', async () => {
    reportTemplate.findFirst.mockResolvedValue({ id: 't1', name: 'Pub', parameters: [{ key: 'a' }] });
    await expect(getPublishedTemplateBySlug('pub')).resolves.toEqual({
      templateId: 't1', name: 'Pub', parameters: [{ key: 'a' }],
    });
  });

  it('getV1TemplateMeta verifies the API key then returns latest-version meta', async () => {
    verifyApiKey.mockResolvedValue(undefined);
    reportTemplate.findFirst.mockResolvedValue({
      id: 't1', name: 'M', slug: 'm', description: 'd', parameters: [],
      versions: [{ version: 3, createdAt: new Date('2030-01-01') }],
    });
    const res = await getV1TemplateMeta('key', 'm');
    expect(verifyApiKey).toHaveBeenCalledWith('key', 'm');
    expect(res).toMatchObject({ id: 't1', version: 3 });
  });

  it('getV1TemplateMeta 404s when the slug has no published template', async () => {
    verifyApiKey.mockResolvedValue(undefined);
    reportTemplate.findFirst.mockResolvedValue(null);
    await expect(getV1TemplateMeta('key', 'gone')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getV1PreviewData 404s with no template version', async () => {
    verifyApiKey.mockResolvedValue(undefined);
    reportTemplate.findFirst.mockResolvedValue({ id: 't1', name: 'P', slug: 'p', parameters: [], versions: [] });
    await expect(getV1PreviewData('key', 'p', {})).rejects.toMatchObject({ code: 'no_template_version' });
  });

  it('getV1PreviewData rethrows a ZodError as a ValidationError(invalid_params)', async () => {
    verifyApiKey.mockResolvedValue(undefined);
    reportTemplate.findFirst.mockResolvedValue({
      id: 't1', name: 'P', slug: 'p', parameters: [],
      versions: [{ canvasJson: { pages: [] } }],
    });
    buildParamsValidator.mockReturnValue({
      parse: () => {
        throw new z.ZodError([]);
      },
    });
    await expect(getV1PreviewData('key', 'p', { bad: 1 })).rejects.toMatchObject({
      constructor: ValidationError,
      details: { code: 'invalid_params', issues: [] },
    });
  });

  it('getV1PreviewData returns the page summary + validated params on success', async () => {
    verifyApiKey.mockResolvedValue(undefined);
    reportTemplate.findFirst.mockResolvedValue({
      id: 't1', name: 'P', slug: 'p', parameters: [],
      versions: [{ canvasJson: { pages: [{ elements: [1, 2] }, { elements: [] }] } }],
    });
    buildParamsValidator.mockReturnValue({ parse: (v: unknown) => v });
    const res = await getV1PreviewData('key', 'p', { from: 'x' });
    expect(res).toMatchObject({
      name: 'P', slug: 'p',
      pages: [{ elementCount: 2 }, { elementCount: 0 }],
      params: { from: 'x' },
    });
  });
});
