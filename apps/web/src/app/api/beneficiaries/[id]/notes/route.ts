import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { noteCreateSchema } from '@/server/http/schemas/beneficiary-note';
import { createNoteService, listNotesService } from '@/server/services/beneficiary-note.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const notes = await listNotesService(ctx, params.id);
  return json({ rows: notes });
});

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = noteCreateSchema.parse(raw);
  const note = await createNoteService(ctx, params.id, input);
  return json(note, 201);
});
