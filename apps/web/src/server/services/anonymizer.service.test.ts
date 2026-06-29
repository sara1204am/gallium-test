import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as rateLimit from '../auth/rate-limit';
import * as aiClient from '../ai/client';
import * as repo from '../repositories/anonymizer.repository';
import * as presetRepo from '../repositories/anonymizer-preset.repository';
import { anonymizerQueue } from '../queues/anonymizer.queue';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../auth/rate-limit', () => ({ checkAiUserRate: vi.fn() }));
vi.mock('../ai/client', () => ({ llm: vi.fn() }));
vi.mock('../queues/anonymizer.queue', () => ({
  anonymizerQueue: { add: vi.fn() },
}));
vi.mock('../repositories/anonymizer.repository', () => ({
  listLogs: vi.fn(),
  findActiveLog: vi.fn(),
  createLog: vi.fn(),
  setLogJobId: vi.fn(),
  computeStats: vi.fn(),
  searchEntities: vi.fn(),
  getEntityRecord: vi.fn(),
  listBulkCandidates: vi.fn(),
}));
vi.mock('../repositories/anonymizer-preset.repository', () => ({
  listPresets: vi.fn(),
}));

import {
  listLogsService,
  statsService,
  searchService,
  listBulkCandidatesService,
  fieldsService,
  detectAiService,
  enqueueJobService,
  enqueueBulkService,
} from './anonymizer.service';
import type { RequestContext } from '../http/context';
import { BadRequestError, ConflictError, ForbiddenError } from '../http/errors';
import type { AnonymizerFieldRule } from '@ga10/shared/types/anonymizer';

const completeMock = vi.fn();

function makeCtx(roles: string[]): RequestContext {
  return {
    requestId: 'r1',
    ip: '127.0.0.1',
    prisma: {
      ai_prompt_log: { create: vi.fn().mockReturnValue(Promise.resolve()) },
    } as never,
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    user: { id: 'u1', email: 'a@b.com', roles, officeIds: ['o1'] },
  } as unknown as RequestContext;
}

const admin = makeCtx(['admin']);
const superadmin = makeCtx(['super_admin']);
const viewer = makeCtx(['viewer']);
const anon = { ...makeCtx([]), user: undefined } as unknown as RequestContext;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(aiClient.llm).mockReturnValue({ complete: completeMock, stream: vi.fn() } as never);
  completeMock.mockReset();
});

// ─── requireRead-guarded reads ────────────────────────────────────────────────

