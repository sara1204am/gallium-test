import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as aiClient from '../ai/client';
import { getLangfuse } from '../ai/langfuse';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../ai/client', () => ({ llm: vi.fn() }));
vi.mock('../ai/langfuse', () => ({ getLangfuse: vi.fn(() => null) }));

import { detectAnomalies, type AnomalyDetectParams } from './ai-anomaly.service';
import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';

const completeMock = vi.fn();

function makeCtx() {
  return {
    requestId: 'r1',
    prisma: {
      ai_prompt_log: { create: vi.fn().mockResolvedValue({}) },
      beneficiary: { findFirst: vi.fn().mockResolvedValue(null) },
    },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    user: { id: 'u1', email: 'a@b.com', officeIds: ['o1'] },
  } as unknown as RequestContext;
}

let ctx: RequestContext;

beforeEach(() => {
  vi.clearAllMocks();
  ctx = makeCtx();
  vi.mocked(aiClient.llm).mockReturnValue({ complete: completeMock, stream: vi.fn() } as never);
  vi.mocked(getLangfuse).mockReturnValue(null as never);
  completeMock.mockReset();
});

const params = (over: Partial<AnomalyDetectParams> = {}): AnomalyDetectParams => ({
  entityType: 'beneficiary',
  fields: { firstName: 'Ana' },
  ...over,
});

describe('detectAnomalies — authorization', () => {
  it('throws ForbiddenError when ai:* read is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(detectAnomalies(ctx, ['viewer'], params())).rejects.toMatchObject({
      constructor: ForbiddenError,
      code: 'ai_read_denied',
    });
  });
});

describe('detectAnomalies — PII stripping & conflict short-circuit', () => {
  beforeEach(() => vi.mocked(acl.enforce).mockResolvedValue(true));

  it('feeds DB conflicts (email + nationalId) into the LLM prompt alongside non-PII fields', async () => {
    // email & objectField are non-PII so safeFields is non-empty → the service
    // does NOT short-circuit; it forwards the resolved conflicts to the LLM.
    vi.mocked(ctx.prisma.beneficiary.findFirst).mockResolvedValue({
      id: 'b9', firstName: 'Ana', lastName: 'Ruiz',
    } as never);
    completeMock.mockResolvedValue({ text: '{"warnings":[]}', model: 'm', usage: undefined });
    await detectAnomalies(ctx, ['admin'], {
      entityType: 'beneficiary',
      fields: { email: 'dup@test.com', objectField: { nationalId: '12345' } },
    });
    const userMsg = completeMock.mock.calls[0]![0].user as string;
    expect(userMsg).toContain('email');
    expect(userMsg).toContain('nationalId');
    expect(userMsg).toContain('b9');
  });

  it('strips top-level PII keys from the LLM prompt while keeping conflict lookups on the raw fields', async () => {
    vi.mocked(ctx.prisma.beneficiary.findFirst).mockResolvedValue(null as never);
    completeMock.mockResolvedValue({ text: '{"warnings":[]}', model: 'm', usage: undefined });
    await detectAnomalies(ctx, ['admin'], {
      entityType: 'beneficiary',
      fields: { firstName: 'Ana', password: 'secret', token: 'abc' },
    });
    const userMsg = completeMock.mock.calls[0]![0].user as string;
    expect(userMsg).toContain('firstName');
    expect(userMsg).not.toContain('secret');
    expect(userMsg).not.toContain('password');
  });

  it('does not strip non-PII fields before the LLM call', async () => {
    completeMock.mockResolvedValue({ text: '{"warnings":[]}', model: 'm', usage: undefined });
    await detectAnomalies(ctx, ['admin'], { entityType: 'beneficiary', fields: { firstName: 'Ana', ssn: '123' } });
    const userMsg = completeMock.mock.calls[0]![0].user as string;
    expect(userMsg).toContain('firstName');
    expect(userMsg).not.toContain('ssn');
  });
});

describe('detectAnomalies — non-beneficiary entity', () => {
  it('runs no conflict query for a non-beneficiary entity', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    completeMock.mockResolvedValue({ text: '{"warnings":[]}', model: 'm', usage: undefined });
    await detectAnomalies(ctx, ['admin'], { entityType: 'user', fields: { name: 'x' } });
    expect(ctx.prisma.beneficiary.findFirst).not.toHaveBeenCalled();
  });
});

describe('detectAnomalies — LLM result handling', () => {
  beforeEach(() => vi.mocked(acl.enforce).mockResolvedValue(true));

  it('parses fenced JSON, validates, logs the prompt, and returns warnings', async () => {
    completeMock.mockResolvedValue({
      text: '```json\n{"warnings":[{"field":"email","message":"odd","severity":"low"}]}\n```',
      model: 'gpt-x',
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    const res = await detectAnomalies(ctx, ['admin'], params());
    expect(res.warnings).toEqual([{ field: 'email', message: 'odd', severity: 'low' }]);
    expect(ctx.prisma.ai_prompt_log.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ feature: 'anomaly-detect', model: 'gpt-x', status: 'ok' }),
      }),
    );
  });

  it('returns empty warnings on a non-JSON response', async () => {
    completeMock.mockResolvedValue({ text: 'sorry, no json here', model: 'm', usage: undefined });
    const res = await detectAnomalies(ctx, ['admin'], params());
    expect(res).toEqual({ warnings: [] });
    expect(ctx.logger.warn).toHaveBeenCalled();
  });

  it('returns empty warnings when the JSON fails schema validation', async () => {
    completeMock.mockResolvedValue({
      text: '{"warnings":[{"field":"email","severity":"nope"}]}',
      model: 'm', usage: undefined,
    });
    const res = await detectAnomalies(ctx, ['admin'], params());
    expect(res).toEqual({ warnings: [] });
    expect(ctx.logger.warn).toHaveBeenCalled();
  });

  it('flushes a Langfuse trace when one is configured', async () => {
    const generation = vi.fn();
    const trace = vi.fn(() => ({ generation }));
    const flushAsync = vi.fn().mockResolvedValue(undefined);
    vi.mocked(getLangfuse).mockReturnValue({ trace, flushAsync } as never);
    completeMock.mockResolvedValue({ text: '{"warnings":[]}', model: 'm', usage: { inputTokens: 1, outputTokens: 1 } });
    await detectAnomalies(ctx, ['admin'], params());
    expect(trace).toHaveBeenCalled();
    expect(generation).toHaveBeenCalled();
    expect(flushAsync).toHaveBeenCalled();
  });
});
