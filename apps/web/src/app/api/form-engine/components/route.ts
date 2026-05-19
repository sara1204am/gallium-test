/**
 * GET  /api/form-engine/components  — list all components for the singleton project
 * POST /api/form-engine/components  — create a new component
 *
 * Casbin: form-engine / read (GET), form-engine / author (POST).
 * Ported from casper-zn45 GET+POST /projects/:projectId/components.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import {
  listComponents,
  createComponentService,
} from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../_helpers/fe-auth';

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const createComponentSchema = z
  .object({
    name: z.string().min(1).max(200),
    description: z.string().max(2000).default(''),
    icon: z.string().max(100).default(''),
    color: z.string().max(50).default(''),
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
    const components = await listComponents(ctx);
    return json(components);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/components');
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
    const parsed = createComponentSchema.safeParse(raw);
    if (!parsed.success) return fromHttpError(new ValidationError(parsed.error.flatten()));

    const component = await createComponentService(ctx, parsed.data);
    return json(component, 201);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/components');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
