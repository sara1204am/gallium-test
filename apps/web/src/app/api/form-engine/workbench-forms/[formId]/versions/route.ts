/**
 * GET  /api/form-engine/workbench-forms/[formId]/versions  — list snapshots, newest first
 * POST /api/form-engine/workbench-forms/[formId]/versions  — snapshot the current state
 *
 * Casbin: form-engine / read (GET), form-engine / author (POST).
 * Ported from casper-zn45 GET+POST /form-versions/:formId.
 *
 * Each GET entry carries metadata + fieldCount (no full payload).
 * POST mints the next version number, computes a shallow change-summary
 * (added/removed/renamed/modified fields), and persists the snapshot.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import {
  listFormVersions,
  snapshotFormService,
} from '@/server/services/form-engine/authoring.service';
import { requireFeAuth, isAuthError } from '../../../_helpers/fe-auth';

// ─── Zod schemas ─────────────────────────────────────────────────────────────

const createVersionSchema = z
  .object({
    notes: z.string().max(2000).default(''),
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
    const versions = await listFormVersions(ctx, formId);
    return json(versions);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/workbench-forms/[formId]/versions');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<Params> },
) {
  verifyCsrf(req);
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const { formId } = await context.params;
    const raw = await req.json().catch(() => ({}));
    const parsed = createVersionSchema.safeParse(raw);
    if (!parsed.success) return fromHttpError(new ValidationError(parsed.error.flatten()));

    const result = await snapshotFormService(ctx, formId, parsed.data.notes);
    return json({ ...result, formId }, 201);
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/workbench-forms/[formId]/versions');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
