/**
 * POST /api/form-engine/ai/field-conversation
 *
 * P-FE-7 — Field chat/refine. Multi-turn conversation scoped to a single
 * field in the form editor. Returns a natural-language response plus an
 * optional `patch` object that can be applied to the field with one click.
 *
 * Casbin: form-engine / author
 * Field context is supplied in the request body by the editor (which already
 * holds the loaded field) — no server-side workbench lookup is needed.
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
  type FieldConversationInput,
} from '@/server/ai/prompts/fe-field-conversation';
import { feAiComplete, stripFence } from '../_helpers/fe-ai';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const messageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(4000),
});

const fieldRef = z.object({
  key: z.string().min(1).max(100),
  label: z.string().min(1).max(500),
  type: z.string().min(1).max(50),
  validators: z.record(z.unknown()).optional(),
  relevant: z.string().max(2000).optional(),
  constraint: z.string().max(2000).optional(),
  calculation: z.string().max(2000).optional(),
});

const bodySchema = z.object({
  field: fieldRef,
  formFields: z.array(fieldRef.pick({ key: true, label: true, type: true })).max(200).default([]),
  messages: z.array(messageSchema).min(1).max(20),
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

    const input: FieldConversationInput = {
      field: body.field,
      formFields: body.formFields,
      messages: body.messages,
      languages: body.languages,
    };

    const rawText = await feAiComplete(ctx, {
      system: systemPrompt,
      user: userPrompt(input),
      promptId: 'P-FE-7',
      feature: 'field-conversation',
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
    ctx.logger.error({ err: e }, 'POST /api/form-engine/ai/field-conversation');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
