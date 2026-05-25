/**
 * POST /api/form-engine/ai/catalog-review
 *
 * P-FE-8 (sub-surface B) — AI review of a specific catalog. Returns
 * editable-flag recommendation, duplicate suggestions, and missing options.
 * Maps to Casper's POST /catalogs/:catalogId/ai-review-editable.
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
  reviewSystemPrompt,
  catalogReviewPrompt,
  catalogReviewOutputSchema,
  type CatalogReviewInput,
} from '@/server/ai/prompts/fe-catalogs';
import { feAiComplete, stripFence } from '../_helpers/fe-ai';
import { prisma } from '@/server/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({
  catalogId: z.string().min(1).max(100),
}).strict();

export async function POST(req: NextRequest) {
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    verifyCsrf(req);

    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const { catalogId } = bodySchema.parse(raw);

    // Targeted projection — only the columns the P-FE-8 prompt consumes.
    // REQ-20: authoring catalogs live in `catalog` with the authoring fields on
    // the `fe*` columns (scope='project').
    const catalog = await prisma.catalog.findFirst({
      where: { id: catalogId, scope: 'project' },
      select: { feUid: true, name: true, feEditable: true, feOptions: true, projectId: true },
    });
    if (!catalog) return NextResponse.json({ error: { code: 'catalog_not_found' } }, { status: 404 });

    const project = await prisma.form_engine_project.findFirst({ select: { languages: true } });
    const languages = (project?.languages as string[] | null) ?? ['en'];

    const opts = Array.isArray(catalog.feOptions)
      ? (catalog.feOptions as Array<{ value: string; label: unknown; uid: string }>).map((o) => ({
          value: o.value ?? '',
          label: typeof o.label === 'string' ? o.label : String(o.label ?? ''),
          uid: o.uid ?? '',
        }))
      : [];

    const input: CatalogReviewInput = {
      catalog: {
        // `uid` used as catalog code in the AI prompt (stable identity).
        code: catalog.feUid ?? catalog.name ?? '',
        name: catalog.name ?? '',
        editable: catalog.feEditable ?? false,
        options: opts,
      },
      languages,
    };

    const rawText = await feAiComplete(ctx, {
      system: reviewSystemPrompt,
      user: catalogReviewPrompt(input),
      promptId: 'P-FE-8',
      feature: 'catalog-review',
      maxTokens: 2_000,
    });

    const parsed: unknown = JSON.parse(stripFence(rawText));
    const result = catalogReviewOutputSchema.parse(parsed);
    return json(result);
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/ai/catalog-review');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
