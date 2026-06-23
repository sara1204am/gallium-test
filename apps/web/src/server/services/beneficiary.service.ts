import bcrypt from 'bcryptjs';
import type { RequestContext } from '../http/context';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope, narrowOfficeScope } from '../auth/office-scope';
import { createListService } from './_list/create-list-service';
import { collectAllRows, pickExportColumns, type ExportColumn } from './_list/list-export';
import { getRuntimeValue } from '../system-settings/runtime';
import { getHiddenColumnsForRole, pickEffectiveRole } from './browser-column-permissions';
import { parseSort, decodeFilterParam } from '../http/schemas/list-query';
import { findCatalogByCode, findItemsByCatalog } from '../repositories/catalog.repository';
import type { BulkBeneficiaryInput, BeneficiaryListQuery, BeneficiaryExportQuery } from '../http/schemas/beneficiary';
import { embedBeneficiaryQueue } from '../queues/embed-beneficiary.queue';
import { env } from '../env';
import {
  checkEmailExists,
  checkUsernameExists,
  createBeneficiary,
  findBeneficiaryById,
  listBeneficiaries,
  restoreBeneficiary,
  updateBeneficiary,
  type BeneficiaryListParams,
  type BeneficiaryRow,
} from '../repositories/beneficiary.repository';
import { setBeneficiaryStatus } from './beneficiary-status.service';
import { allocateCaseCode } from './case-code';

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
  caseType?: string;
  assignedWorkerId?: string | null;
  referralDate?: string;
  riskLevelCt?: string;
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
  caseType?: string;
  assignedWorkerId?: string | null;
  referralDate?: string;
  riskLevelCt?: string;
}

/**
 * Assert that `assignedWorkerId` belongs to the beneficiary's office.
 * Only runs when both values are non-null/undefined. Throws BadRequestError
 * with code 'assigned_worker_not_in_office' otherwise.
 * This is deliberately lenient: if officeId is absent we skip the check
 * (beneficiaries without an office are not office-scoped).
 */
