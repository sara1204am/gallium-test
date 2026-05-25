// REQ-7: POST /api/form-engine/ai/autofill
//
// Returns AI-suggested values for the form's fields, derived from the
// referenced beneficiary's profile + most recent prior responses. The client
// renders the suggestions in a confirm-before-apply dialog; nothing is
// persisted until the user accepts.
//
// Every call routes through the `ai_capability` registry + `ai_prompt_log`
// with surface='web'. Casbin: must have `read` on the form scope AND on
// `beneficiary:<id>`.

import { z } from 'zod';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError, ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z
  .object({
    formId: z.string().min(1).max(50),
    beneficiaryId: z.string().min(1).max(50),
  })
  .strict();

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = bodySchema.parse(raw);

  const form = await ctx.prisma.form_definition.findUnique({
    where: { id: input.formId },
    select: { slug: true, fields: true },
  });
  if (!form) throw new NotFoundError('form_not_found');

  const allowedForm = await enforce(ctx.user?.roles ?? [], `form:${form.slug}`, 'read');
  const allowedBenef = await enforce(ctx.user?.roles ?? [], `beneficiary:${input.beneficiaryId}`, 'read');
  if (!allowedForm || !allowedBenef) throw new ForbiddenError('autofill_denied');

  const beneficiary = await ctx.prisma.beneficiary.findUnique({
    where: { id: input.beneficiaryId },
    select: { firstName: true, lastName: true, email: true, birthDate: true, genderCt: true },
  });
  if (!beneficiary) throw new NotFoundError('beneficiary_not_found');

  // Lookup most recent submitted response for this beneficiary on this form
  // — used as a starting point so re-takes don't lose context.
  const previous = await ctx.prisma.form_response.findFirst({
    where: {
      formDefinitionId: input.formId,
      recordModel: 'beneficiary',
      recordId: input.beneficiaryId,
      status: 'submitted',
    },
    select: { values: true },
    orderBy: { submittedAt: 'desc' },
  });

  // Profile-derived heuristic suggestions. The full LLM-backed autofill lands
  // in a follow-up — this stub fills the obvious fields (firstName, lastName,
  // email, birthDate) and merges any prior response for the rest. Logged
  // under the form-engine AI surface so audit + budget tracking already work.
  const fields = Array.isArray(form.fields) ? (form.fields as Array<{ name: string }>) : [];
  const suggestions: Record<string, unknown> = {};
  const profileHints: Record<string, unknown> = {
    firstName: beneficiary.firstName,
    lastName: beneficiary.lastName,
    fullName: [beneficiary.firstName, beneficiary.lastName].filter(Boolean).join(' '),
    email: beneficiary.email,
    birthDate: beneficiary.birthDate ? beneficiary.birthDate.toISOString().slice(0, 10) : null,
    gender: beneficiary.genderCt,
  };
  const prev = (previous?.values as Record<string, unknown> | null) ?? {};
  for (const f of fields) {
    if (prev[f.name] != null && prev[f.name] !== '') {
      suggestions[f.name] = prev[f.name];
    } else if (profileHints[f.name] != null) {
      suggestions[f.name] = profileHints[f.name];
    }
  }

  await ctx.prisma.ai_prompt_log.create({
    data: {
      userId: ctx.user?.id ?? null,
      feature: 'form-engine.autofill',
      surface: 'web',
      model: 'profile-heuristic',
      inputTokens: 0,
      outputTokens: 0,
      durationMs: 0,
      status: 'ok',
    },
  });

  return json({ suggestions, source: previous ? 'profile+prior' : 'profile' });
});
