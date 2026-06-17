import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { enrollmentNoteCreateSchema } from '@/server/http/schemas/case';
import { createNoteService, listNotesByEnrollmentService } from '@/server/services/enrollment-note.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string; enrollmentId: string }>(async ({ ctx, params }) =>
  json({ rows: await listNotesByEnrollmentService(ctx, params.id, params.enrollmentId) }),
);

export const POST = withAuth<{ id: string; enrollmentId: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { body } = enrollmentNoteCreateSchema.parse(raw);
  return json(await createNoteService(ctx, params.id, params.enrollmentId, body), 201);
});
