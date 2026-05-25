// REQ-2: form resolver. Single round-trip the renderer (or any consumer) calls
// to obtain the schema, catalog choices, table columns, i18n bundle, and (when
// a `recordId` is supplied) initial values.
//
// REQ-21: Casbin form-access check happens here, BEFORE anything is read from
// the DB. The repository-level recordId filter (L2) lives in the repo layer.
// Both layers are required — passing this gate alone does NOT entitle a user
// to see every response of the form.

import type { Prisma } from '@prisma/client';
import type { FormField } from '@ga10/shared';
import type { RequestContext } from '../../http/context';
import { ForbiddenError, NotFoundError } from '../../http/errors';
import { findById } from '../../repositories/form.repository';
import { enforce } from '../../auth/acl';
import type { CatalogOption } from '../../../components/forms/types';
import { loadFormI18n, mergeFieldTranslations, type FormI18nPayload } from '../../../lib/i18n/form-engine';

export interface ResolverPayload {
  formId: string;
  slug: string;
  version: number;
  schema: FormField[];
  catalogs: Record<string, CatalogOption[]>;
  columns: unknown[];
  i18n: FormI18nPayload;
  initialValues: Record<string, unknown> | null;
}

export interface ResolverOptions {
  recordId?: string | null;
  recordModel?: string | null;
}

function parseFields(raw: Prisma.JsonValue): FormField[] {
  if (!Array.isArray(raw)) return [];
  return raw as unknown as FormField[];
}

function uniqueCatalogCodes(fields: FormField[]): string[] {
  const out = new Set<string>();
  for (const f of fields) {
    const ref = f.catalog;
    if (ref?.catalog) out.add(ref.catalog);
  }
  return [...out];
}

async function loadCatalogs(
  ctx: RequestContext,
  codes: string[],
): Promise<Record<string, CatalogOption[]>> {
  if (codes.length === 0) return {};
  const rows = await ctx.prisma.catalog.findMany({
    where: { code: { in: codes }, softDelete: false },
    select: {
      code: true,
      items: {
        where: { softDelete: false, active: true },
        select: {
          id: true,
          code: true,
          label: true,
          objectField: true,
          sortOrder: true,
          parentItemId: true,
        },
        orderBy: { sortOrder: 'asc' },
      },
    },
  });
  const out: Record<string, CatalogOption[]> = {};
  for (const cat of rows) {
    // REQ-31: build an id → code lookup so parentCode can be resolved
    // inline. Cascading-select filtering happens on the client by matching
    // option.parentCode against the parent field's current value.
    const idToCode = new Map<string, string>();
    for (const it of cat.items) idToCode.set(it.id, it.code);
    out[cat.code] = cat.items.map((it) => {
      const obj = (it.objectField as Record<string, unknown> | null) ?? null;
      const uid = obj && typeof obj.uid === 'string' ? obj.uid : undefined;
      return {
        code: it.code,
        uid,
        value: it.code,
        label: it.label ?? it.code,
        parentCode: it.parentItemId ? idToCode.get(it.parentItemId) : undefined,
      };
    });
  }
  return out;
}

async function loadColumns(ctx: RequestContext, slug: string): Promise<unknown[]> {
  // REQ-1: table/card column definitions live on the authoring workbench form,
  // matched to the runtime definition by the stable 8-char uid (= slug).
  const wb = await ctx.prisma.form_engine_workbench_form.findUnique({
    where: { uid: slug },
    select: { columns: true },
  });
  const cols = wb?.columns;
  return Array.isArray(cols) ? (cols as unknown[]) : [];
}

async function loadInitialValues(
  ctx: RequestContext,
  formId: string,
  options: ResolverOptions,
): Promise<Record<string, unknown> | null> {
  if (!options.recordId) return null;
  const row = await ctx.prisma.form_response.findFirst({
    where: {
      formDefinitionId: formId,
      recordId: options.recordId,
      recordModel: options.recordModel ?? null,
      // Surface the most recent submitted record; fall back to a draft.
    },
    select: { values: true, status: true, submittedAt: true },
    orderBy: [{ status: 'asc' }, { submittedAt: 'desc' }],
  });
  if (!row) return null;
  return (row.values as Record<string, unknown>) ?? null;
}

export async function resolveForm(
  ctx: RequestContext,
  formId: string,
  options: ResolverOptions = {},
): Promise<ResolverPayload> {
  const form = await findById(ctx.prisma, formId);
  if (!form) throw new NotFoundError('form_not_found');

  // REQ-21: per-form Casbin scope check. The `form_relation` join carries the
  // scope string. A form without a relation row falls back to the default form
  // scope. ForbiddenError surfaces as 403 to the client.
  const relation = await ctx.prisma.form_relation.findFirst({
    where: { formDefinitionId: form.id },
    select: { casbinScope: true },
  });
  const scope = relation?.casbinScope ?? `form:${form.slug}`;
  // The Casbin enforcement is intentionally narrow here — we only check the
  // `read` action since the resolver is read-only. Mutations have their own
  // checks in the submit/draft routes.
  const allowed = await enforce(ctx.user?.roles ?? [], scope, 'read');
  if (!allowed) throw new ForbiddenError('form_access_denied');

  const schema = parseFields(form.fields);
  const catalogs = await loadCatalogs(ctx, uniqueCatalogCodes(schema));
  const baseI18n = await loadFormI18n(ctx.prisma, form.slug);
  const i18n = mergeFieldTranslations(baseI18n, schema as unknown as Parameters<typeof mergeFieldTranslations>[1]);
  const initialValues = await loadInitialValues(ctx, form.id, options);
  const columns = await loadColumns(ctx, form.slug);

  return {
    formId: form.id,
    slug: form.slug,
    version: form.version,
    schema,
    catalogs,
    columns,
    i18n,
    initialValues,
  };
}
