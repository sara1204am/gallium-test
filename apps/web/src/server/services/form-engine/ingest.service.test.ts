// Form Engine — async AI ingest service (Phase 8b producer) tests.
//
// The BullMQ queues, the project repository, and the analyze pre-flight
// (`getAnalyzableForm`) are mocked. We assert that `enqueueAnalyze` /
// `enqueueTranslate` validate, build the right job payload, and produce a job.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../queues/form-engine-analyze.queue', () => ({
  formEngineAnalyzeQueue: { add: vi.fn() },
}));
vi.mock('../../queues/form-engine-translate.queue', () => ({
  formEngineTranslateQueue: { add: vi.fn() },
}));
vi.mock('../../repositories/form-engine/project.repository', () => ({
  findProjectById: vi.fn(),
}));
vi.mock('./authoring.service', () => ({
  getAnalyzableForm: vi.fn(),
}));

import type { RequestContext } from '../../http/context';
import { HttpError } from '../../http/errors';
import { formEngineAnalyzeQueue } from '../../queues/form-engine-analyze.queue';
import { formEngineTranslateQueue } from '../../queues/form-engine-translate.queue';
import { findProjectById } from '../../repositories/form-engine/project.repository';
import { getAnalyzableForm } from './authoring.service';
import { enqueueAnalyze, enqueueTranslate } from './ingest.service';

const analyzeAdd = vi.mocked(formEngineAnalyzeQueue.add);
const translateAdd = vi.mocked(formEngineTranslateQueue.add);
const mockGetAnalyzable = vi.mocked(getAnalyzableForm);
const mockFindProject = vi.mocked(findProjectById);

function ctx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    requestId: 'req-1',
    user: { id: 'user-001', email: 'a@b.c', roles: [], officeIds: [] },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    prisma: {
      fe_workbench_form: {
        findUnique: vi.fn().mockResolvedValue({ id: 'wb-1', projectId: 'p-1', title: 'Reg' }),
      },
    },
    ...overrides,
  } as unknown as RequestContext;
}

beforeEach(() => {
  vi.clearAllMocks();
  analyzeAdd.mockResolvedValue({ id: 'job-a' } as never);
  translateAdd.mockResolvedValue({ id: 'job-t' } as never);
});

describe('enqueueAnalyze', () => {
  it('runs the pre-flight and produces the analyze job with the right payload', async () => {
    mockGetAnalyzable.mockResolvedValue({
      id: 'wb-1',
      fileKey: 'k',
      fileName: 'f.pdf',
      fileType: 'application/pdf',
      status: 'uploaded',
      projectId: 'p-1',
      projectLanguages: ['en', 'fr'],
      defaultLanguage: 'en',
    });

    const res = await enqueueAnalyze(ctx(), 'wb-1');

    expect(res).toEqual({ jobId: 'job-a', workbenchFormId: 'wb-1' });
    expect(analyzeAdd).toHaveBeenCalledWith(
      'analyze',
      expect.objectContaining({
        fileKey: 'k',
        fileMime: 'application/pdf',
        workbenchFormId: 'wb-1',
        projectLanguages: ['en', 'fr'],
        defaultLanguage: 'en',
        userId: 'user-001',
      }),
    );
  });

  it('maps the pre-flight 422 (no file) to a typed HttpError', async () => {
    mockGetAnalyzable.mockRejectedValue(
      Object.assign(new Error('no_file_uploaded'), { statusCode: 422 }),
    );
    await expect(enqueueAnalyze(ctx(), 'wb-1')).rejects.toMatchObject({
      status: 422,
      code: 'no_file_uploaded',
    });
    expect(analyzeAdd).not.toHaveBeenCalled();
  });

  it('throws when there is no authenticated user', async () => {
    await expect(enqueueAnalyze(ctx({ user: undefined }), 'wb-1')).rejects.toBeInstanceOf(HttpError);
    expect(analyzeAdd).not.toHaveBeenCalled();
  });
});

describe('enqueueTranslate', () => {
  it('defaults target languages to project languages minus source', async () => {
    mockFindProject.mockResolvedValue({
      id: 'p-1',
      languages: ['en', 'fr', 'es'],
      defaultLanguage: 'en',
    } as never);

    const res = await enqueueTranslate(ctx(), { workbenchFormId: 'wb-1' });

    expect(res.targetLanguages).toEqual(['fr', 'es']);
    expect(translateAdd).toHaveBeenCalledWith(
      'translate',
      expect.objectContaining({
        workbenchFormId: 'wb-1',
        sourceLanguage: 'en',
        targetLanguages: ['fr', 'es'],
        userId: 'user-001',
      }),
    );
  });

  it('honors explicit target languages', async () => {
    mockFindProject.mockResolvedValue({
      id: 'p-1',
      languages: ['en', 'fr', 'es'],
      defaultLanguage: 'en',
    } as never);

    const res = await enqueueTranslate(ctx(), {
      workbenchFormId: 'wb-1',
      targetLanguages: ['bg'],
      sourceLanguage: 'en',
    });
    expect(res.targetLanguages).toEqual(['bg']);
  });

  it('rejects when no target languages can be resolved', async () => {
    mockFindProject.mockResolvedValue({
      id: 'p-1',
      languages: ['en'],
      defaultLanguage: 'en',
    } as never);

    await expect(enqueueTranslate(ctx(), { workbenchFormId: 'wb-1' })).rejects.toBeInstanceOf(
      HttpError,
    );
    expect(translateAdd).not.toHaveBeenCalled();
  });
});
