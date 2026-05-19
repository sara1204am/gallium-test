/**
 * GET    /api/form-engine/workbench-forms   — list forms, optional ?componentId / ?serviceId
 * POST   /api/form-engine/workbench-forms   — create a new workbench form
 * DELETE /api/form-engine/workbench-forms   — bulk-delete non-common-fields forms ("Reset workbench")
 *
 * Casbin: form-engine / read (GET), form-engine / author (POST, DELETE).
 * Ported from casper-zn45 GET+POST+DELETE /projects/:id/workbench-forms.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import { fieldElementSchema, formEngineFormRoleSchema, workbenchFormStatusSchema } from '@ga10/shared';
import {
  listWorkbenchForms,
  createWorkbenchFormService,
  bulkDeleteWorkbenchFormsService,
} from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../_helpers/fe-auth';

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const listFormsQuerySchema = z.object({
  componentId: z.string().optional(),
  serviceId: z.string().optional(),
});

const createWorkbenchFormSchema = z
  .object({
    formId: z.string().max(200).default(''),
    title: z.string().max(400).default(''),
    titleI18n: z.record(z.string()).nullable().optional(),
    componentId: z.string().nullable().optional(),
    serviceId: z.string().nullable().optional(),
    fileName: z.string().max(500).default(''),
    fileSize: z.coerce.number().int().nonnegative().default(0),
    fileType: z.string().max(200).default(''),
    // fileKey: MinIO object key, set after upload (POST /files).
    fileKey: z.string().nullable().optional(),
    status: workbenchFormStatusSchema.default('uploaded'),
    serviceGroup: z.string().nullable().optional(),
    fields: z.array(fieldElementSchema).default([]),
    choiceLists: z.record(z.array(z.unknown())).default({}),
    choiceListMeta: z.record(z.unknown()).default({}),
    detectedType: z.string().nullable().optional(),
    detectedLanguages: z.array(z.string()).nullable().optional(),
    confidence: z.number().nullable().optional(),
    analyzeError: z.string().nullable().optional(),
    role: formEngineFormRoleSchema.default('data-collection'),
    note: z.string().max(2000).nullable().optional(),
  })
  .strict();

// ─── Handlers ─────────────────────────────────────────────────────────────────

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = await requireFeAuth(req, 'read');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const queryParsed = listFormsQuerySchema.safeParse(
      Object.fromEntries(req.nextUrl.searchParams),
    );
    if (!queryParsed.success) {
      return fromHttpError(new ValidationError(queryParsed.error.flatten()));
    }

    const forms = await listWorkbenchForms(ctx, queryParsed.data);
    return json(forms);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/workbench-forms');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  verifyCsrf(req);
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const parsed = createWorkbenchFormSchema.safeParse(raw);
    if (!parsed.success) return fromHttpError(new ValidationError(parsed.error.flatten()));

    const { titleI18n, detectedLanguages, ...rest } = parsed.data;
    const created = await createWorkbenchFormService(ctx, {
      ...rest,
      // The repository's create signature uses `undefined` (not `null`) for
      // these optional JSON columns — normalise the Zod-nullable values.
      ...(titleI18n != null ? { titleI18n } : {}),
      ...(detectedLanguages != null ? { detectedLanguages } : {}),
    });
    return json(created, 201);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/workbench-forms');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  verifyCsrf(req);
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const deleted = await bulkDeleteWorkbenchFormsService(ctx);
    return json({ ok: true, deleted });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'DELETE /api/form-engine/workbench-forms (bulk)');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
