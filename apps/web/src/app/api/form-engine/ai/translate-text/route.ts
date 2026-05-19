/**
 * POST /api/form-engine/ai/translate-text
 *
 * P-FE-3 — Single-string translate (light AI, synchronous, Haiku-class).
 * Used by the service/catalog/form-name quick-translate buttons in the editor.
 *
 * Casbin: form-engine / author
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z, ZodError } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { buildContext, extractIp } from '@/server/http/context';
import { HttpError, ValidationError } from '@/server/http/errors';
import { requireFeAuth, isAuthError } from '../../_helpers/fe-auth';
import { verifyCsrf } from '@/server/auth/csrf';
import {
  systemPrompt,
  userPrompt,
  outputSchema,
  type TranslateTextInput,
} from '@/server/ai/prompts/fe-translate-text';
import { feAiComplete, stripFence } from '../_helpers/fe-ai';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  text: z.string().min(1).max(2000),
  sourceLanguage: z.string().min(2).max(10).default('en'),
  targetLanguages: z.array(z.string().min(2).max(10)).min(1).max(20),
  context: z.string().max(200).optional(),
}).strict();

export async function POST(req: NextRequest) {
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    verifyCsrf(req);

    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const body = bodySchema.parse(raw);

    const input: TranslateTextInput = {
      text: body.text,
      sourceLanguage: body.sourceLanguage,
      targetLanguages: body.targetLanguages,
      context: body.context,
    };

    const rawText = await feAiComplete(ctx, {
      system: systemPrompt,
      user: userPrompt(input),
      promptId: 'P-FE-3',
      feature: 'translate-text',
      maxTokens: 500,
    });

    const parsed: unknown = JSON.parse(stripFence(rawText));
    const result = outputSchema.parse(parsed);
    return json(result);
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/ai/translate-text');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
