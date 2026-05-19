/**
 * GET    /api/form-engine/catalogs/[catalogId]  — get a catalog
 * PUT    /api/form-engine/catalogs/[catalogId]  — update (partial, present-in-body semantics)
 * DELETE /api/form-engine/catalogs/[catalogId]  — delete + unlink catalogRef from all forms
 *
 * Casbin: form-engine / read (GET), form-engine / author (PUT, DELETE).
 * Ported from casper-zn45 GET+PUT+DELETE /projects/:id/catalogs/:id.
 *
 * PUT uses present-in-body semantics for `title` and `note` (same as Casper's
 * `__fe_unset__` sentinel): if the key appears in the JSON body (even as null)
 * the field is updated; if absent it is left unchanged.
 *
 * DELETE unlinks any `catalogRef` in every workbench form that referenced this
 * catalog. The form's inline `choiceLists` entry is kept as a runtime fallback.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import {
  getFeCatalog,
  updateFeCatalog,
  deleteFeCatalog,
} from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../../_helpers/fe-auth';

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const updateCatalogSchema = z
  .object({
    name: z.string().min(1).max(200).optional(),
    description: z.string().max(2000).optional(),
    options: z.array(z.record(z.unknown())).optional(),
    aliases: z.array(z.string()).optional(),
    editable: z.boolean().optional(),
    // Present-in-body: if key present (even null) → update.
    title: z.string().max(500).nullable().optional(),
    note: z.string().max(2000).nullable().optional(),
  })
  .strict();

// ─── Handlers ─────────────────────────────────────────────────────────────────

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { catalogId: string };

export async function GET(
  req: NextRequest,
  context: { params: Promise<Params> },
) {
  const auth = await requireFeAuth(req, 'read');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const { catalogId } = await context.params;
    const catalog = await getFeCatalog(ctx, catalogId);
    return json(catalog);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/catalogs/[catalogId]');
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
    const { catalogId } = await context.params;
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    // Validate shape.
    const parsed = updateCatalogSchema.safeParse(raw);
    if (!parsed.success) return fromHttpError(new ValidationError(parsed.error.flatten()));

    // parsed.data preserves present-in-body keys — the repository's
    // `'title' in data` / `'note' in data` checks honour explicit-null clears.
    const catalog = await updateFeCatalog(ctx, catalogId, parsed.data);
    return json(catalog);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'PUT /api/form-engine/catalogs/[catalogId]');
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
    const { catalogId } = await context.params;
    await deleteFeCatalog(ctx, catalogId);
    return json({ ok: true });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'DELETE /api/form-engine/catalogs/[catalogId]');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
