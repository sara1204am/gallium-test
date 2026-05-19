import { NextResponse } from 'next/server';
import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import {
  listPresetsService,
  createPresetService,
  deletePresetService,
} from '@/server/services/browser-preset.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createSchema = z.object({
  moduleId: z.string().min(1).max(100),
  name: z.string().min(1).max(100),
  filters: z.record(z.unknown()).default({}),
  sort: z.object({ field: z.string(), dir: z.enum(['asc', 'desc']) }).optional(),
  hiddenColumns: z.array(z.string()).default([]),
  isDefault: z.boolean().default(false),
});

const deleteSchema = z.object({
  id: z.string().max(50),
});

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const moduleId = req.nextUrl.searchParams.get('moduleId') ?? '';
  if (!moduleId) return NextResponse.json({ error: { code: 'module_id_required' } }, { status: 400 });
  const presets = await listPresetsService(ctx, claims.sub, moduleId);
  return json(presets);
});

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const input = createSchema.parse(await req.json().catch(() => { throw new ValidationError('invalid_json'); }));
  const preset = await createPresetService(ctx, { userId: claims.sub, ...input });
  return json(preset, 201);
});

export const DELETE = withAuth(async ({ req, ctx, claims }) => {
  const input = deleteSchema.parse(await req.json().catch(() => { throw new ValidationError('invalid_json'); }));
  await deletePresetService(ctx, input.id, claims.sub);
  return json({ ok: true });
});
