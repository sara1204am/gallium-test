import type { RequestContext } from '../http/context';
import { NotFoundError } from '../http/errors';
import { assertBeneficiaryAccess } from './beneficiary-access';
import * as repo from '../repositories/beneficiary-contact.repository';
import type { ContactUpsertInput } from '../http/schemas/contact';

export type { ContactRow } from '../repositories/beneficiary-contact.repository';

export async function listContactsService(ctx: RequestContext, beneficiaryId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');
  return repo.listByBeneficiary(ctx.prisma, beneficiaryId);
}

export async function createContactService(ctx: RequestContext, beneficiaryId: string, input: ContactUpsertInput) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  return ctx.prisma.$transaction(async (tx) => {
    const row = await repo.create(tx, beneficiaryId, input, ctx.user?.id ?? null);
    if (row.primaryContact) await repo.clearOtherPrimaries(tx, beneficiaryId, row.id);
    return row;
  });
}

async function assertContactInBeneficiary(ctx: RequestContext, beneficiaryId: string, contactId: string) {
  const c = await repo.findById(ctx.prisma, contactId);
  if (!c || c.beneficiaryId !== beneficiaryId || c.softDelete) throw new NotFoundError('contact_not_found');
  return c;
}

export async function updateContactService(
  ctx: RequestContext,
  beneficiaryId: string,
  contactId: string,
  input: ContactUpsertInput,
) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  await assertContactInBeneficiary(ctx, beneficiaryId, contactId);
  return ctx.prisma.$transaction(async (tx) => {
    const row = await repo.update(tx, contactId, input);
    if (row.primaryContact) await repo.clearOtherPrimaries(tx, beneficiaryId, row.id);
    return row;
  });
}

export async function deleteContactService(ctx: RequestContext, beneficiaryId: string, contactId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  await assertContactInBeneficiary(ctx, beneficiaryId, contactId);
  return repo.softDelete(ctx.prisma, contactId);
}
