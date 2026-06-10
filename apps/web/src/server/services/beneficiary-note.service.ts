// Beneficiary page-wide sticky notes (N1–N9). Notes are shared with everyone
// who can manage the beneficiary (its office team + admins); access is gated by
// resolving the parent beneficiary inside the caller's office scope — a
// cross-tenant id returns 404 (IDOR prevention), never 403.
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope } from '../auth/office-scope';
import { findBeneficiaryById } from '../repositories/beneficiary.repository';
import * as repo from '../repositories/beneficiary-note.repository';
import type { BeneficiaryNoteRow } from '../repositories/beneficiary-note.repository';
import type {
  NoteBulkPositionInput,
  NoteCreateInput,
  NoteUpdateInput,
} from '../http/schemas/beneficiary-note';

export interface NoteDto {
  id: string;
  beneficiaryId: string;
  body: string;
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  author: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

function mapNote(row: BeneficiaryNoteRow): NoteDto {
  const author = row.author
    ? [row.author.firstName, row.author.lastName].filter(Boolean).join(' ') || 'Unknown'
    : 'System';
  return {
    id: row.id,
    beneficiaryId: row.beneficiaryId,
    body: row.body,
    color: row.color,
    x: row.x,
    y: row.y,
    w: row.w,
    h: row.h,
    zIndex: row.zIndex,
    author,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// Resolve the parent beneficiary inside the caller's office scope. Reuses the
// `beneficiary:*` perm (DECISION: the dashboard ACL does not seed a dedicated
// `beneficiary:note:write` resource; gating notes on beneficiary read/write
// keeps office-scope correct without a policy migration).
async function assertBeneficiaryAccess(ctx: RequestContext, beneficiaryId: string, action: 'read' | 'write') {
  if (!(await enforce(ctx.user?.roles ?? [], 'beneficiary:*', action))) {
    throw new ForbiddenError(`beneficiary_${action}_denied`);
  }
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const beneficiary = await findBeneficiaryById(ctx.prisma, beneficiaryId, { officeIds });
  if (!beneficiary) throw new NotFoundError(`Beneficiary ${beneficiaryId} not found`);
}

async function assertNoteInBeneficiary(ctx: RequestContext, beneficiaryId: string, noteId: string): Promise<BeneficiaryNoteRow> {
  const note = await repo.findNoteById(ctx.prisma, noteId);
  if (!note || note.beneficiaryId !== beneficiaryId) throw new NotFoundError(`Note ${noteId} not found`);
  return note;
}

export async function listNotesService(ctx: RequestContext, beneficiaryId: string): Promise<NoteDto[]> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');
  const rows = await repo.listNotes(ctx.prisma, beneficiaryId);
  return rows.map(mapNote);
}

export async function createNoteService(
  ctx: RequestContext,
  beneficiaryId: string,
  input: NoteCreateInput,
): Promise<NoteDto> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  const zIndex = (await repo.maxZIndex(ctx.prisma, beneficiaryId)) + 1;
  const row = await repo.createNote(ctx.prisma, {
    beneficiaryId,
    body: input.body,
    color: input.color,
    x: input.x,
    y: input.y,
    w: input.w,
    h: input.h,
    zIndex,
    createdBy: ctx.user?.id ?? null,
  });
  ctx.logger.info({ beneficiaryId, noteId: row.id }, 'beneficiary.note.create');
  return mapNote(row);
}

export async function updateNoteService(
  ctx: RequestContext,
  beneficiaryId: string,
  noteId: string,
  input: NoteUpdateInput,
): Promise<NoteDto> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  await assertNoteInBeneficiary(ctx, beneficiaryId, noteId);
  // Bring-to-front: the client signals intent; the server resolves MAX+1 so two
  // tabs can't fight over a stale ceiling.
  const data: Parameters<typeof repo.updateNote>[2] = {
    body: input.body,
    color: input.color,
    x: input.x,
    y: input.y,
    w: input.w,
    h: input.h,
  };
  if (input.zIndex !== undefined) {
    data.zIndex = (await repo.maxZIndex(ctx.prisma, beneficiaryId)) + 1;
  }
  const row = await repo.updateNote(ctx.prisma, noteId, data);
  return mapNote(row);
}

export async function deleteNoteService(
  ctx: RequestContext,
  beneficiaryId: string,
  noteId: string,
): Promise<void> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  await assertNoteInBeneficiary(ctx, beneficiaryId, noteId);
  await repo.softDeleteNote(ctx.prisma, noteId);
  ctx.logger.info({ beneficiaryId, noteId }, 'beneficiary.note.softDelete');
}

export async function bulkPositionService(
  ctx: RequestContext,
  beneficiaryId: string,
  input: NoteBulkPositionInput,
): Promise<NoteDto[]> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  // Only touch notes that actually belong to this beneficiary (defends against
  // a client mixing ids across beneficiaries).
  const owned = new Set((await repo.listNotes(ctx.prisma, beneficiaryId)).map((n) => n.id));
  const valid = input.notes.filter((n) => owned.has(n.id));
  if (valid.length === 0) return [];
  await ctx.prisma.$transaction(
    valid.map((n) =>
      ctx.prisma.beneficiary_note.update({
        where: { id: n.id },
        data: { x: n.x, y: n.y, ...(n.w !== undefined && { w: n.w }), ...(n.h !== undefined && { h: n.h }) },
      }),
    ),
  );
  const rows = await repo.listNotes(ctx.prisma, beneficiaryId);
  return rows.map(mapNote);
}
