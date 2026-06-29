// Tests for the anonymizer worker job.
//
// BullMQ Worker, Redis, Prisma, the WS hub, the logger, and faker are mocked so
// the test runs with no external dependencies. We capture the Worker handler
// (mocked bullmq) and invoke it directly with a fake `job`. The default-redaction
// path (no fieldRules) exercises the full success flow without needing presets.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────
vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

const beneficiaryFind = vi.fn();
const beneficiaryUpdate = vi.fn().mockResolvedValue({});
const logUpdate = vi.fn().mockResolvedValue({});
const presetFindMany = vi.fn().mockResolvedValue([]);
vi.mock('../prisma', () => ({
  prisma: {
    beneficiary: { findUnique: beneficiaryFind, update: beneficiaryUpdate },
    user: { findUnique: vi.fn(), update: vi.fn() },
    office: { findUnique: vi.fn(), update: vi.fn() },
    anonymizer_log: { update: logUpdate },
    anonymizer_preset: { findMany: presetFindMany },
  },
}));

// Capture the BullMQ Worker handler.
type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const jobData = {
  logId: 'log-1',
  entityType: 'beneficiary',
  entityId: 'ben-1',
  requestedBy: 'user-1',
};
const fakeJob = (overrides: Record<string, unknown> = {}) => ({
  id: 'job-1',
  data: { ...jobData, ...overrides },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./anonymizer.job');
  const w = workers.find((x) => x.queueName === 'anonymizer');
  if (!w) throw new Error('anonymizer worker not registered');
  return w.handler;
}

describe('anonymizer worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    beneficiaryFind.mockResolvedValue({ id: 'ben-1', firstName: 'Jane' });
    beneficiaryUpdate.mockResolvedValue({});
    logUpdate.mockResolvedValue({});
    presetFindMany.mockResolvedValue([]);
  });

  it('redacts the static PII fields, marks the log DONE, and emits job:done', async () => {
    const handler = await getHandler();
    await handler(fakeJob());

    // The entity row was updated with the redacted columns + an updatedAt stamp.
    expect(beneficiaryUpdate).toHaveBeenCalledOnce();
    const update = beneficiaryUpdate.mock.calls[0]![0] as { data: Record<string, unknown> };
    expect(update.data.firstName).toBe('[ANONYMIZED]'); // default string redaction
    expect(update.data.birthDate).toBeNull(); // redact:'null' column → null
    expect(update.data.updatedAt).toBeTypeOf('number');

    // Final log update marks DONE with the redacted field list.
    const lastLog = logUpdate.mock.calls.at(-1)![0] as { data: { status: string; fieldsRedacted: string[] } };
    expect(lastLog.data.status).toBe('DONE');
    expect(lastLog.data.fieldsRedacted).toContain('firstName');

    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'job:done',
      expect.objectContaining({ queue: 'anonymizer', result: expect.objectContaining({ logId: 'log-1' }) }),
    );
  });

  it('fails the log + emits job:failed when the entity is not found', async () => {
    beneficiaryFind.mockResolvedValue(null);
    const handler = await getHandler();

    await expect(handler(fakeJob())).rejects.toThrow(/entity_not_found/);

    const lastLog = logUpdate.mock.calls.at(-1)![0] as { data: { status: string; error: string } };
    expect(lastLog.data.status).toBe('FAILED');
    expect(lastLog.data.error).toBe('entity_not_found');
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'job:failed',
      expect.objectContaining({ queue: 'anonymizer', error: 'entity_not_found' }),
    );
    expect(beneficiaryUpdate).not.toHaveBeenCalled();
  });

  it('fails fast on an unsupported entity type without touching the DB', async () => {
    const handler = await getHandler();
    await expect(handler(fakeJob({ entityType: 'nope' }))).rejects.toThrow(/unsupported_entity_type/);
    expect(beneficiaryFind).not.toHaveBeenCalled();
    const lastLog = logUpdate.mock.calls.at(-1)![0] as { data: { status: string } };
    expect(lastLog.data.status).toBe('FAILED');
  });
});
