import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { enrollmentNoteUpdateSchema } from '@/server/http/schemas/case';
import { deleteNoteService, updateNoteService } from '@/server/services/enrollment-note.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth<{ id: string; enrollmentId: string; noteId: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { body } = enrollmentNoteUpdateSchema.parse(raw);
  return json(await updateNoteService(ctx, params.id, params.noteId, body));
});

export const DELETE = withAuth<{ id: string; enrollmentId: string; noteId: string }>(async ({ ctx, params }) => {
  await deleteNoteService(ctx, params.id, params.noteId);
  return json({ ok: true });
});
