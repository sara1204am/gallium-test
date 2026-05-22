/**
 * POST /api/form-engine/ai/generate-expression
 *
 * P-FE-5 — Generate an XLSForm XPath expression from a natural-language
 * description. Used by the expression editor in the form editor panel.
 *
 * Casbin: form-engine / author
 * Field context is supplied in the request body by the editor — no
 * server-side workbench lookup is needed.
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
  type GenerateExpressionInput,
} from '@/server/ai/prompts/fe-generate-expression';
import { feAiComplete, stripFence } from '../_helpers/fe-ai';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const fieldRef = z.object({
  key: z.string().min(1).max(100),
  label: z.string().min(1).max(500),
  type: z.string().min(1).max(50),
});

const bodySchema = z.object({
  description: z.string().min(1).max(1000),
  expressionType: z.enum(['constraint', 'relevant', 'calculation']),
  targetField: fieldRef,
  otherFields: z.array(fieldRef).max(100).default([]),
}).strict();

export async function POST(req: NextRequest) {
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    verifyCsrf(req);

    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const body = bodySchema.parse(raw);

    const input: GenerateExpressionInput = {
      description: body.description,
      expressionType: body.expressionType,
      targetField: body.targetField,
      otherFields: body.otherFields,
    };

    const rawText = await feAiComplete(ctx, {
      system: systemPrompt,
      user: userPrompt(input),
      promptId: 'P-FE-5',
      feature: 'generate-expression',
      // Headroom for reasoning models, which spend part of the budget on
      // reasoning tokens before emitting the JSON answer.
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
    ctx.logger.error({ err: e }, 'POST /api/form-engine/ai/generate-expression');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
