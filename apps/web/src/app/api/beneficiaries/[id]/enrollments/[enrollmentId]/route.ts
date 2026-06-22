import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { enrollmentActionSchema } from '@/server/http/schemas/case';
import {
  closeEnrollmentService,
  reenrollService,
  updateEnrollmentMetadataService,
} from '@/server/services/center-enrollment.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth<{ id: string; enrollmentId: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const body = enrollmentActionSchema.parse(raw);
  switch (body.action) {
    case 'close':
      return json(await closeEnrollmentService(ctx, params.id, params.enrollmentId, body.reason, body.closureReasonCode));
    case 'reenroll':
      return json(await reenrollService(ctx, params.id, params.enrollmentId));
    case 'update':
      return json(
        await updateEnrollmentMetadataService(ctx, params.id, params.enrollmentId, {
          recommendedBy: body.recommendedBy ?? null,
          notes: body.notes ?? null,
        }),
      );
  }
});
