import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as policy from '@/server/ai/providers/policy';

vi.mock('@/server/ai/providers/policy', () => ({
  runVision: vi.fn(),
}));

import { recognizeTemplate } from './template-recognizer';
import { BadRequestError } from '@/server/http/errors';

const promptLogCreate = vi.fn().mockReturnValue(Promise.resolve());

const ctx = {
  requestId: 'r1',
  ip: '127.0.0.1',
  prisma: { ai_prompt_log: { create: promptLogCreate } } as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn() }) } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
};

const SPEC_JSON = JSON.stringify({
  pages: [
    {
      size: 'A4',
      orientation: 'portrait',
      blocks: [
        { id: 'b1', type: 'text', bbox: { x: 0.1, y: 0.05, w: 0.8, h: 0.06 }, role: 'header', text: 'Hola {{nombre}}', confidence: 0.9 },
      ],
    },
  ],
  palette: { primary: '#000', secondary: '#666', background: '#fff' },
  fontFamily: 'sans-serif',
  detectedVariables: ['nombre'],
});

beforeEach(() => {
  vi.mocked(policy.runVision).mockReset();
  promptLogCreate.mockClear();
});

describe('recognizeTemplate', () => {
  it('routes through the provider-policy vision entrypoint (no direct OpenAI client, no hardcoded model)', async () => {
    vi.mocked(policy.runVision).mockResolvedValue({
      text: SPEC_JSON,
      model: 'resolved-by-policy',
      usage: { inputTokens: 100, outputTokens: 200 },
    });

    await recognizeTemplate(ctx as never, 'BASE64DATA', 'image/png');

    expect(policy.runVision).toHaveBeenCalledTimes(1);
    const arg = vi.mocked(policy.runVision).mock.calls[0]?.[0] as { model?: string };
    // The recognizer must NOT pass a hardcoded model — the policy resolves it.
    expect(arg).not.toHaveProperty('model');
  });

  it('writes an ai_prompt_log row tagged reports:recognize-template', async () => {
    vi.mocked(policy.runVision).mockResolvedValue({
      text: SPEC_JSON,
      model: 'resolved-by-policy',
      usage: { inputTokens: 10, outputTokens: 20 },
    });

    await recognizeTemplate(ctx as never, 'BASE64DATA', 'image/png');

    expect(promptLogCreate).toHaveBeenCalledTimes(1);
    const row = promptLogCreate.mock.calls[0]?.[0] as { data: { feature: string; model: string } };
    expect(row.data.feature).toBe('reports:recognize-template');
    expect(row.data.model).toBe('resolved-by-policy');
  });

  it('throws a handled BadRequestError when the model returns non-JSON', async () => {
    vi.mocked(policy.runVision).mockResolvedValue({
      text: 'sorry, I cannot read that document',
      model: 'm',
      usage: { inputTokens: 1, outputTokens: 1 },
    });

    await expect(recognizeTemplate(ctx as never, 'BASE64DATA', 'image/png')).rejects.toBeInstanceOf(
      BadRequestError,
    );
  });

  it('throws a handled BadRequestError when the JSON shape is wrong', async () => {
    vi.mocked(policy.runVision).mockResolvedValue({
      text: '{"pages": [], "palette": "not-an-object"}',
      model: 'm',
      usage: { inputTokens: 1, outputTokens: 1 },
    });

    await expect(recognizeTemplate(ctx as never, 'BASE64DATA', 'image/png')).rejects.toBeInstanceOf(
      BadRequestError,
    );
  });

  it('returns the validated RecognizedSpec on success', async () => {
    vi.mocked(policy.runVision).mockResolvedValue({ text: SPEC_JSON, model: 'gpt-4o', usage: { inputTokens: 10, outputTokens: 20 } });

    const result = await recognizeTemplate(ctx as never, 'AAAA', 'image/png');
    expect(result.pages[0]!.blocks[0]!.type).toBe('text');
    expect(result.detectedVariables).toEqual(['nombre']);
    expect(result.palette.primary).toBe('#000');
  });
});
