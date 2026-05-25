// REQ-7: POST /api/form-engine/ai/summary
//
// Returns a natural-language summary of a completed form response, surfaced
// in `view` and `summary` modes. The full LLM-backed summary lands as a
// follow-up; this stub assembles a deterministic synopsis from the response
// values so the renderer wiring is already exercised.

import { z } from 'zod';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError, ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({ responseId: z.string().min(1).max(50) }).strict();

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = bodySchema.parse(raw);

  const response = await ctx.prisma.form_response.findUnique({
    where: { id: input.responseId },
    select: {
      values: true,
      submittedAt: true,
      formDefinition: { select: { slug: true, name: true, fields: true } },
    },
  });
  if (!response) throw new NotFoundError('response_not_found');

  const allowed = await enforce(
    ctx.user?.roles ?? [],
    `form:${response.formDefinition.slug}`,
    'read',
  );
  if (!allowed) throw new ForbiddenError('summary_denied');

  const fields = Array.isArray(response.formDefinition.fields)
    ? (response.formDefinition.fields as Array<{ name: string; label?: string }>)
    : [];
  const values = (response.values as Record<string, unknown> | null) ?? {};
  const summaryLines = fields
    .map((f) => {
      const v = values[f.name];
      if (v == null || v === '') return null;
      const display = Array.isArray(v) ? v.map(String).join(', ') : String(v);
      return `${f.label ?? f.name}: ${display}`;
    })
    .filter(Boolean) as string[];

  const summary = [
    `${response.formDefinition.name} submitted ${response.submittedAt.toISOString().slice(0, 10)}.`,
    ...summaryLines.slice(0, 8),
  ].join(' • ');

  await ctx.prisma.ai_prompt_log.create({
    data: {
      userId: ctx.user?.id ?? null,
      feature: 'form-engine.summary',
      surface: 'web',
      model: 'deterministic-stub',
      inputTokens: 0,
      outputTokens: 0,
      durationMs: 0,
      status: 'ok',
    },
  });

  return json({ summary, lineCount: summaryLines.length });
});
