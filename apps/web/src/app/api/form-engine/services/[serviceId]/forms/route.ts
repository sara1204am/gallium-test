/**
 * GET /api/form-engine/services/[serviceId]/forms  — list form IDs assigned to service
 * PUT /api/form-engine/services/[serviceId]/forms  — replace the full form assignment list
 *
 * Casbin: form-engine / read (GET), form-engine / author (PUT).
 * Ported from casper-zn45 GET+PUT /projects/:id/services/:id/forms.
 *
 * Returns an array of workbench-form `id` strings (not uids), sorted by title.
 * PUT is a full replace: existing assignments are deleted and re-created atomically.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import {
  getServiceForms,
  setServiceForms,
} from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../../../_helpers/fe-auth';

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const setServiceFormsSchema = z
  .object({
    formIds: z.array(z.string()).max(500),
  })
  .strict();

// ─── Handlers ─────────────────────────────────────────────────────────────────

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { serviceId: string };

export async function GET(
  req: NextRequest,
  context: { params: Promise<Params> },
) {
  const auth = await requireFeAuth(req, 'read');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const { serviceId } = await context.params;
    const formIds = await getServiceForms(ctx, serviceId);
    return json(formIds);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/services/[serviceId]/forms');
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
  const { ctx } = auth;

  try {
    const { serviceId } = await context.params;
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const parsed = setServiceFormsSchema.safeParse(raw);
    if (!parsed.success) return fromHttpError(new ValidationError(parsed.error.flatten()));

    await setServiceForms(ctx, serviceId, parsed.data.formIds);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'PUT /api/form-engine/services/[serviceId]/forms');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
