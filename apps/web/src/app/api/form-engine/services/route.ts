/**
 * GET  /api/form-engine/services  — list services, optional ?componentId filter
 * POST /api/form-engine/services  — create a service
 *
 * Casbin: form-engine / read (GET), form-engine / author (POST).
 * Ported from casper-zn45 GET+POST /projects/:id/services.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import {
  listServices,
  createServiceService,
} from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../_helpers/fe-auth';

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const listServicesQuerySchema = z.object({
  componentId: z.string().optional(),
});

const createServiceSchema = z
  .object({
    name: z.string().min(1).max(200),
    description: z.string().max(2000).default(''),
    componentId: z.string().nullable().optional(),
    color: z.string().nullable().optional(),
    icon: z.string().nullable().optional(),
    tabLabel: z.string().nullable().optional(),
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
    const queryParsed = listServicesQuerySchema.safeParse(
      Object.fromEntries(req.nextUrl.searchParams),
    );
    if (!queryParsed.success) {
      return fromHttpError(new ValidationError(queryParsed.error.flatten()));
    }

    const services = await listServices(ctx, queryParsed.data.componentId);
    return json(services);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/services');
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
    const parsed = createServiceSchema.safeParse(raw);
    if (!parsed.success) return fromHttpError(new ValidationError(parsed.error.flatten()));

    const service = await createServiceService(ctx, parsed.data);
    return json(service, 201);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/services');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
