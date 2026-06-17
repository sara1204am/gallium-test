import type { RequestContext } from '../http/context';
import { NotFoundError } from '../http/errors';
import { assertBeneficiaryAccess } from './beneficiary-access';
import * as repo from '../repositories/enrollment-note.repository';
import type { EnrollmentNoteRow } from '../repositories/enrollment-note.repository';
import * as enrollRepo from '../repositories/center-enrollment.repository';

export interface EnrollmentNoteDto {
  id: string;
  enrollmentId: string;
  body: string;
  author: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

function mapNote(row: EnrollmentNoteRow): EnrollmentNoteDto {
  const author = row.author
    ? [row.author.firstName, row.author.lastName].filter(Boolean).join(' ') || 'Unknown'
    : 'System';
  return {
    id: row.id,
    enrollmentId: row.enrollmentId,
    body: row.body,
    author,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function assertEnrollment(ctx: RequestContext, beneficiaryId: string, enrollmentId: string) {
  const e = await enrollRepo.findById(ctx.prisma, enrollmentId);
  if (!e || e.beneficiaryId !== beneficiaryId) throw new NotFoundError('enrollment_not_found');
  return e;
}

export async function listNotesByEnrollmentService(ctx: RequestContext, beneficiaryId: string, enrollmentId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');
  await assertEnrollment(ctx, beneficiaryId, enrollmentId);
  const rows = await repo.listByEnrollment(ctx.prisma, enrollmentId);
  return rows.map(mapNote);
}

export async function listNotesByCaseService(ctx: RequestContext, beneficiaryId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');
  const rows = await repo.listByBeneficiary(ctx.prisma, beneficiaryId);
  return rows.map(mapNote);
}

export async function createNoteService(
  ctx: RequestContext,
  beneficiaryId: string,
  enrollmentId: string,
  body: string,
) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  await assertEnrollment(ctx, beneficiaryId, enrollmentId);
  const row = await repo.create(ctx.prisma, { enrollmentId, body, createdBy: ctx.user?.id ?? null });
  return mapNote(row);
}

export async function updateNoteService(ctx: RequestContext, beneficiaryId: string, noteId: string, body: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  const existing = await repo.findById(ctx.prisma, noteId);
  if (!existing) throw new NotFoundError('note_not_found');
  await assertEnrollment(ctx, beneficiaryId, existing.enrollmentId);
  const row = await repo.update(ctx.prisma, noteId, body);
  return mapNote(row);
}

export async function deleteNoteService(ctx: RequestContext, beneficiaryId: string, noteId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  const existing = await repo.findById(ctx.prisma, noteId);
  if (!existing) throw new NotFoundError('note_not_found');
  await assertEnrollment(ctx, beneficiaryId, existing.enrollmentId);
  await repo.softDelete(ctx.prisma, noteId);
}
