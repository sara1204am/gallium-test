import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { beneficiaryUpdateSchema } from '@/server/http/schemas/beneficiary';
import {
  deleteBeneficiaryService,
  getBeneficiaryService,
  updateBeneficiaryService,
} from '@/server/services/beneficiary.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const { id } = params;
  const includeDeleted = req.nextUrl.searchParams.get('includeDeleted') === '1';
  const row = await getBeneficiaryService(ctx, id, { includeDeleted });
  return json(row);
});

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = beneficiaryUpdateSchema.parse(raw);
  const row = await updateBeneficiaryService(ctx, id, input);
  return json(row);
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  await deleteBeneficiaryService(ctx, id);
  return json({ ok: true });
});
