/**
 * POST /api/form-engine/ai/analyze-catalogs
 *
 * P-FE-8 (sub-surface A) — Scan a workbench form's inline choice lists to
 * identify candidates for promotion to shared catalogs.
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
  detectSystemPrompt,
  analyzeCatalogsPrompt,
  analyzeCatalogsOutputSchema,
  type AnalyzeCatalogsInput,
} from '@/server/ai/prompts/fe-catalogs';
import { feAiComplete, stripFence } from '../_helpers/fe-ai';
import { prisma } from '@/server/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  workbenchFormId: z.string().min(1).max(100),
}).strict();

export async function POST(req: NextRequest) {
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    verifyCsrf(req);

    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const { workbenchFormId } = bodySchema.parse(raw);

    // Targeted projection — only the columns the P-FE-8 prompt consumes.
    const form = await prisma.form_engine_workbench_form.findUnique({
      where: { id: workbenchFormId },
      select: { choiceLists: true, projectId: true },
    });
    if (!form) return NextResponse.json({ error: { code: 'form_not_found' } }, { status: 404 });

    const choiceLists = form.choiceLists as Record<string, Array<{ value: string; label: string }>> ?? {};

    // REQ-20: authoring catalogs live in `catalog` (scope='project').
    const existingCatalogs = await prisma.catalog.findMany({
      where: { scope: 'project', projectId: form.projectId },
      select: { feUid: true, name: true, feOptions: true },
    });

    const project = await prisma.form_engine_project.findFirst({ select: { languages: true } });
    const languages = (project?.languages as string[] | null) ?? ['en'];

    const input: AnalyzeCatalogsInput = {
      choiceLists,
      existingCatalogs: existingCatalogs.map((c) => ({
        code: c.feUid ?? c.name ?? '',
        name: c.name ?? '',
        optionCount: Array.isArray(c.feOptions) ? (c.feOptions as unknown[]).length : 0,
      })),
      languages,
    };

    if (Object.keys(choiceLists).length === 0) {
      return json({ promotionCandidates: [] });
    }

    const rawText = await feAiComplete(ctx, {
      system: detectSystemPrompt,
      user: analyzeCatalogsPrompt(input),
      promptId: 'P-FE-8',
      feature: 'analyze-catalogs',
      maxTokens: 2_000,
    });

    const parsed: unknown = JSON.parse(stripFence(rawText));
    const result = analyzeCatalogsOutputSchema.parse(parsed);
    return json(result);
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/ai/analyze-catalogs');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
