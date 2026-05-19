/**
 * GET  /api/form-engine/catalogs   — list catalogs, optional ?componentId filter
 * POST /api/form-engine/catalogs   — create a catalog (mints stable uid + option uids)
 *
 * Casbin: form-engine / read (GET), form-engine / author (POST).
 * Ported from casper-zn45 GET+POST /projects/:id/catalogs.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import {
  listFeCatalogs,
  createFeCatalog,
} from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../_helpers/fe-auth';

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const listCatalogsQuerySchema = z.object({
  componentId: z.string().optional(),
});

const createCatalogSchema = z
  .object({
    name: z.string().min(1).max(200),
    description: z.string().max(2000).default(''),
    options: z.array(z.record(z.unknown())).default([]),
    componentId: z.string().nullable().optional(),
    aliases: z.array(z.string()).default([]),
    title: z.string().max(500).nullable().optional(),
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
    const queryParsed = listCatalogsQuerySchema.safeParse(
      Object.fromEntries(req.nextUrl.searchParams),
    );
    if (!queryParsed.success) {
      return fromHttpError(new ValidationError(queryParsed.error.flatten()));
    }

    const catalogs = await listFeCatalogs(ctx, queryParsed.data.componentId);
    return json(catalogs);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/catalogs');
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
    const parsed = createCatalogSchema.safeParse(raw);
    if (!parsed.success) return fromHttpError(new ValidationError(parsed.error.flatten()));

    const catalog = await createFeCatalog(ctx, parsed.data);
    return json(catalog, 201);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/catalogs');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
