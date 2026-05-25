/**
 * POST /api/form-engine/ai/generate-constraint-message
 *
 * P-FE-6 — Generate user-friendly constraint error messages for a given
 * XLSForm expression. Used inline in the field-detail panel.
 *
 * Casbin: form-engine / author
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z, ZodError } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { requireFeAuth, isAuthError } from '../../_helpers/fe-auth';
import { verifyCsrf } from '@/server/auth/csrf';
import {
  systemPrompt,
  userPrompt,
  outputSchema,
  type GenerateConstraintMessageInput,
} from '@/server/ai/prompts/fe-constraint-message';
import { feAiComplete, stripFence } from '../_helpers/fe-ai';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  constraint: z.string().min(1).max(2000),
  field: z.object({
    key: z.string().min(1).max(100),
    label: z.string().min(1).max(500),
    type: z.string().min(1).max(50),
  }),
  languages: z.array(z.string().min(2).max(10)).min(1).max(20),
}).strict();

export async function POST(req: NextRequest) {
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    verifyCsrf(req);

    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const body = bodySchema.parse(raw);

    const input: GenerateConstraintMessageInput = {
      constraint: body.constraint,
      field: body.field,
      languages: body.languages,
    };

    const rawText = await feAiComplete(ctx, {
      system: systemPrompt,
      user: userPrompt(input),
      promptId: 'P-FE-6',
      feature: 'constraint-message',
      // Headroom for reasoning models (reasoning tokens precede the answer).
      maxTokens: 3_000,
    });

    const text = stripFence(rawText).trim();
    if (!text) throw new ValidationError('ai_empty_response');
    const parsed: unknown = JSON.parse(text);
    const result = outputSchema.parse(parsed);
    return json(result);
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/ai/generate-constraint-message');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
