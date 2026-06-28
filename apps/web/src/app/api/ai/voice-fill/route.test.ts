import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'] };
vi.mock('@/server/http/with-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});

const isCapabilityEnabled = vi.fn();
vi.mock('@/server/ai/capabilities', () => ({
  isCapabilityEnabled: (...a: unknown[]) => isCapabilityEnabled(...a),
}));

const checkAiUserRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkAiUserRate: (...a: unknown[]) => checkAiUserRate(...a),
}));

const processVoiceFill = vi.fn();
vi.mock('@/server/services/ai-voice-fill.service', () => ({
  processVoiceFill: (...a: unknown[]) => processVoiceFill(...a),
}));

const FIELDS = [{ key: 'name', label: 'Name', type: 'text' }];

function makeForm(opts: { fields?: unknown; audio?: Blob | null } = {}): FormData {
  const form = new FormData();
  if (opts.audio !== null) {
    form.set('audio', opts.audio ?? new Blob([new Uint8Array(8)], { type: 'audio/webm' }), 'audio.webm');
  }
  if (opts.fields !== undefined) form.set('fields', JSON.stringify(opts.fields));
  else form.set('fields', JSON.stringify(FIELDS));
  return form;
}
async function callPost(form: FormData): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/ai/voice-fill', { method: 'POST', body: form });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/ai/voice-fill', () => {
  beforeEach(() => {
    isCapabilityEnabled.mockReset().mockResolvedValue(true);
    checkAiUserRate.mockReset().mockResolvedValue(undefined);
    processVoiceFill.mockReset();
  });

  it('returns 403 when the capability is disabled (never calls the AI service)', async () => {
    isCapabilityEnabled.mockResolvedValue(false);
    const res = await callPost(makeForm());
    expect(res.status).toBe(403);
    expect(processVoiceFill).not.toHaveBeenCalled();
  });

  it('processes the audio and returns the result (200)', async () => {
    processVoiceFill.mockResolvedValue({ values: { name: 'Ada' } });
    const res = await callPost(makeForm());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ values: { name: 'Ada' } });
    expect(processVoiceFill).toHaveBeenCalledWith(mockCtx, claims.roles, expect.objectContaining({
      fileName: 'audio.webm', fields: FIELDS,
    }));
  });

  it('→ 400 when the audio part is missing', async () => {
    const res = await callPost(makeForm({ audio: null }));
    expect(res.status).toBe(400);
    expect(processVoiceFill).not.toHaveBeenCalled();
  });

  it('→ 400 when the fields JSON fails schema (empty array)', async () => {
    const res = await callPost(makeForm({ fields: [] }));
    expect(res.status).toBe(400);
    expect(processVoiceFill).not.toHaveBeenCalled();
  });

  it('→ 429 when the AI per-user rate limit trips', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    checkAiUserRate.mockRejectedValue(new RateLimitError(60));
    expect((await callPost(makeForm())).status).toBe(429);
    expect(processVoiceFill).not.toHaveBeenCalled();
  });
});
