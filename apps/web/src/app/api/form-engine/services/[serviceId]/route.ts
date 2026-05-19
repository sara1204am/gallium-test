/**
 * GET    /api/form-engine/services/[serviceId]  — get a service
 * PUT    /api/form-engine/services/[serviceId]  — update a service (partial)
 * DELETE /api/form-engine/services/[serviceId]  — delete a service + junction rows
 *
 * Casbin: form-engine / read (GET), form-engine / author (PUT, DELETE).
 * Ported from casper-zn45 GET+PUT+DELETE /projects/:id/services/:id.
 *
 * PUT uses present-in-body semantics for nullable branding fields:
 * if 'color' is in the JSON body (even as null), it is updated;
 * if absent, it is left unchanged — matches the Casper `__unset__` sentinel.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import { i18nMapSchema, fieldElementSchema } from '@ga10/shared';
import {
  getService,
  updateServiceService,
  deleteServiceService,
} from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../../_helpers/fe-auth';

// ─── Zod schemas ─────────────────────────────────────────────────────────────

// The update body is intentionally permissive: every field optional.
const updateServiceSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    description: z.string().max(2000).optional(),
    sharedFields: z.array(fieldElementSchema).optional(),
    // Branding: present (even null) ⇒ update; absent ⇒ leave alone.
    color: z.string().max(50).nullable().optional(),
    icon: z.string().max(100).nullable().optional(),
    tabLabel: z.string().max(200).nullable().optional(),
    nameI18n: i18nMapSchema.nullable().optional(),
    tabLabelI18n: i18nMapSchema.nullable().optional(),
    descriptionI18n: i18nMapSchema.nullable().optional(),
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
    const service = await getService(ctx, serviceId);
    return json(service);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/services/[serviceId]');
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

    // Validate shape (strips unknown fields).
    const parsed = updateServiceSchema.safeParse(raw);
    if (!parsed.success) return fromHttpError(new ValidationError(parsed.error.flatten()));

    // parsed.data preserves present-in-body keys (incl. explicit null) — the
    // repository uses `'<field>' in data` checks for the branding sentinels.
    const service = await updateServiceService(ctx, serviceId, parsed.data);
    return json(service);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'PUT /api/form-engine/services/[serviceId]');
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
    const { serviceId } = await context.params;
    await deleteServiceService(ctx, serviceId);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'DELETE /api/form-engine/services/[serviceId]');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