describe('anonymizer.service — read authorization', () => {
  it('listLogsService throws ForbiddenError for a non-admin', async () => {
    await expect(
      listLogsService(viewer, { status: 'all', limit: 10 }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('listLogsService paginates: nextCursor when more than `limit` rows', async () => {
    vi.mocked(repo.listLogs).mockResolvedValue([
      { id: 'l1' }, { id: 'l2' }, { id: 'l3' },
    ] as never);
    const res = await listLogsService(admin, { status: 'all', limit: 2 });
    expect(res.items).toHaveLength(2);
    expect(res.nextCursor).toBe('l2');
  });

  it('listLogsService returns null cursor when rows fit', async () => {
    vi.mocked(repo.listLogs).mockResolvedValue([{ id: 'l1' }] as never);
    const res = await listLogsService(admin, { status: 'FAILED', limit: 5 });
    expect(res.nextCursor).toBeNull();
  });

  it('statsService computes successRate (done / (done+failed))', async () => {
    vi.mocked(repo.computeStats).mockResolvedValue({
      total: 10, last30: 4, done: 3, failed: 1, topFields: [],
    } as never);
    const res = await statsService(admin);
    expect(res).toMatchObject({ total: 10, last30: 4, successRate: 75 });
  });

  it('statsService returns 100% success when no terminal jobs', async () => {
    vi.mocked(repo.computeStats).mockResolvedValue({
      total: 0, last30: 0, done: 0, failed: 0, topFields: [],
    } as never);
    expect((await statsService(admin)).successRate).toBe(100);
  });

  it('searchService delegates to the repository', async () => {
    vi.mocked(repo.searchEntities).mockResolvedValue([{ id: 'e1' }] as never);
    const res = await searchService(admin, 'beneficiary', 'ana');
    expect(repo.searchEntities).toHaveBeenCalledWith(admin.prisma, 'beneficiary', 'ana');
    expect(res).toHaveLength(1);
  });

  it('listBulkCandidatesService delegates to the repository', async () => {
    vi.mocked(repo.listBulkCandidates).mockResolvedValue([{ id: 'e1' }] as never);
    expect(await listBulkCandidatesService(admin, 'user')).toHaveLength(1);
  });

  it('searchService throws ForbiddenError for a non-admin', async () => {
    await expect(searchService(viewer, 'beneficiary', 'x')).rejects.toBeInstanceOf(ForbiddenError);
  });
});

// ─── fieldsService preview shaping ────────────────────────────────────────────

describe('anonymizer.service — fieldsService', () => {
  it('maps every registry field, flags static PII, masks password', async () => {
    vi.mocked(repo.getEntityRecord).mockResolvedValue({
      firstName: 'Ana', email: 'ana@test.com', password: 'secret', genderCt: 'f',
    } as never);
    const res = await fieldsService(admin, 'beneficiary', 'b1');
    const byName = Object.fromEntries(res.map((f) => [f.name, f]));
    expect(byName.firstName).toMatchObject({ value: 'Ana', pii: true, aiPii: false });
    expect(byName.email?.pii).toBe(true);
    expect(byName.genderCt?.pii).toBe(false);
    // password is masked, never echoed
    expect(byName.password?.value).toBe('••••••••');
  });

  it('returns empty values when the record is missing', async () => {
    vi.mocked(repo.getEntityRecord).mockResolvedValue(null as never);
    const res = await fieldsService(admin, 'beneficiary', 'missing');
    expect(res.every((f) => f.value === '')).toBe(true);
  });
});

// ─── detectAiService (requireExecute = super_admin only) ──────────────────────

describe('anonymizer.service — detectAiService', () => {
  it('throws ForbiddenError when caller is not super_admin', async () => {
    await expect(detectAiService(admin, 'beneficiary', ['firstName'])).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ForbiddenError when ai:* enforce denies', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(detectAiService(superadmin, 'beneficiary', ['firstName'])).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns AI-detected fields intersected with the registry', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(rateLimit.checkAiUserRate).mockResolvedValue(undefined);
    completeMock.mockResolvedValue({
      text: '{"fields":["firstName","notAField"]}',
      model: 'm', usage: { inputTokens: 1, outputTokens: 2 },
    });
    const res = await detectAiService(superadmin, 'beneficiary', ['firstName', 'lastName']);
    // 'notAField' filtered out by intersectFields; valid input was firstName/lastName
    expect(res.aiFields).toEqual(['firstName']);
    expect(superadmin.prisma.ai_prompt_log.create).toHaveBeenCalled();
  });

  it('falls back to the static PII map when the LLM call throws', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(rateLimit.checkAiUserRate).mockResolvedValue(undefined);
    completeMock.mockRejectedValue(new Error('ai down'));
    const res = await detectAiService(superadmin, 'beneficiary', ['firstName', 'genderCt']);
    // fallback = static PII fields ∩ valid input → firstName is PII, genderCt is not
    expect(res.aiFields).toEqual(['firstName']);
    expect(superadmin.logger.warn).toHaveBeenCalled();
  });

  it('falls back when the LLM returns malformed JSON', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(rateLimit.checkAiUserRate).mockResolvedValue(undefined);
    completeMock.mockResolvedValue({ text: 'not json', model: 'm', usage: undefined });
    const res = await detectAiService(superadmin, 'beneficiary', ['firstName']);
    expect(res.aiFields).toEqual(['firstName']);
  });
});

// ─── enqueueJobService (requireExecute) ───────────────────────────────────────

const rules: AnonymizerFieldRule[] = [{ field: 'firstName', kind: 'none' }];

describe('anonymizer.service — enqueueJobService', () => {
  it('throws ForbiddenError for a non-super_admin', async () => {
    await expect(
      enqueueJobService(admin, { entityType: 'beneficiary', entityId: 'b1', fieldRules: rules }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws BadRequestError when no valid field remains after sanitize', async () => {
    await expect(
      enqueueJobService(superadmin, {
        entityType: 'beneficiary', entityId: 'b1',
        fieldRules: [{ field: 'doesNotExist', kind: 'none' }] as AnonymizerFieldRule[],
      }),
    ).rejects.toMatchObject({ constructor: BadRequestError });
  });

  it('throws ConflictError when an active job already exists', async () => {
    vi.mocked(repo.findActiveLog).mockResolvedValue({ id: 'active' } as never);
    await expect(
      enqueueJobService(superadmin, { entityType: 'beneficiary', entityId: 'b1', fieldRules: rules }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it('creates a log, enqueues the job, and records the jobId', async () => {
    vi.mocked(repo.findActiveLog).mockResolvedValue(null);
    vi.mocked(presetRepo.listPresets).mockResolvedValue([] as never);
    vi.mocked(repo.createLog).mockResolvedValue({ id: 'log-1' } as never);
    vi.mocked(anonymizerQueue.add).mockResolvedValue({ id: 'job-1' } as never);
    const res = await enqueueJobService(superadmin, {
      entityType: 'beneficiary', entityId: 'b1', fieldRules: rules,
    });
    expect(res).toEqual({ logId: 'log-1', jobId: 'job-1' });
    expect(anonymizerQueue.add).toHaveBeenCalledWith('anonymize', expect.objectContaining({
      logId: 'log-1', entityId: 'b1', requestedBy: 'u1',
    }));
    expect(repo.setLogJobId).toHaveBeenCalledWith(superadmin.prisma, 'log-1', 'job-1');
  });
});

// ─── enqueueBulkService ───────────────────────────────────────────────────────

describe('anonymizer.service — enqueueBulkService', () => {
  it('throws ForbiddenError for a non-super_admin', async () => {
    await expect(
      enqueueBulkService(anon, { entityType: 'beneficiary', entityIds: ['b1'], fieldRules: rules }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('creates jobs for free entities and skips ones with an active log', async () => {
    vi.mocked(presetRepo.listPresets).mockResolvedValue([] as never);
    vi.mocked(repo.findActiveLog)
      .mockResolvedValueOnce(null) // b1 free
      .mockResolvedValueOnce({ id: 'busy' } as never); // b2 busy
    vi.mocked(repo.createLog).mockResolvedValue({ id: 'log-b1' } as never);
    vi.mocked(anonymizerQueue.add).mockResolvedValue({ id: 'job-b1' } as never);
    const res = await enqueueBulkService(superadmin, {
      entityType: 'beneficiary', entityIds: ['b1', 'b2'], fieldRules: rules,
    });
    expect(res.created).toEqual([{ entityId: 'b1', logId: 'log-b1', jobId: 'job-b1' }]);
    expect(res.skipped).toEqual(['b2']);
  });

  it('throws BadRequestError when no valid field remains', async () => {
    await expect(
      enqueueBulkService(superadmin, {
        entityType: 'beneficiary', entityIds: ['b1'],
        fieldRules: [{ field: 'ghost', kind: 'none' }] as AnonymizerFieldRule[],
      }),
    ).rejects.toBeInstanceOf(BadRequestError);
  });
});