async function assertWorkerInOffice(
  prisma: RequestContext['prisma'],
  assignedWorkerId: string | null | undefined,
  officeId: string | null | undefined,
): Promise<void> {
  if (!assignedWorkerId || !officeId) return;
  const link = await prisma.user_office.findFirst({
    where: { userId: assignedWorkerId, officeId, softDelete: false },
    select: { userId: true },
  });
  if (!link) throw new BadRequestError('assigned_worker_not_in_office');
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

/**
 * List beneficiaries. Built from the shared list-service factory: ACL enforce →
 * office-scope resolution → cache → repository. Multitenancy: a client-supplied
 * `officeId` is honoured only when inside the caller's scope (never widens access).
 * Column ACL stripping (E1) is layered in the factory by `columnModule`.
 */
export const listBeneficiariesService = createListService<BeneficiaryListQuery, BeneficiaryRow, BeneficiaryListParams>({
  resource: 'beneficiary:*',
  cacheEntity: 'beneficiary',
  ttlSettingKey: 'cache_ttl_beneficiary',
  columnModule: 'beneficiaries',
  buildParams: ({ query, scope, sort, filterGroups }) => ({
    cursor: query.cursor,
    limit: query.limit,
    sort,
    filterGroups,
    filters: {
      search: query.search,
      status: query.status,
      genderCt: query.genderCt,
      officeId: undefined,
      officeIds: narrowOfficeScope(scope, query.officeId),
    },
  }),
  repoList: listBeneficiaries,
});

/** Build a `code → localized label` map for a catalog (server-side resolution). */
async function catalogLabelMap(
  ctx: RequestContext,
  code: string,
  locale: string,
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const catalog = await findCatalogByCode(ctx.prisma, code);
  if (!catalog) return map;
  const items = await findItemsByCatalog(ctx.prisma, catalog.id);
  for (const it of items) {
    map.set(it.code, it.labelTranslations?.[locale] ?? it.label ?? it.code);
  }
  return map;
}

export interface BeneficiaryExportResult {
  columns: ExportColumn<BeneficiaryRow>[];
  rows: BeneficiaryRow[];
  capped: boolean;
}

/**
 * Export the FULL beneficiary dataset (every page, capped) honoring sort,
 * search, simple filters, advanced filter groups, office scope, and column ACL.
 * Catalog fields are resolved to localized labels server-side. The route
 * serializes the returned columns/rows to CSV/XLSX.
 */
export async function exportBeneficiariesService(
  ctx: RequestContext,
  query: BeneficiaryExportQuery,
): Promise<BeneficiaryExportResult> {
  if (!(await enforce(ctx.user?.roles ?? [], 'beneficiary:*', 'read'))) {
    throw new ForbiddenError('beneficiary_read_denied');
  }
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  const officeIds = narrowOfficeScope(scope, query.officeId);
  const sort = parseSort(query.sort);
  const filterGroups = decodeFilterParam(query.filter);
  const locale = query.locale ?? 'en';

  const [genderMap, gradeMap] = await Promise.all([
    catalogLabelMap(ctx, 'GENDER', locale),
    catalogLabelMap(ctx, 'GRADE_LEVEL', locale),
  ]);

  const toDate = (v: Date | string | null): string =>
    v ? new Date(v).toISOString().slice(0, 10) : '';

  const allColumns: ExportColumn<BeneficiaryRow>[] = [
    { key: 'firstName', header: 'Name', value: (r) => [r.firstName, r.lastName].filter(Boolean).join(' ') },
    { key: 'email', header: 'Email', value: (r) => r.email ?? '' },
    { key: 'username', header: 'Username', value: (r) => r.username ?? '' },
    { key: 'status', header: 'Status', value: (r) => (r.status === 'active' ? 'Active' : 'Inactive') },
    { key: 'genderCt', header: 'Gender', value: (r) => genderMap.get(r.genderCt ?? '') ?? r.genderCt ?? '' },
    { key: 'gradeLevel', header: 'Grade', value: (r) => gradeMap.get(r.gradeLevel ?? '') ?? r.gradeLevel ?? '' },
    { key: 'birthDate', header: 'Birth date', value: (r) => toDate(r.birthDate) },
    { key: 'office', header: 'Office', value: (r) => r.office?.name ?? '' },
    { key: 'tags', header: 'Tags', value: (r) => r.tags.join(', ') },
    { key: 'createdAt', header: 'Created', value: (r) => toDate(r.createdAt) },
  ];

  // Column ACL: drop PII columns the caller's role may not see.
  const hidden = new Set(getHiddenColumnsForRole('beneficiaries', pickEffectiveRole(ctx.user?.roles)));
  const aclColumns = allColumns.filter((c) => !hidden.has(c.key));
  const requested = query.columns ? query.columns.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
  const columns = pickExportColumns(aclColumns, requested);

  const { rows, capped } = await collectAllRows<BeneficiaryRow>(async (cursor) => {
    const page = await listBeneficiaries(ctx.prisma, {
      cursor,
      limit: 500,
      sort,
      filterGroups,
      filters: {
        search: query.search,
        status: query.status,
        genderCt: query.genderCt,
        officeId: undefined,
        officeIds,
      },
    });
    return { rows: page.rows, nextCursor: page.nextCursor };
  }, await getRuntimeValue(ctx, 'export_row_cap'));

  return { columns, rows, capped };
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

  // Validate that the assigned worker belongs to the beneficiary's office.
  await assertWorkerInOffice(ctx.prisma, input.assignedWorkerId, input.officeId);

  const passwordHash = await bcrypt.hash(input.password, 12);
  const birthDate = input.birthDate ? new Date(input.birthDate) : undefined;

  const row = await ctx.prisma.$transaction(async (tx) => {
    const caseCode = await allocateCaseCode(tx, input.officeId ?? null);
    return createBeneficiary(tx, {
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
      caseCode,
      caseType: input.caseType,
      assignedWorkerId: input.assignedWorkerId ?? null,
      referralDate: input.referralDate ? new Date(input.referralDate) : null,
      riskLevelCt: input.riskLevelCt,
    });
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

  // Validate that the assigned worker belongs to the beneficiary's (effective) office.
  // The effective officeId is the incoming value if being changed, else the existing one.
  if (input.assignedWorkerId !== undefined) {
    const effectiveOfficeId = input.officeId !== undefined ? input.officeId : existing.officeId;
    await assertWorkerInOffice(ctx.prisma, input.assignedWorkerId, effectiveOfficeId);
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
    caseType: input.caseType,
    assignedWorkerId: input.assignedWorkerId,
    referralDate: input.referralDate ? new Date(input.referralDate) : undefined,
    riskLevelCt: input.riskLevelCt,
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
  // CRIT-2: go through the chokepoint so `sessionVersion` is bumped and all
  // active portal v2 JWTs are invalidated in the same UPDATE. The
  // `inactive` status keeps the row non-portal-accessible while the
  // `softDelete` flag handles the admin UI's "trashed" filter.
  await setBeneficiaryStatus(ctx.prisma, id, 'inactive', {
    reason: 'beneficiary_soft_delete',
    softDelete: true,
    actorId: ctx.user?.id,
  });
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
