/**
 * Tests for POST /api/reports/ai/suggest-layout
 *
 * Mocks:
 *  - @/server/http/with-auth (withAuth + requireAuth passthrough)
 *  - @/server/auth/csrf (verifyCsrf)
 *  - @/server/auth/rate-limit (checkAiUserRate)
 *  - @/server/services/ai-budget.service (checkAiBudget)
 *  - @/server/ai/client (llm)
 *  - @/server/http/context (buildContext, extractIp)
 *
 * Covers:
 *  1. Valid AI output → schema-valid canvas returned, fallback=false.
 *  2. AI output fails Zod → blank-canvas fallback returned, fallback=true.
 *  3. AI returns garbled JSON → blank-canvas fallback.
 *  4. Missing required fields in body → 400.
 *  5. Rate-limit error → 429.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { reportCanvasSchema, REPORT_CANVAS_SCHEMA_VERSION } from '@ga10/shared';

// ─── Mocks ────────────────────────────────────────────────────────────────────

const mockLogger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  child: vi.fn().mockReturnThis(),
};

const mockPrisma = {
  ai_prompt_log: {
    create: vi.fn().mockResolvedValue(undefined),
  },
};

const mockCtx = {
  requestId: 'test-request-id',
  ip: '127.0.0.1',
  prisma: mockPrisma,
  prismaReplica: null,
  redis: {},
  qc: {},
  logger: mockLogger,
  user: undefined as { id: string; email: string; roles: string[]; officeIds: string[] } | undefined,
};

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'test@example.com', roles: ['editor'], officeIds: ['office-1'],
  });
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const claims = await requireAuth(req);
      const ctx = { ...mockCtx, user: { id: claims.sub, email: claims.email, roles: claims.roles, officeIds: claims.officeIds } };
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { requireAuth, withAuth };
});

vi.mock('@/server/auth/csrf', () => ({
  verifyCsrf: vi.fn(),
}));

vi.mock('@/server/auth/rate-limit', () => ({
  checkAiUserRate: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/server/services/ai-budget.service', () => ({
  checkAiBudget: vi.fn().mockResolvedValue(undefined),
}));

const mockComplete = vi.fn();

const { mockHasProviderKey, mockCreateProviderClient } = vi.hoisted(() => ({
  mockHasProviderKey: vi.fn(),
  mockCreateProviderClient: vi.fn(),
}));

vi.mock('@/server/ai/client', () => ({
  hasProviderKey: mockHasProviderKey,
  createProviderClient: mockCreateProviderClient,
}));

vi.mock('@/server/ai/env', () => ({
  aiEnv: new Proxy({} as Record<string, unknown>, {
    get: (_t, key) => {
      const env: Record<string, unknown> = {
        AI_MODEL: 'gpt-4o',
        AI_TIMEOUT_MS: 20_000,
        AI_MAX_OUTPUT_TOKENS: 2000,
        AI_PROVIDER: 'openai',
        AI_EMBEDDING_MODEL: 'text-embedding-3-small',
      };
      return env[key as string];
    },
  }),
}));

// Helper: make createProviderClient return an object with the shared mockComplete.
function setupMockClient(): void {
  mockHasProviderKey.mockReturnValue(true);
  mockCreateProviderClient.mockReturnValue({ complete: mockComplete });
}

// ─── Minimal valid ReportCanvas for use in tests ─────────────────────────────

const validCanvas = {
  schemaVersion: REPORT_CANVAS_SCHEMA_VERSION,
  page: {
    size: 'A4',
    orientation: 'portrait',
    margins: { top: 40, right: 40, bottom: 40, left: 40 },
  },
  dataSources: [{ id: 'main', queryKey: 'beneficiary-list', params: {} }],
  variables: [
    {
      name: 'total',
      expr: { kind: 'aggregate', fn: 'count', dataSourceId: 'main' },
      scope: 'report',
    },
  ],
  bands: [
    {
      kind: 'title',
      height: 80,
      elements: [
        {
          id: '00000000-0000-0000-0000-000000000001',
          type: 'label',
          text: 'Test Report',
          x: 0,
          y: 0,
          w: 720,
          h: 40,
        },
      ],
    },
    { kind: 'pageHeader', height: 30, elements: [] },
    {
      kind: 'detail',
      height: 28,
      repeatsOver: 'main',
      elements: [
        {
          id: '00000000-0000-0000-0000-000000000002',
          type: 'field',
          binding: { dataSourceId: 'main', column: 'firstName' },
          x: 0,
          y: 0,
          w: 200,
          h: 28,
        },
      ],
    },
    { kind: 'summary', height: 60, elements: [] },
    { kind: 'pageFooter', height: 30, elements: [] },
  ],
};

// Verify our test fixture is itself schema-valid before using it.
const canvasValidation = reportCanvasSchema.safeParse(validCanvas);
if (!canvasValidation.success) {
  throw new Error(`Test fixture is invalid: ${JSON.stringify(canvasValidation.error.flatten())}`);
}

// ─── Import route AFTER mocks are set up ─────────────────────────────────────

import { POST } from './route';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/reports/ai/suggest-layout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const validBody = {
  queryKey: 'beneficiary-list',
  columns: [
    { key: 'firstName', label: 'First Name', dataType: 'string' },
    { key: 'lastName', label: 'Last Name', dataType: 'string' },
    { key: 'status', label: 'Status', dataType: 'string' },
  ],
};

// ─── Tests ────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  setupMockClient();
  mockPrisma.ai_prompt_log.create.mockResolvedValue(undefined);
  // Reset user on context for each test
  mockCtx.user = undefined;
});

describe('POST /api/reports/ai/suggest-layout', () => {
  describe('happy path — valid AI output', () => {
    it('returns a schema-valid canvas with fallback=false when AI produces valid JSON', async () => {
      mockComplete.mockResolvedValue({
        text: JSON.stringify(validCanvas),
        model: 'claude-sonnet-4-6-20251011',
        usage: { inputTokens: 500, outputTokens: 800 },
      });

      const res = await POST(makeRequest(validBody), { params: Promise.resolve({}) });
      const data = await res.json() as { canvas: unknown; fallback: boolean };

      expect(res.status).toBe(200);
      expect(data.fallback).toBe(false);

      // The returned canvas must pass reportCanvasSchema.
      const result = reportCanvasSchema.safeParse(data.canvas);
      expect(result.success).toBe(true);
    });

    it('strips markdown fences from AI response before parsing', async () => {
      mockComplete.mockResolvedValue({
        text: `\`\`\`json\n${JSON.stringify(validCanvas)}\n\`\`\``,
        model: 'claude-sonnet-4-6-20251011',
        usage: { inputTokens: 500, outputTokens: 800 },
      });

      const res = await POST(makeRequest(validBody), { params: Promise.resolve({}) });
      const data = await res.json() as { canvas: unknown; fallback: boolean };

      expect(res.status).toBe(200);
      expect(data.fallback).toBe(false);
      expect(reportCanvasSchema.safeParse(data.canvas).success).toBe(true);
    });

    it('logs to ai_prompt_log with surface=report-designer', async () => {
      mockComplete.mockResolvedValue({
        text: JSON.stringify(validCanvas),
        model: 'claude-sonnet-4-6-20251011',
        usage: { inputTokens: 400, outputTokens: 900 },
      });

      await POST(makeRequest(validBody), { params: Promise.resolve({}) });

      // ai_prompt_log.create is called fire-and-forget; it may be called async.
      // We flush the micro-task queue.
      await new Promise((r) => setTimeout(r, 0));

      expect(mockPrisma.ai_prompt_log.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            feature: 'report-designer:suggest-layout',
            inputTokens: 400,
            outputTokens: 900,
            status: 'ok',
          }),
        }),
      );
    });
  });

  describe('fallback path — invalid AI output', () => {
    it('returns blank-canvas fallback when AI produces Zod-invalid JSON', async () => {
      // Valid JSON but schema-invalid (missing required fields, wrong schemaVersion).
      const badCanvas = { schemaVersion: 99, bands: 'not-an-array' };
      mockComplete.mockResolvedValue({
        text: JSON.stringify(badCanvas),
        model: 'claude-sonnet-4-6-20251011',
        usage: { inputTokens: 300, outputTokens: 100 },
      });

      const res = await POST(makeRequest(validBody), { params: Promise.resolve({}) });
      const data = await res.json() as { canvas: unknown; fallback: boolean };

      expect(res.status).toBe(200);
      expect(data.fallback).toBe(true);

      // The fallback canvas must itself be schema-valid.
      expect(reportCanvasSchema.safeParse(data.canvas).success).toBe(true);
    });

    it('returns blank-canvas fallback when AI output is not valid JSON', async () => {
      mockComplete.mockResolvedValue({
        text: 'Sorry, I cannot generate a report for that.',
        model: 'claude-sonnet-4-6-20251011',
        usage: { inputTokens: 200, outputTokens: 50 },
      });

      const res = await POST(makeRequest(validBody), { params: Promise.resolve({}) });
      const data = await res.json() as { canvas: unknown; fallback: boolean };

      expect(res.status).toBe(200);
      expect(data.fallback).toBe(true);
      expect(reportCanvasSchema.safeParse(data.canvas).success).toBe(true);
    });

    it('blank-canvas fallback uses the requested queryKey', async () => {
      mockComplete.mockResolvedValue({
        text: 'not json',
        model: 'claude-sonnet-4-6-20251011',
        usage: { inputTokens: 100, outputTokens: 10 },
      });

      const body = { ...validBody, queryKey: 'office-list' };
      const res = await POST(makeRequest(body), { params: Promise.resolve({}) });
      const data = await res.json() as { canvas: { dataSources: Array<{ queryKey: string }> }; fallback: boolean };

      expect(data.fallback).toBe(true);
      expect(data.canvas.dataSources[0]?.queryKey).toBe('office-list');
    });
  });

  describe('request validation', () => {
    it('returns 400 when body is missing queryKey', async () => {
      const res = await POST(makeRequest({ columns: validBody.columns }), { params: Promise.resolve({}) });
      expect(res.status).toBe(400);
    });

    it('returns 400 when columns array is empty', async () => {
      const res = await POST(makeRequest({ queryKey: 'beneficiary-list', columns: [] }), { params: Promise.resolve({}) });
      expect(res.status).toBe(400);
    });

    it('returns 400 when body is not valid JSON', async () => {
      const req = new NextRequest('http://localhost/api/reports/ai/suggest-layout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: 'not json at all',
      });
      const res = await POST(req, { params: Promise.resolve({}) });
      expect(res.status).toBe(400);
    });

    it('returns 400 when sampleRows exceeds limit of 10', async () => {
      const body = {
        ...validBody,
        sampleRows: Array.from({ length: 11 }, (_, i) => ({ id: String(i) })),
      };
      const res = await POST(makeRequest(body), { params: Promise.resolve({}) });
      expect(res.status).toBe(400);
    });
  });

  describe('error propagation', () => {
    it('returns 429 when rate limit is exceeded', async () => {
      const { checkAiUserRate } = await import('@/server/auth/rate-limit');
      const { RateLimitError } = await import('@/server/http/errors');
      vi.mocked(checkAiUserRate).mockRejectedValueOnce(new RateLimitError(60));

      const res = await POST(makeRequest(validBody), { params: Promise.resolve({}) });
      expect(res.status).toBe(429);
    });

    it('returns 502 when both Anthropic and OpenAI fallback fail', async () => {
      mockComplete.mockRejectedValue(new Error('openai: upstream API error'));

      const res = await POST(makeRequest(validBody), { params: Promise.resolve({}) });
      expect(res.status).toBe(502);
    });

    it('falls back to OpenAI when Anthropic call fails and OpenAI key is present', async () => {
      // First call (Anthropic) fails, second call (OpenAI fallback) succeeds.
      mockComplete
        .mockRejectedValueOnce(new Error('anthropic: 401 unauthorized'))
        .mockResolvedValueOnce({
          text: JSON.stringify(validCanvas),
          model: 'gpt-4o-2024-08-06',
          usage: { inputTokens: 400, outputTokens: 900 },
        });

      const res = await POST(makeRequest(validBody), { params: Promise.resolve({}) });
      const data = await res.json() as { canvas: unknown; fallback: boolean };

      expect(res.status).toBe(200);
      expect(data.fallback).toBe(false);
      // createProviderClient was called twice (anthropic then openai).
      expect(mockCreateProviderClient).toHaveBeenCalledTimes(2);
      expect(mockCreateProviderClient).toHaveBeenNthCalledWith(1, 'anthropic', 'claude-sonnet-4-6');
      expect(mockCreateProviderClient).toHaveBeenNthCalledWith(2, 'openai', 'gpt-4o');
    });

    it('skips Anthropic and goes straight to OpenAI when no Anthropic key is configured', async () => {
      mockHasProviderKey.mockReturnValue(false);
      mockComplete.mockResolvedValue({
        text: JSON.stringify(validCanvas),
        model: 'gpt-4o-2024-08-06',
        usage: { inputTokens: 350, outputTokens: 800 },
      });

      const res = await POST(makeRequest(validBody), { params: Promise.resolve({}) });
      const data = await res.json() as { canvas: unknown; fallback: boolean };

      expect(res.status).toBe(200);
      expect(data.fallback).toBe(false);
      expect(mockCreateProviderClient).toHaveBeenCalledTimes(1);
      expect(mockCreateProviderClient).toHaveBeenCalledWith('openai', 'gpt-4o');
    });
  });
});
