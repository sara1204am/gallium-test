import bcrypt from 'bcryptjs';
import type { RequestContext } from '../http/context';
import { QC_TTL } from '../query-cache';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope, narrowOfficeScope } from '../auth/office-scope';
import type { BulkBeneficiaryInput } from '../http/schemas/beneficiary';
import { embedBeneficiaryQueue } from '../queues/embed-beneficiary.queue';
import { env } from '../env';
import {
  checkEmailExists,
  checkUsernameExists,
  createBeneficiary,
  findBeneficiaryById,
  listBeneficiaries,
  restoreBeneficiary,
  softDeleteBeneficiary,
  updateBeneficiary,
  type BeneficiaryListParams,
  type BeneficiaryRow,
} from '../repositories/beneficiary.repository';

export type { BeneficiaryRow };

export interface BeneficiaryCreateInput {
  firstName: string;
  lastName: string;
  email: string;
  username: string;
  password: string;
  genderCt?: string;
  gradeLevel?: string;
  cityCt?: string;
  teacherCt?: string;
  birthDate?: string;
  photo?: string;
  objectField?: unknown;
  officeId?: string;
  maritalStatusCt?: string;
  educationLevelCt?: string;
  addressCountryCt?: string;
  tags?: string[];
  profilePhotoDmsId?: string | null;
}

export interface BeneficiaryUpdateInput {
  firstName?: string;
  lastName?: string;
  email?: string;
  username?: string;
  password?: string;
  genderCt?: string;
  gradeLevel?: string;
  cityCt?: string;
  teacherCt?: string;
  birthDate?: string;
  photo?: string;
  objectField?: unknown;
  officeId?: string;
  status?: string;
  maritalStatusCt?: string;
  educationLevelCt?: string;
  addressCountryCt?: string;
  tags?: string[];
  profilePhotoDmsId?: string | null;
}

/** Trim + lowercase-dedupe free-form tags (T5: collapse duplicates/whitespace). */
function normalizeTags(tags?: string[]): string[] | undefined {
  if (!tags) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const t = raw.trim();
    const key = t.toLowerCase();
    if (t && !seen.has(key)) { seen.add(key); out.push(t); }
  }
  return out;
}

export async function listBeneficiariesService(
  ctx: RequestContext,
  params: BeneficiaryListParams,
) {
  if (!(await enforce(ctx.user?.roles ?? [], 'beneficiary:*', 'read'))) {
    throw new ForbiddenError('beneficiary_read_denied');
  }
  // Multitenancy: scope the listing to the caller's offices. A client-supplied
  // `officeId` is honoured only when it falls inside that scope — it is never
  // trusted to widen access, and the previous `officeIds[0]` fallback (which
  // ignored every office past the first) is replaced by the full set.
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const officeIds = narrowOfficeScope(scope, params.filters?.officeId);
  params = {
    ...params,
    filters: { ...params.filters, officeId: undefined, officeIds },
  };
  const cacheKey = ctx.qc.key('beneficiary', params);
  // TODO(FN6): apply stripHiddenColumns once role is available here.
  // The role IS available (ctx.user?.roles: string[] — pick highest-privilege),
  // so enforcement would wrap the result below:
  //   const visible = getVisibleColumnsForRole('beneficiaries', role);
  //   return { ...page, rows: stripHiddenColumns(page.rows, visible) };
  // BLOCKED: COLUMN_VISIBILITY.beneficiaries.allColumns in
  // browser-column-permissions.ts uses DataBrowser column ids
  // (name/caseId/category/household/phone/...), NOT the Prisma DTO field names
  // these rows actually carry (firstName/lastName/username/genderCt/.../id).
  // Whitelisting a BeneficiaryRow by those visibleKeys would strip id + every
  // non-coinciding field (only status/office survive), breaking the list rather
  // than just hiding email/phone. Wire this only after the helper config (or a
  // key-space map DTO→columnId) is aligned to the DTO field names.
  return ctx.qc.wrap(cacheKey, QC_TTL.beneficiary, () => listBeneficiaries(ctx.prisma, params));
}

