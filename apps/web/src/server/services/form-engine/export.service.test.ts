// Unit tests for export.service — mocks Prisma + BullMQ queue.
// No DB, no network. Runs in Vitest.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../../auth/acl';

vi.mock('../../auth/acl', () => ({ enforce: vi.fn() }));

// Mock the BullMQ queue so we never connect to Redis.
vi.mock('../../queues/form-engine-export.queue', () => ({
  formEngineExportQueue: { add: vi.fn().mockResolvedValue({ id: 'bull-job-1' }) },
}));

import { exportFormResponses } from './export.service';
import { ForbiddenError, NotFoundError } from '../../http/errors';
import { formEngineExportQueue } from '../../queues/form-engine-export.queue';

// ─── Prisma mock builders ────────────────────────────────────────────────────

function buildPrisma(overrides: {
  form?: object | null;
  count?: number;
  job?: object;
} = {}) {
  const form = overrides.form !== undefined
    ? overrides.form
    : { id: 'fd-1', slug: 'intake_form', name: 'Intake Form' };

  return {
    form_definition: {
      findUnique: vi.fn().mockResolvedValue(form),
    },
    form_response: {
      count: vi.fn().mockResolvedValue(overrides.count ?? 0),
    },
    form_export_job: {
      create: vi.fn().mockResolvedValue(
        overrides.job ?? { id: 'job-uuid-1', status: 'queued' },
      ),
    },
  } as unknown as import('@prisma/client').PrismaClient;
}

// ─── Context builder ─────────────────────────────────────────────────────────

function buildCtx(
  prisma: import('@prisma/client').PrismaClient,
  opts: { noUser?: boolean } = {},
) {
  return {
    requestId: 'req-1',
    ip: '127.0.0.1',
    prisma,
    prismaReplica: null,
    redis: {} as never,
    qc: {} as never,
    logger: { info: vi.fn(), error: vi.fn() } as never,
    user: opts.noUser
      ? undefined
      : { id: 'u-1', email: 'admin@example.com', roles: ['admin'], officeIds: [] },
  } as import('../../http/context').RequestContext;
}

// ─── Tests ───────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  vi.mocked(formEngineExportQueue.add).mockReset();
  vi.mocked(formEngineExportQueue.add).mockResolvedValue({ id: 'bull-job-1' } as never);
});

describe('exportFormResponses — permission check', () => {
  it('throws ForbiddenError when enforce returns false', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    const prisma = buildPrisma();
    const ctx = buildCtx(prisma);

    await expect(
      exportFormResponses(ctx, 'fd-1', { format: 'csv' }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ForbiddenError when no user (roles empty → enforce returns false)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    const prisma = buildPrisma();
    const ctx = buildCtx(prisma, { noUser: true });

    await expect(
      exportFormResponses(ctx, 'fd-1', { format: 'csv' }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe('exportFormResponses — form not found', () => {
  it('throws NotFoundError when form_definition does not exist', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const prisma = buildPrisma({ form: null });
    const ctx = buildCtx(prisma);

    await expect(
      exportFormResponses(ctx, 'missing-id', { format: 'csv' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('exportFormResponses — sync path (<500 rows)', () => {
  it('returns { sync: true, rowCount } and does NOT create a job', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const prisma = buildPrisma({ count: 42 });
    const ctx = buildCtx(prisma);

    const result = await exportFormResponses(ctx, 'fd-1', { format: 'csv' });

    expect(result).toEqual({ sync: true, rowCount: 42 });
    expect(prisma.form_export_job.create).not.toHaveBeenCalled();
    expect(formEngineExportQueue.add).not.toHaveBeenCalled();
  });

  it('returns sync result when count is exactly 499', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const prisma = buildPrisma({ count: 499 });
    const ctx = buildCtx(prisma);

    const result = await exportFormResponses(ctx, 'fd-1', { format: 'xlsx' });

    expect(result.sync).toBe(true);
    expect(result.rowCount).toBe(499);
  });
});

describe('exportFormResponses — async path (≥500 rows)', () => {
  it('returns { sync: false, jobId } and creates form_export_job + enqueues', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const jobRow = { id: 'job-uuid-99', status: 'queued' };
    const prisma = buildPrisma({ count: 500, job: jobRow });
    const ctx = buildCtx(prisma);

    const result = await exportFormResponses(ctx, 'fd-1', { format: 'csv' });

    expect(result).toEqual({ sync: false, jobId: 'job-uuid-99' });

    expect(prisma.form_export_job.create).toHaveBeenCalledOnce();
    const createArgs = vi.mocked(prisma.form_export_job.create).mock.calls[0];
    expect(createArgs).toBeDefined();
    const createCall = createArgs![0];
    expect(createCall.data.formDefinitionId).toBe('fd-1');
    expect(createCall.data.format).toBe('csv');
    expect(createCall.data.status).toBe('queued');
    expect(createCall.data.rowCount).toBe(500);

    expect(formEngineExportQueue.add).toHaveBeenCalledOnce();
    const addArgs = vi.mocked(formEngineExportQueue.add).mock.calls[0];
    expect(addArgs).toBeDefined();
    const eventName = addArgs![0];
    const payload = addArgs![1];
    expect(eventName).toBe('export');
    expect(payload.jobId).toBe('job-uuid-99');
    expect(payload.formDefinitionId).toBe('fd-1');
  });

  it('creates job even at count=500 (boundary)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const prisma = buildPrisma({ count: 500 });
    const ctx = buildCtx(prisma);

    const result = await exportFormResponses(ctx, 'fd-1', { format: 'xlsx' });

    expect(result.sync).toBe(false);
    expect(prisma.form_export_job.create).toHaveBeenCalledOnce();
  });
});

describe('exportFormResponses — status filter is passed to count query', () => {
  it('applies status filter when provided', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const prisma = buildPrisma({ count: 10 });
    const ctx = buildCtx(prisma);

    await exportFormResponses(ctx, 'fd-1', {
      format: 'csv',
      filters: { status: 'submitted' },
    });

    const countArgs = vi.mocked(prisma.form_response.count).mock.calls[0];
    expect(countArgs).toBeDefined();
    const countCall = countArgs![0];
    expect(countCall?.where).toMatchObject({ status: 'submitted' });
  });

  it('applies date range filters when provided', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const prisma = buildPrisma({ count: 5 });
    const ctx = buildCtx(prisma);

    await exportFormResponses(ctx, 'fd-1', {
      format: 'csv',
      filters: { from: '2026-01-01', to: '2026-03-31' },
    });

    const countArgs2 = vi.mocked(prisma.form_response.count).mock.calls[0];
    expect(countArgs2).toBeDefined();
    const countCall = countArgs2![0];
    expect(countCall?.where).toMatchObject({
      submittedAt: {
        gte: new Date('2026-01-01'),
        lte: new Date('2026-03-31'),
      },
    });
  });
});
