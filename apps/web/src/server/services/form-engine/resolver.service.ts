// Form Engine — runtime form resolver.
//
// Single round-trip a renderer (or any consumer) calls to obtain the schema,
// catalog choices, table columns, i18n bundle, and (when a `recordId` is
// supplied) initial values for a published form.
//
// Casbin form-access check happens here, BEFORE anything is read. The repo-level
// recordId filter is the second layer; both are required.
//
// Restored + adapted from master. Changes vs master:
//   - the `form_relation` table no longer exists → the Casbin object is always
//     the default `form:<slug>` scope;
//   - the form-level i18n helpers (`loadFormI18n` / `mergeFieldTranslations`)
//     lived in `src/lib/i18n/form-engine.ts` (a client module). Server code may
//     not import `src/lib/*`, so they are inlined here as server-only helpers;
//   - `CatalogOption` is a local renderer-view type (the client component-types
//     module is off-limits to server code);
//   - table columns are read from `fe_workbench_form.columns` (matched by uid).

import {
  formNodeArraySchema,
  type FieldTranslations,
  type FormField,
  type LeafField,
} from '@ga10/shared';
import type { Prisma, PrismaClient } from '@prisma/client';
import { enforce } from '../../auth/acl';
import type { RequestContext } from '../../http/context';
import { ForbiddenError, NotFoundError } from '../../http/errors';
import { findById } from '../../repositories/form.repository';
import { loadProfileConfigs, mergeOverrides, applyOverrides } from './profile-config.service';

/** A renderer-ready catalog option (server-built; client mirrors this shape). */
export interface CatalogOption {
  uid?: string;
  code?: string;
  value?: string;
  label: string;
  /** Parent item code, for in-memory cascading filters on the client. */
  parentCode?: string;
}

export type LocaleBundle = Record<string, string>;
export type FormI18nPayload = Record<string, LocaleBundle>;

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

const FORM_MODULE_PREFIX = 'form-engine.';

function moduleForForm(slug: string): string {
  return `${FORM_MODULE_PREFIX}${slug}`;
}

/**
 * Validate the stored `form_definition.fields` against the recursive runtime
 * Zod and return the typed runtime node list. THROWS on mismatch — a malformed
 * or un-lowered (authoring-shaped) publish fails here at resolve time, never
 * silently at render. (Convergence guarantee, REQUIREMENTS R4.)
 */
function parseFields(raw: Prisma.JsonValue): FormField[] {
  if (!Array.isArray(raw)) return [];
  return formNodeArraySchema.parse(raw) as unknown as FormField[];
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
    // Build an id → code lookup so parentCode can be resolved inline.
    const idToCode = new Map<string, string>();
    for (const it of cat.items) idToCode.set(it.id, it.code);
    out[cat.code] = cat.items.map((it) => {
      const obj = (it.objectField as Record<string, unknown> | null) ?? null;
      const uid =
        obj && typeof obj.formEngineUid === 'string'
          ? obj.formEngineUid
          : obj && typeof obj.uid === 'string'
            ? obj.uid
            : undefined;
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
  // Table/card column definitions live on the authoring workbench form, matched
  // to the runtime definition by the stable 8-char uid (= slug).
  const wb = await ctx.prisma.fe_workbench_form.findUnique({
    where: { uid: slug },
    select: { columns: true },
  });
  const cols = wb?.columns;
  return Array.isArray(cols) ? (cols as unknown[]) : [];
}

/** Load form-level (chrome) translation rows for a slug, indexed by locale. */
async function loadFormI18n(
  prisma: PrismaClient,
  slug: string,
): Promise<FormI18nPayload> {
  const rows = await prisma.form_engine_translation.findMany({
    where: { module: moduleForForm(slug) },
    select: { lang: true, key: true, value: true },
  });
  const out: FormI18nPayload = {};
  for (const row of rows) {
    let bucket = out[row.lang];
    if (!bucket) {
      bucket = {};
      out[row.lang] = bucket;
    }
    bucket[row.key] = row.value;
  }
  return out;
}

/**
 * Merge field-level translations (stored inline on each `LeafField`) into the
 * form-level bundle so the renderer reads everything from one `i18n` payload.
 * Field translations are namespaced `field.<key>.{label,placeholder,helpText}`.
 */
function mergeFieldTranslations(
  base: FormI18nPayload,
  fields: LeafField[],
): FormI18nPayload {
  const out: FormI18nPayload = { ...base };
  for (const field of fields) {
    const tr = field.translations as FieldTranslations | undefined;
    if (!tr) continue;
    for (const [locale, strings] of Object.entries(tr)) {
      let bucket = out[locale];
      if (!bucket) {
        bucket = { ...(base[locale] ?? {}) };
        out[locale] = bucket;
      }
      const ns = `field.${field.key}`;
      if (strings.label != null) bucket[`${ns}.label`] = strings.label;
      if (strings.placeholder != null) bucket[`${ns}.placeholder`] = strings.placeholder;
      if (strings.helpText != null) bucket[`${ns}.helpText`] = strings.helpText;
      if (strings.validationMessages) {
        for (const [vKey, vMsg] of Object.entries(strings.validationMessages)) {
          bucket[`${ns}.validation.${vKey}`] = vMsg;
        }
      }
    }
  }
  return out;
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

  const scope = `form:${form.slug}`;
  // Read-only resolver only needs the `read` action; mutations check elsewhere.
  const allowed = await enforce(ctx.user?.roles ?? [], scope, 'read');
  if (!allowed) throw new ForbiddenError('form_access_denied');

  const schema = parseFields(form.fields);
  const catalogs = await loadCatalogs(ctx, uniqueCatalogCodes(schema));
  const baseI18n = await loadFormI18n(ctx.prisma, form.slug);
  const i18n = mergeFieldTranslations(baseI18n, schema as unknown as LeafField[]);
  const initialValues = await loadInitialValues(ctx, form.id, options);
  const columns = await loadColumns(ctx, form.slug);

  const payload: ResolverPayload = {
    formId: form.id,
    slug: form.slug,
    version: form.version,
    schema,
    catalogs,
    columns,
    i18n,
    initialValues,
  };

  // Apply profile config overrides if user is authenticated
  if (ctx.user) {
    const profileConfigs = await loadProfileConfigs(
      ctx,
      form.id,
      ctx.user.id,
      ctx.user.roles ?? [],
      (ctx.user as { officeId?: string }).officeId,
    );
    if (profileConfigs.length > 0) {
      const overrides = mergeOverrides(profileConfigs);
      payload.schema = applyOverrides(payload.schema, overrides);
    }
  }

  return payload;
}
