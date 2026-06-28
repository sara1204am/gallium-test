// Tests for the standalone-alert worker job (auto-route a standalone-form
// submission to a staff role via the routing LLM, then fan out alert rows + WS).
//
// BullMQ Worker, redis, prisma, logger, the WS hub and the LLM are mocked; we
// capture the registered handler and invoke it directly.
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../redis', () => ({ bullmqConnection: { connection: {} } }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

const llmComplete = vi.fn();
vi.mock('../ai/llm', () => ({ complete: llmComplete }));

const findUnique = vi.fn();
const roleFindMany = vi.fn();
const roleFindFirst = vi.fn();
const mappingFindMany = vi.fn();
const alertCreate = vi.fn();
const alertUserCreateMany = vi.fn();
vi.mock('../prisma', () => ({
  prisma: {
    form_standalone: { findUnique },
    role: { findMany: roleFindMany, findFirst: roleFindFirst },
    role_mapping: { findMany: mappingFindMany },
    alert: { create: alertCreate },
    alert_user: { createMany: alertUserCreateMany },
  },
}));

type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const jobData = {
  responseId: 'r1',
  formStandaloneId: 'fs1',
  values: { feeling: 'unsafe' },
};
const fakeJob = () => ({ id: 'job-1', data: jobData });

async function getHandler(): Promise<WorkerHandler> {
  await import('./standalone-alert.job');
  const w = workers.find((x) => x.queueName === 'standalone-alert');
  if (!w) throw new Error('standalone-alert worker not registered');
  return w.handler;
}

const standalone = {
  id: 'fs1',
  name: 'Wellbeing',
  createdBy: 'creator-1',
  alertTargetRole: null,
  formDefinition: {
    name: 'Wellbeing',
    fields: [{ name: 'feeling', type: 'text', label: 'How do you feel?' }],
  },
};

describe('standalone-alert worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findUnique.mockResolvedValue(standalone);
    roleFindMany.mockResolvedValue([{ name: 'social_worker' }, { name: 'admin' }]);
    roleFindFirst.mockResolvedValue({ id: 'role-1' });
    mappingFindMany.mockResolvedValue([{ userId: 'u1' }, { userId: 'u2' }]);
    alertCreate.mockResolvedValue({ id: 'alert-1' });
    alertUserCreateMany.mockResolvedValue({ count: 2 });
  });

  it('routes via the LLM, creates the alert, fans out rows + WS events', async () => {
    llmComplete.mockResolvedValue(
      '```json\n{"role":"social_worker","urgency":"high","summary":"Beneficiary reports feeling unsafe"}\n```',
    );
    const handler = await getHandler();
    await handler(fakeJob());

    expect(roleFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ name: 'social_worker' }) }),
    );
    const alertArg = alertCreate.mock.calls[0]?.[0] as { data: { priority: number; content: string } };
    expect(alertArg.data.priority).toBe(3); // high
    expect(alertArg.data.content).toBe('Beneficiary reports feeling unsafe');
    expect(alertUserCreateMany).toHaveBeenCalledOnce();
    expect(hubEmit).toHaveBeenCalledWith('user:u1', 'alert:new', expect.objectContaining({ alertId: 'alert-1' }));
    expect(hubEmit).toHaveBeenCalledWith('user:u2', 'alert:new', expect.anything());
  });

  it('falls back to default routing when the LLM throws', async () => {
    llmComplete.mockRejectedValue(new Error('llm down'));
    const handler = await getHandler();
    await handler(fakeJob());
    // Default urgency 'normal' → priority 2; role falls back to first available.
    const alertArg = alertCreate.mock.calls[0]?.[0] as { data: { priority: number } };
    expect(alertArg.data.priority).toBe(2);
    expect(alertCreate).toHaveBeenCalledOnce();
  });

  it('uses the fallback when the LLM JSON fails schema validation', async () => {
    llmComplete.mockResolvedValue('{"role":"","urgency":"weird"}');
    const handler = await getHandler();
    await handler(fakeJob());
    const alertArg = alertCreate.mock.calls[0]?.[0] as { data: { priority: number } };
    expect(alertArg.data.priority).toBe(2); // default normal
  });

  it('returns early when the standalone is not found', async () => {
    findUnique.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(fakeJob());
    expect(roleFindMany).not.toHaveBeenCalled();
    expect(alertCreate).not.toHaveBeenCalled();
  });

  it('returns early when the chosen role does not exist', async () => {
    llmComplete.mockResolvedValue('{"role":"ghost","urgency":"low","summary":"x"}');
    roleFindFirst.mockResolvedValue(null);
    const handler = await getHandler();
    await handler(fakeJob());
    expect(mappingFindMany).not.toHaveBeenCalled();
    expect(alertCreate).not.toHaveBeenCalled();
  });

  it('returns early when the role has no mapped users', async () => {
    llmComplete.mockResolvedValue('{"role":"admin","urgency":"low","summary":"x"}');
    mappingFindMany.mockResolvedValue([]);
    const handler = await getHandler();
    await handler(fakeJob());
    expect(alertCreate).not.toHaveBeenCalled();
    expect(hubEmit).not.toHaveBeenCalled();
  });
});