export async function getBeneficiaryService(
  ctx: RequestContext,
  id: string,
  opts: { includeDeleted?: boolean } = {},
): Promise<BeneficiaryRow> {
  if (!(await enforce(ctx.user?.roles ?? [], 'beneficiary:*', 'read'))) {
    throw new ForbiddenError('beneficiary_read_denied');
  }
  // Multitenancy: a scoped caller may only resolve a beneficiary inside its
  // office allowlist — otherwise this is a cross-tenant IDOR read.
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const row = await findBeneficiaryById(ctx.prisma, id, { ...opts, officeIds });
  if (!row) throw new NotFoundError(`Beneficiary ${id} not found`);
  return row;
}

export async function createBeneficiaryService(
  ctx: RequestContext,
  input: BeneficiaryCreateInput,
): Promise<BeneficiaryRow> {
  if (!(await enforce(ctx.user?.roles ?? [], 'beneficiary:*', 'write'))) {
    throw new ForbiddenError('beneficiary_write_denied');
  }
  if (await checkEmailExists(ctx.prisma, input.email)) {
    throw new ConflictError('email_taken');
  }
  if (await checkUsernameExists(ctx.prisma, input.username)) {
    throw new ConflictError('username_taken');
  }

  const passwordHash = await bcrypt.hash(input.password, 12);
  const birthDate = input.birthDate ? new Date(input.birthDate) : undefined;

  const row = await createBeneficiary(ctx.prisma, {
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    username: input.username,
    passwordHash,
    genderCt: input.genderCt,
    gradeLevel: input.gradeLevel,
    cityCt: input.cityCt,
    teacherCt: input.teacherCt,
    birthDate,
    photo: input.photo,
    objectField: input.objectField,
    officeId: input.officeId,
    maritalStatusCt: input.maritalStatusCt,
    educationLevelCt: input.educationLevelCt,
    addressCountryCt: input.addressCountryCt,
    tags: normalizeTags(input.tags),
    profilePhotoDmsId: input.profilePhotoDmsId,
  });

  ctx.logger.info({ id: row.id, email: row.email }, 'beneficiary.create');
  ctx.qc.invalidate('beneficiary').catch((err) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  if (env.QUEUE_EMBED_BENEFICIARY_ENABLED) {
    embedBeneficiaryQueue.add('embed', { beneficiaryId: row.id }).catch((err) =>
      ctx.logger.warn({ err, id: row.id }, 'embed-beneficiary: enqueue failed'),
    );
  }
  return row;
}

export async function updateBeneficiaryService(
  ctx: RequestContext,
  id: string,
  input: BeneficiaryUpdateInput,
): Promise<BeneficiaryRow> {
  if (!(await enforce(ctx.user?.roles ?? [], 'beneficiary:*', 'write'))) {
    throw new ForbiddenError('beneficiary_write_denied');
  }
  // Multitenancy: resolve the target inside the caller's office scope.
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const existing = await findBeneficiaryById(ctx.prisma, id, { officeIds });
  if (!existing) throw new NotFoundError(`Beneficiary ${id} not found`);

  // Re-assigning a beneficiary to another office is a cross-tenant operation
  // A scoped caller may not move a record into an
  // office outside its own scope.
  if (input.officeId && officeIds && !officeIds.includes(input.officeId)) {
    throw new ForbiddenError('beneficiary_office_reassign_denied');
  }

  if (input.email && input.email !== existing.email) {
    if (await checkEmailExists(ctx.prisma, input.email, id)) {
      throw new ConflictError('email_taken');
    }
  }
  if (input.username && input.username !== existing.username) {
    if (await checkUsernameExists(ctx.prisma, input.username, id)) {
      throw new ConflictError('username_taken');
    }
  }

  const passwordHash = input.password ? await bcrypt.hash(input.password, 12) : undefined;
  const birthDate = input.birthDate ? new Date(input.birthDate) : undefined;

  const row = await updateBeneficiary(ctx.prisma, id, {
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    username: input.username,
    passwordHash,
    genderCt: input.genderCt,
    gradeLevel: input.gradeLevel,
    cityCt: input.cityCt,
    teacherCt: input.teacherCt,
    birthDate,
    photo: input.photo,
    objectField: input.objectField,
    officeId: input.officeId,
    status: input.status,
    maritalStatusCt: input.maritalStatusCt,
    educationLevelCt: input.educationLevelCt,
    addressCountryCt: input.addressCountryCt,
    tags: normalizeTags(input.tags),
    profilePhotoDmsId: input.profilePhotoDmsId,
  });

  ctx.logger.info({ id, changes: Object.keys(input) }, 'beneficiary.update');
  ctx.qc.invalidate('beneficiary').catch((err) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  if (env.QUEUE_EMBED_BENEFICIARY_ENABLED) {
    embedBeneficiaryQueue.add('embed', { beneficiaryId: id }).catch((err) =>
      ctx.logger.warn({ err, id }, 'embed-beneficiary: enqueue failed'),
    );
  }
  return row;
}

export async function deleteBeneficiaryService(
  ctx: RequestContext,
  id: string,
): Promise<void> {
  if (!(await enforce(ctx.user?.roles ?? [], 'beneficiary:*', 'delete'))) {
    throw new ForbiddenError('beneficiary_delete_denied');
  }
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const existing = await findBeneficiaryById(ctx.prisma, id, { officeIds });
  if (!existing) throw new NotFoundError(`Beneficiary ${id} not found`);
  await softDeleteBeneficiary(ctx.prisma, id);
  ctx.qc.invalidate('beneficiary').catch((err) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  ctx.logger.info({ id }, 'beneficiary.softDelete');
}

export async function restoreBeneficiaryService(
  ctx: RequestContext,
  id: string,
): Promise<void> {
  if (!(await enforce(ctx.user?.roles ?? [], 'beneficiary:*', 'delete'))) {
    throw new ForbiddenError('beneficiary_delete_denied');
  }
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const existing = await findBeneficiaryById(ctx.prisma, id, { includeDeleted: true, officeIds });
  if (!existing) throw new NotFoundError(`Beneficiary ${id} not found`);
  await restoreBeneficiary(ctx.prisma, id);
  ctx.qc.invalidate('beneficiary').catch((err) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  ctx.logger.info({ id }, 'beneficiary.restore');
}

export async function bulkBeneficiaryService(
  ctx: RequestContext,
  roles: string[],
  input: BulkBeneficiaryInput,
): Promise<{ affected: number }> {
  if (!(await enforce(roles, 'beneficiary:*', 'write'))) {
    throw new ForbiddenError('beneficiary_write_denied');
  }

  // Deny all on first denied: verify all records are accessible
  const officeScoped = !(await enforce(roles, 'beneficiary:*', 'admin').catch(() => false));
  if (officeScoped && ctx.user?.officeIds?.length) {
    const denied = await ctx.prisma.beneficiary.count({
      where: { id: { in: input.ids }, officeId: { notIn: ctx.user.officeIds } },
    });
    if (denied > 0) throw new ForbiddenError('bulk_office_mismatch');
  }

  switch (input.type) {
    case 'delete':
      await ctx.prisma.beneficiary.updateMany({
        where: { id: { in: input.ids }, softDelete: false },
        data: { softDelete: true },
      });
      break;
    case 'assign_office':
      await ctx.prisma.beneficiary.updateMany({
        where: { id: { in: input.ids } },
        data: { officeId: input.officeId },
      });
      break;
    case 'update_status':
      await ctx.prisma.beneficiary.updateMany({
        where: { id: { in: input.ids } },
        data: { status: input.status },
      });
      break;
  }

  return { affected: input.ids.length };
}
