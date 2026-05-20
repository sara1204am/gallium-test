/**
 * GET    /api/form-engine/workbench-forms/[formId]  — get a single workbench form
 * PUT    /api/form-engine/workbench-forms/[formId]  — autosave update (partial)
 * DELETE /api/form-engine/workbench-forms/[formId]  — delete (blocks GI forms)
 *
 * Casbin: form-engine / read (GET), form-engine / author (PUT, DELETE).
 * Ported from casper-zn45 GET+PUT+DELETE /projects/:id/workbench-forms/:id.
 *
 * PUT semantics: only fields present in the body are updated. The `note` field
 * is capped at 2000 chars server-side. Slug renames trigger a duplicate guard.
 * Field UIDs, choice-list UIDs, and commonFieldRef propagation are repository
 * responsibilities (FE-1 territory).
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import {
  fieldElementSchema,
  formEngineFormRoleSchema,
  workbenchFormStatusSchema,
  i18nMapSchema,
  tableColumnDefSchema,
} from '@ga10/shared';
import {
  getWorkbenchForm,
  autosaveWorkbenchForm,
  deleteWorkbenchFormService,
} from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../../_helpers/fe-auth';

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const autosaveFormSchema = z
  .object({
    formId: z.string().max(200).optional(),
    title: z.string().max(400).optional(),
    titleI18n: i18nMapSchema.nullable().optional(),
    componentId: z.string().nullable().optional(),
    serviceId: z.string().nullable().optional(),
    fileKey: z.string().nullable().optional(),
    status: workbenchFormStatusSchema.optional(),
    serviceGroup: z.string().nullable().optional(),
    fields: z.array(fieldElementSchema).optional(),
    choiceLists: z.record(z.array(z.unknown())).optional(),
    choiceListMeta: z.record(z.unknown()).optional(),
    columns: z.array(tableColumnDefSchema).optional(),
    detectedType: z.string().nullable().optional(),
    detectedLanguages: z.array(z.string()).nullable().optional(),
    confidence: z.number().nullable().optional(),
    analyzeError: z.string().nullable().optional(),
    role: formEngineFormRoleSchema.optional(),
    note: z.string().max(2000).nullable().optional(),
  })
  .strict();

// ─── Handlers ─────────────────────────────────────────────────────────────────

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { formId: string };

export async function GET(
  req: NextRequest,
  context: { params: Promise<Params> },
) {
  const auth = await requireFeAuth(req, 'read');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const { formId } = await context.params;
    const form = await getWorkbenchForm(ctx, formId);
    return json(form);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/workbench-forms/[formId]');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<Params> },
) {
  verifyCsrf(req);
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx, claims } = auth;

  try {
    const { formId } = await context.params;
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const parsed = autosaveFormSchema.safeParse(raw);
    if (!parsed.success) return fromHttpError(new ValidationError(parsed.error.flatten()));

    // The repository's autosave signature uses `string[]` (not `string[] |
    // null`) for `detectedLanguages` — drop the key entirely when it is null.
    const { detectedLanguages, ...rest } = parsed.data;
    await autosaveWorkbenchForm(ctx, formId, claims.sub, claims.email, {
      ...rest,
      ...(detectedLanguages != null ? { detectedLanguages } : {}),
    });

    return json({ ok: true });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'PUT /api/form-engine/workbench-forms/[formId]');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<Params> },
) {
  verifyCsrf(req);
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const { formId } = await context.params;
    await deleteWorkbenchFormService(ctx, formId);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'DELETE /api/form-engine/workbench-forms/[formId]');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
