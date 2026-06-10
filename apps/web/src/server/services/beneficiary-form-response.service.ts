// Authenticated staff fill/edit of a beneficiary's assigned Form-Engine forms.
//
// The generic `/api/form-engine/submit` enforces `form:<slug>` WRITE, which the
// staff roles don't hold (they have `form:* read/update`), so this lives under
// the beneficiary forms namespace and is gated on `form:beneficiary:*` update —
// the same scope that assigns forms. Each save creates a new `form_response`
// bound to the beneficiary (`recordModel='beneficiary'`); the latest is the
// current data and prefills the next edit (via the resolver's loadInitialValues).
import { buildResponseSchema, type FormField } from '@ga10/shared';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError, ValidationError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope } from '../auth/office-scope';
import { findBeneficiaryById } from '../repositories/beneficiary.repository';
import { findById as findFormById } from '../repositories/form.repository';

function parseFields(raw: Prisma.JsonValue): FormField[] {
  return Array.isArray(raw) ? (raw as unknown as FormField[]) : [];
}

export async function submitBeneficiaryFormResponse(
  ctx: RequestContext,
  beneficiaryId: string,
  assignmentId: string,
  values: unknown,
): Promise<{ id: string }> {
  if (!(await enforce(ctx.user?.roles ?? [], 'form:beneficiary:*', 'update'))) {
    throw new ForbiddenError('form_submit_denied');
  }

  // Multitenancy: resolve the beneficiary inside the caller's office scope —
  // a cross-tenant id returns 404, never 403.
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const beneficiary = await findBeneficiaryById(ctx.prisma, beneficiaryId, { officeIds });
  if (!beneficiary) throw new NotFoundError(`Beneficiary ${beneficiaryId} not found`);

  const assignment = await ctx.prisma.beneficiary_form_assignment.findFirst({
    where: { id: assignmentId, beneficiaryId },
    select: { id: true, formDefinitionId: true },
  });
  if (!assignment) throw new NotFoundError(`Assignment ${assignmentId} not found`);

  const form = await findFormById(ctx.prisma, assignment.formDefinitionId);
  if (!form) throw new NotFoundError('form_not_found');

  const schema = buildResponseSchema(parseFields(form.fields));
  let parsed: Record<string, unknown>;
  try {
    parsed = schema.parse(values);
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError(e.flatten());
    throw e;
  }

  const created = await ctx.prisma.form_response.create({
    data: {
      formDefinitionId: form.id,
      userId: ctx.user?.id ?? null,
      values: parsed as Prisma.InputJsonValue,
      ipAddress: ctx.ip ?? null,
      status: 'submitted',
      schemaVersion: form.version,
      recordModel: 'beneficiary',
      recordId: beneficiaryId,
    },
    select: { id: true },
  });

  ctx.logger.info({ beneficiaryId, assignmentId, responseId: created.id }, 'beneficiary.form.response.submit');
  return { id: created.id };
}
