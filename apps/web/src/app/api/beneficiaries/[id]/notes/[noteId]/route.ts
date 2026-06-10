import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { noteUpdateSchema } from '@/server/http/schemas/beneficiary-note';
import { deleteNoteService, updateNoteService } from '@/server/services/beneficiary-note.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth<{ id: string; noteId: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = noteUpdateSchema.parse(raw);
  const note = await updateNoteService(ctx, params.id, params.noteId, input);
  return json(note);
});

export const DELETE = withAuth<{ id: string; noteId: string }>(async ({ ctx, params }) => {
  await deleteNoteService(ctx, params.id, params.noteId);
  return json({ ok: true });
});
