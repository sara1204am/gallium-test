import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { caseActionBodySchema } from '@/server/http/schemas/case';
import {
  archiveCaseService,
  closeCaseService,
  closePreconditionsService,
  reopenCaseService,
  unarchiveCaseService,
} from '@/server/services/beneficiary-case.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET → precondiciones de cierre. POST {action} → cerrar/reabrir/archivar/desarchivar.
export const GET = withAuth<{ id: string }>(async ({ ctx, params }) =>
  json(await closePreconditionsService(ctx, params.id)),
);

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const body = caseActionBodySchema.parse(raw);
  switch (body.action) {
    case 'close':
      return json(await closeCaseService(ctx, params.id, body.reason));
    case 'reopen':
      return json(await reopenCaseService(ctx, params.id));
    case 'archive':
      return json(await archiveCaseService(ctx, params.id));
    case 'unarchive':
      return json(await unarchiveCaseService(ctx, params.id));
  }
});
