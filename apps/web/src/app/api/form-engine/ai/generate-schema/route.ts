/**
 * POST /api/form-engine/ai/generate-schema
 *
 * P-FE-8 — Generate a list of form fields from a free-text description. Drives
 * the editor toolbar "Generate from prompt" action. Fields are normalized to
 * the canonical FE-0 element shape (validators-nested) before returning.
 *
 * Casbin: form-engine / author
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z, ZodError } from 'zod';
import { normalizeFieldElements } from '@ga10/shared';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { requireFeAuth, isAuthError } from '../../_helpers/fe-auth';
import { verifyCsrf } from '@/server/auth/csrf';
import {
  systemPrompt,
  userPrompt,
  outputSchema,
  type GenerateSchemaInput,
} from '@/server/ai/prompts/fe-generate-schema';
import { feAiComplete, stripFence } from '../_helpers/fe-ai';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  description: z.string().min(1).max(2000),
  languages: z.array(z.string().min(2).max(10)).min(1).max(20).default(['en']),
}).strict();

export async function POST(req: NextRequest) {
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    verifyCsrf(req);

    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const body = bodySchema.parse(raw);

    const input: GenerateSchemaInput = {
      description: body.description,
      languages: body.languages,
    };

    const rawText = await feAiComplete(ctx, {
      system: systemPrompt,
      user: userPrompt(input),
      promptId: 'P-FE-8',
      feature: 'generate-schema',
      maxTokens: 4_000,
    });

    // A reasoning model can exhaust its token budget on reasoning and return
    // empty content — surface that as a clean 400, not a JSON parse 500.
    const text = stripFence(rawText).trim();
    if (!text) throw new ValidationError('ai_empty_response');

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new ValidationError('ai_invalid_response');
    }
    const result = outputSchema.parse(parsed);
    // Coerce to the canonical validators-nested element shape the editor expects.
    return json({ fields: normalizeFieldElements(result.fields) });
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/ai/generate-schema');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
