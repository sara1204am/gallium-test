/**
 * GET    /api/form-engine/components/[componentId]  — get a single component
 * PUT    /api/form-engine/components/[componentId]  — update a component
 * DELETE /api/form-engine/components/[componentId]  — delete a component
 *
 * Casbin: form-engine / read (GET), form-engine / author (PUT, DELETE).
 * Ported from casper-zn45 GET+PUT+DELETE /projects/:projectId/components/:componentId.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import { fieldElementSchema } from '@ga10/shared';
import {
  getComponent,
  updateComponentService,
  deleteComponentService,
} from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../../_helpers/fe-auth';

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const updateComponentSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    description: z.string().max(2000).optional(),
    icon: z.string().max(100).optional(),
    color: z.string().max(50).optional(),
    // commonFields update triggers a sync of the general-info-form (server-side).
    commonFields: z.array(fieldElementSchema).optional(),
  })
  .strict();

// ─── Handlers ─────────────────────────────────────────────────────────────────

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { componentId: string };

export async function GET(
  req: NextRequest,
  context: { params: Promise<Params> },
) {
  const auth = await requireFeAuth(req, 'read');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const { componentId } = await context.params;
    const component = await getComponent(ctx, componentId);
    return json(component);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/components/[componentId]');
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
    const { componentId } = await context.params;
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const parsed = updateComponentSchema.safeParse(raw);
    if (!parsed.success) return fromHttpError(new ValidationError(parsed.error.flatten()));

    const component = await updateComponentService(ctx, componentId, parsed.data);
    return json(component);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'PUT /api/form-engine/components/[componentId]');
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
    const { componentId } = await context.params;
    await deleteComponentService(ctx, componentId);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'DELETE /api/form-engine/components/[componentId]');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
