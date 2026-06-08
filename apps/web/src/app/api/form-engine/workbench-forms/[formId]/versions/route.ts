/**
 * GET  /api/form-engine/workbench-forms/[formId]/versions  — list snapshots, newest first
 * POST /api/form-engine/workbench-forms/[formId]/versions  — snapshot the current state
 *
 * Each GET entry carries metadata + fieldCount (no full payload). POST mints
 * the next version number, computes a shallow change-summary, and persists it.
 *
 * Casbin: form-engine / read (GET), form-engine / author (POST).
 */

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { snapshotFormSchema } from '@/server/http/schemas/form-engine';
import {
  listFormVersions,
  snapshotFormService,
} from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { formId: string };

export const GET = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'read');
  const versions = await listFormVersions(ctx, params.formId);
  return json(versions);
}, { csrf: false });

export const POST = withAuth<Params>(async ({ req, claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  // Snapshot may be triggered with no body (all fields optional) — tolerate an
  // empty/missing body by defaulting to {} rather than failing on invalid JSON.
  const raw = await req.json().catch(() => ({}));
  const input = snapshotFormSchema.parse(raw);
  const result = await snapshotFormService(ctx, params.formId, {
    notes: input.notes,
    label: input.label,
    createdBy: claims.sub,
  });
  return json({ ...result, formId: params.formId }, 201);
});
