/**
 * POST /api/form-engine/ai/analyze-common-fields
 *
 * P-FE-4 — Analyse multiple form schemas to suggest common fields for the
 * General Information (role='common-fields') master form.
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
  type CommonFieldsInput,
} from '@/server/ai/prompts/fe-common-fields';
import { feAiComplete, stripFence } from '../_helpers/fe-ai';
import { prisma } from '@/server/prisma';
import type { FieldElement } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  /** Component ID whose forms should be analysed. */
  componentId: z.string().min(1).max(100),
}).strict();

export async function POST(req: NextRequest) {
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    verifyCsrf(req);

    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const { componentId } = bodySchema.parse(raw);

    // Lightweight projection over the component's forms (only the fields the
    // P-FE-4 prompt needs) — a targeted read rather than the full repo DTO.
    const forms = await prisma.form_engine_workbench_form.findMany({
      where: { componentId, status: { not: 'analyzing' } },
      select: { id: true, formId: true, title: true, fields: true },
      take: 20,
    });

    if (forms.length === 0) {
      return json({ suggestedCommonFields: [] });
    }

    // Resolve project languages from the first form's project.
    const project = await prisma.form_engine_project.findFirst({
      select: { languages: true },
    });
    const languages = (project?.languages as string[] | null) ?? ['en'];

    const input: CommonFieldsInput = {
      forms: forms.map((f) => ({
        formId: f.formId,
        title: f.title,
        fields: ((f.fields as unknown as FieldElement[]) ?? [])
          .filter((fld) => fld.type !== 'title')
          .map((fld) => ({
            key: (fld as { key?: string }).key ?? '',
            label: (fld as { label?: string }).label ?? '',
            type: fld.type,
          })),
      })),
      languages,
    };

    const rawText = await feAiComplete(ctx, {
      system: systemPrompt,
      user: userPrompt(input),
      promptId: 'P-FE-4',
      feature: 'common-fields',
      maxTokens: 3_000,
    });

    const parsed: unknown = JSON.parse(stripFence(rawText));
    const result = outputSchema.parse(parsed);
    return json(result);
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/ai/analyze-common-fields');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
