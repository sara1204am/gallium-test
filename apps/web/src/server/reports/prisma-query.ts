import { prisma } from '@/server/prisma';
import { ForbiddenError } from '@/server/http/errors';
import { resolveReportOfficeScope } from './office-scope';

/** Context carrying the requesting user — used to enforce row-level security. */
export interface PrismaQueryContext {
  userId: string;
}

export interface PrismaModelMeta {
  label: string;
  fields: string[];
}

// Models exposed for prisma-query. Keys match Prisma client property names.
// Sensitive models (user, role_mapping, passkey_*, audit_*, etc.) are intentionally excluded.
//
// SECURITY (P0-1): Only list models that carry a DIRECT `officeId` column. RLS in
// executePrismaQuery scopes non-admin callers via `meta.fields.includes('officeId')`,
// so a model WITHOUT an `officeId` field is NOT office-scoped and would leak every
// tenant's rows to any non-admin caller. Relation-only-scoped models — where tenancy
// is reachable only by JOINing a parent (e.g. form_response→formDefinition,
// comms_log→contact) — and per-user PII models lacking `officeId` (e.g. notification,
// alert) MUST NOT be added here until relation-based office scoping is implemented.
// catalog_item has no officeId but carries only non-PII reference data, so it is safe.
export const ALLOWED_MODELS: Record<string, PrismaModelMeta> = {
  beneficiary: {
    label: 'Beneficiario',
    fields: ['id', 'firstName', 'lastName', 'email', 'status', 'officeId', 'genderCt', 'gradeLevel', 'cityCt', 'teacherCt', 'birthDate', 'softDelete', 'createdAt'],
  },
  office: {
    label: 'Oficina',
    fields: ['id', 'name', 'code', 'typeId', 'countryCt', 'regionCt', 'cityCt', 'address', 'phone', 'status', 'softDelete', 'createdAt'],
  },
  catalog_item: {
    label: 'Ítem de catálogo',
    fields: ['id', 'catalogId', 'code', 'label', 'sortOrder', 'active', 'parentItemId', 'softDelete'],
  },
  address_book: {
    label: 'Directorio',
    fields: ['id', 'firstName', 'lastName', 'email', 'phone', 'officeId', 'organization', 'jobCt', 'contactTypeCt', 'createdAt'],
  },
  data_import_batch: {
    label: 'Lote de importación',
    fields: ['id', 'userId', 'officeId', 'entityType', 'fileName', 'status', 'totalRows', 'importedCount', 'failedCount', 'createdAt'],
  },
};

// Walk the where template and replace {{param}} tokens, preserving value types.
function interpolateWhere(obj: unknown, params: Record<string, unknown>): unknown {
  if (typeof obj === 'string') {
    // Entire value is a single token → return the param value as-is (preserves number/boolean)
    const single = obj.match(/^\{\{([^}]+)\}\}$/);
    if (single) {
      const key = single[1]!.trim();
      const val = key.split('.').reduce<unknown>((acc, k) => (acc as Record<string, unknown>)?.[k], params);
      return val ?? null;
    }
    // Mixed string → replace each token with its string representation
    return obj.replace(/\{\{([^}]+)\}\}/g, (_, key: string) => {
      const val = key.trim().split('.').reduce<unknown>((acc, k) => (acc as Record<string, unknown>)?.[k], params);
      return val != null ? String(val) : '';
    });
  }
  if (Array.isArray(obj)) return obj.map((item) => interpolateWhere(item, params));
  if (obj !== null && typeof obj === 'object') {
    return Object.fromEntries(
      Object.entries(obj as Record<string, unknown>).map(([k, v]) => [k, interpolateWhere(v, params)]),
    );
  }
  return obj;
}

export interface PrismaQueryConfig {
  model: string;
  where?: Record<string, unknown>;
  select?: string[];
  orderBy?: Record<string, 'asc' | 'desc'>;
  take?: number;
}

export async function executePrismaQuery(
  config: PrismaQueryConfig,
  params: Record<string, unknown>,
  ctx: PrismaQueryContext,
): Promise<unknown[]> {
  const { model, where: whereTpl, select: selectFields, orderBy, take } = config;

  const meta = ALLOWED_MODELS[model];
  if (!meta) throw new ForbiddenError(`model_not_allowed:${model}`);

  const where = whereTpl
    ? (interpolateWhere(whereTpl, params) as Record<string, unknown>)
    : {};

  // Row-level security: models that carry an `officeId` column are office-scoped.
  // For NON-admin callers we FORCE `where.officeId = { in: <userOfficeIds> }`,
  // overwriting any client-supplied `officeId` so the caller cannot widen scope
  // (cross-tenant PII leak). Admins keep full access. An empty office list fails
  // closed — synthetic `public:<ip>` users belong to no office and see nothing.
  const isOfficeScoped = meta.fields.includes('officeId');
  if (isOfficeScoped) {
    const scope = await resolveReportOfficeScope(ctx.userId);
    if (!scope.isAdmin) {
      where.officeId = { in: scope.officeIds };
    }
  }

  // Build select: only allow fields declared in meta.fields (prevents leaking hidden columns)
  const allowedSet = new Set(meta.fields);
  const resolvedSelect = selectFields && selectFields.length > 0
    ? selectFields.filter((f) => allowedSet.has(f))
    : meta.fields;
  const select = Object.fromEntries(resolvedSelect.map((f) => [f, true]));

  const limit = Math.min(take ?? 200, 1000);

  // AI: any allowed because of dynamic Prisma client access — model is validated against ALLOWED_MODELS above
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = await (prisma as any)[model].findMany({
    where,
    select,
    ...(orderBy ? { orderBy } : {}),
    take: limit,
  });

  return rows as unknown[];
}
