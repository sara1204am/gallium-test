// Form Engine — in-process publish / apply service.
//
// Produced by FE-3 (Form Engine → Gallium integration).
//
// "Publish" = build the Form Engine package (`package-builder.service.ts`)
// and APPLY it, in the SAME process and ONE Prisma `$transaction`, into the
// runtime tables:
//   - `form_definition`  — one runtime form per package form (matched by the
//     stable 8-char-hex `uid`, stored as `form_definition.slug`);
//   - `catalog` + `catalog_item` — the shared choice lists;
//   - `translation` — the DB i18n tree.
// Plus the `fieldUidMap` rename migration on runtime form-instance data
// (`form_response.values`) via raw-SQL JSONB surgery (integration-guide §6.3).
//
// Casper's HTTP pull-sync (`/version` + `/package` + `If-Modified-Since`) is
// GONE — producer and consumer are the same app (PLAN §5).
//
// Apply contract follows integration-guide §6:
//   §6.1  one transaction, ample timeout budget;
//   §6.2  idempotent upsert — consumer-side columns survive apply;
//   §6.3  field-key rename migration, incoming-wins collision policy;
//   §6.4  editable catalogs merge; non-editable overwrite.

import { Prisma } from '@prisma/client';
import {
  lowerSchema,
  type FieldElement,
  type FormEnginePackage,
  type PackageCatalog,
  type PackageForm,
  type LeafField,
} from '@ga10/shared';
import type { RequestContext } from '../../http/context';
import { buildPackage, slugify } from './package-builder.service';
import type { ExpressionIssue } from './expression-eval';
import { createOrReplacePivotView } from './pivot-view.service';

type Tx = Prisma.TransactionClient;

// Transaction budget (integration-guide §6.5). 3-minute cap handles ~30 forms
// × ~500 instances × ~5 renames; raise the rename term if instance volume
// grows materially.
const TX_MAX_WAIT_MS = 10_000;
const TX_TIMEOUT_MS = 180_000;

// ─── Result types ────────────────────────────────────────────────────────────

/** One detected field-key rename, applied to runtime instance data. */
export interface AppliedRename {
  /** Form `uid` (= runtime `form_definition.slug`). */
  formUid: string;
  /** Stable field `uid` whose `key` changed. */
  fieldUid: string;
  oldKey: string;
  newKey: string;
  /** Number of `form_response` rows whose JSONB was rewritten. */
  rowsMigrated: number;
}

/** Summary returned by `publish()`. */
export interface PublishResult {
  /** The package format version that was applied. */
  packageVersion: string;
  formsApplied: number;
  servicesApplied: number;
  catalogsApplied: number;
  /** Field-key renames migrated on runtime instance data. */
  renames: AppliedRename[];
  /** i18n (module, key, lang) triples written to the `translation` table. */
  translationsWritten: number;
  /** Advisory expression issues from the builder (fail-safe — non-blocking). */
  expressionIssues: ExpressionIssue[];
  /** `_warnings` carried on the package (e.g. duplicate formIds). */
  warnings: FormEnginePackage['_warnings'];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * The runtime form `slug` for a package form. The Form Engine `uid` (8-char
 * hex, stable across renames) is the runtime identity key — it maps directly
 * onto `form_definition.slug` (unique). `formId` is a display slug and is NOT
 * used for identity.
 */
function runtimeSlug(form: PackageForm): string {
  return form.uid;
}

/** Extract `{ fieldUid → key }` from a runtime form's stored schema. */
function uidMapFromSchema(fields: unknown): Record<string, string> {
  const map: Record<string, string> = {};
  if (!Array.isArray(fields)) return map;
  for (const el of fields) {
    if (!el || typeof el !== 'object') continue;
    const obj = el as Record<string, unknown>;
    if (obj.type === 'title') continue;
    // Authoring shape keys the name as `key`; the lowered runtime shape keys it
    // as `name`. Read either so the rename-diff works against stored (lowered)
    // fields as well as the incoming authoring schema.
    const fieldKey = (obj.key ?? obj.name) as unknown;
    if (typeof obj.uid === 'string' && typeof fieldKey === 'string') {
      map[obj.uid] = fieldKey;
    }
  }
  return map;
}

/** Walk the package i18n tree → flat `(module, key, lang, value)` rows. */
interface TranslationRow {
  module: string;
  key: string;
  lang: string;
  value: string;
}
function flattenI18n(i18n: FormEnginePackage['i18n']): TranslationRow[] {
  const rows: TranslationRow[] = [];
  for (const [lang, namespaces] of Object.entries(i18n)) {
    if (!namespaces || typeof namespaces !== 'object') continue;
    for (const [ns, scopes] of Object.entries(namespaces)) {
      if (!scopes || typeof scopes !== 'object') continue;
      for (const [scope, entries] of Object.entries(
        scopes as Record<string, unknown>,
      )) {
        if (!entries || typeof entries !== 'object') continue;
        // `module` groups translations; `<namespace>.<scope>` keeps the
        // Form Engine i18n tree addressable and distinct from app modules.
        const moduleName = `${ns}.${scope}`;
        walkLeaves(entries as Record<string, unknown>, '', (key, value) => {
          rows.push({ module: moduleName, key, lang, value });
        });
      }
    }
  }
  return rows;
}

/** Recurse a nested translation object, emitting dot-joined leaf keys. */
function walkLeaves(
  node: Record<string, unknown>,
  prefix: string,
  emit: (key: string, value: string) => void,
): void {
  for (const [k, v] of Object.entries(node)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      walkLeaves(v as Record<string, unknown>, key, emit);
    } else if (v != null) {
      emit(key, String(v));
    }
  }
}

// epoch-ms `updatedAt` — the legacy Float convention (prisma.md).
const nowEpoch = (): number => Date.now();

// ─── Apply: forms ────────────────────────────────────────────────────────────

/**
 * Upsert one package form into `form_definition` (integration-guide §6.2 —
 * idempotent, consumer-side columns preserved) and migrate runtime instance
 * data for any field-key renames (§6.3). Returns the renames applied.
 */
async function applyForm(
  tx: Tx,
  form: PackageForm,
): Promise<{ renames: AppliedRename[]; formDefId: string }> {
  const slug = runtimeSlug(form);

  const existing = await tx.form_definition.findUnique({
    where: { slug },
    select: { id: true, fields: true, version: true },
  });

  // CONVERGENCE (REQUIREMENTS R1/R4): lower the authoring `schema[]` to the
  // runtime `FormField[]` with the SAME shared `lowerSchema` the editor preview
  // uses, then store THAT. The resolver validates this exact shape. `uid` is
  // carried through, so the lowered fields still double as the `fieldUidMap`
  // snapshot for the next publish's rename diff.
  const loweredFields = lowerSchema(form.schema as FieldElement[]);
  const fieldsJson = loweredFields as unknown as Prisma.InputJsonValue;

  if (!existing) {
    // First publish of this form — no instance data, so no rename migration.
    const created = await tx.form_definition.create({
      data: {
        slug,
        name: form.name || form.formId || slug,
        description: null,
        version: 1,
        fields: fieldsJson,
        status: 'active',
        softDelete: false,
        updatedAt: nowEpoch(),
      },
      select: { id: true, version: true },
    });
    // REQ-23: persist a runtime snapshot so historical responses can be
    // re-rendered with their pinned schema once `form_response.schemaVersion`
    // is set on submit.
    await tx.form_definition_version.create({
      data: {
        formId: created.id,
        version: created.version,
        schema: fieldsJson,
        catalogs: Prisma.JsonNull,
        columns: Prisma.JsonNull,
      },
    });
    return { renames: [], formDefId: created.id };
  }

  // Detect renames: previous schema's {uid→key} vs incoming `fieldUidMap`.
  const prevMap = uidMapFromSchema(existing.fields);
  const incomingMap: Record<string, string> =
    form.fieldUidMap ?? uidMapFromSchema(form.schema);

  const renames: AppliedRename[] = [];
  for (const [fieldUid, newKey] of Object.entries(incomingMap)) {
    const oldKey = prevMap[fieldUid];
    if (oldKey && oldKey !== newKey) {
      const rowsMigrated = await migrateInstanceRename(
        tx,
        existing.id,
        oldKey,
        newKey,
      );
      renames.push({ formUid: slug, fieldUid, oldKey, newKey, rowsMigrated });
    }
  }

  // IDEMPOTENT PUBLISH (REQUIREMENTS R14): only bump the version + write a new
  // snapshot when the lowered field content ACTUALLY changed. Re-publishing
  // identical content is a no-op for versioning — this stops unbounded
  // `form_definition_version` growth. `lowerSchema` is deterministic, so a stable
  // JSON compare is a sufficient content hash. (Renames imply a content change,
  // so they always fall through to the bump path below.)
  const contentChanged =
    JSON.stringify(existing.fields ?? null) !== JSON.stringify(loweredFields);
  if (!contentChanged && renames.length === 0) {
    // Touch only consumer-agnostic metadata; keep version + skip the snapshot.
    await tx.form_definition.update({
      where: { id: existing.id },
      data: {
        name: form.name || form.formId || slug,
        status: 'active',
        updatedAt: nowEpoch(),
      },
    });
    return { renames, formDefId: existing.id };
  }

  // §6.2 idempotent update — only package-owned columns; `createdAt`,
  // `softDelete` (consumer state) are intentionally NOT overwritten.
  const nextVersion = existing.version + 1;
  await tx.form_definition.update({
    where: { id: existing.id },
    data: {
      name: form.name || form.formId || slug,
      fields: fieldsJson,
      version: nextVersion,
      status: 'active',
      updatedAt: nowEpoch(),
    },
  });
  // REQ-23: snapshot the just-published version. Failing to find a pinned
  // version when reading old responses must fall back to the live definition.
  await tx.form_definition_version.create({
    data: {
      formId: existing.id,
      version: nextVersion,
      schema: fieldsJson,
      catalogs: Prisma.JsonNull,
      columns: Prisma.JsonNull,
    },
  });

  return { renames, formDefId: existing.id };
}

/**
 * Field-key rename migration on runtime instance data (integration-guide
 * §6.3). JSONB surgery — cannot be expressed with the Prisma ORM.
 *
 * Collision policy: INCOMING-WINS. Two cases:
 *   (a) row has oldKey, NOT newKey → move the value from oldKey to newKey;
 *   (b) row has BOTH keys         → the newKey value is authoritative; the
 *       stale oldKey value is dropped (per §6.3 — "the old-keyed value is
 *       dropped").
 *
 * Uses parameterized `Prisma.sql` templates (security.md — never
 * string-concat raw SQL). Returns the count of rows touched by case (a)
 * (the rows whose data was actually relocated).
 */
async function migrateInstanceRename(
  tx: Tx,
  formDefinitionId: string,
  oldKey: string,
  newKey: string,
): Promise<number> {
  // (a) move oldKey → newKey where newKey is absent.
  const moved = await tx.$executeRaw(
    Prisma.sql`
      UPDATE form_response
         SET values = (values - ${oldKey})
                      || jsonb_build_object(${newKey}::text, values -> ${oldKey})
       WHERE form_definition_id = ${formDefinitionId}
         AND values ? ${oldKey}
         AND NOT (values ? ${newKey})
    `,
  );
  // (b) drop a stale oldKey where newKey already won.
  await tx.$executeRaw(
    Prisma.sql`
      UPDATE form_response
         SET values = values - ${oldKey}
       WHERE form_definition_id = ${formDefinitionId}
         AND values ? ${oldKey}
         AND values ? ${newKey}
    `,
  );

  // (c) REQUIREMENTS R13: keep the denormalized `form_field_value` GIN index
  // consistent with the renamed key. `form_field_value.form_id` references
  // `form_definition.id` (= formDefinitionId). Mirror the incoming-wins policy:
  // delete stale oldKey rows for responses that already carry newKey, then
  // rename the remaining oldKey rows. Parameterized — never string-concat.
  await tx.$executeRaw(
    Prisma.sql`
      DELETE FROM form_field_value
       WHERE form_id = ${formDefinitionId}
         AND field_key = ${oldKey}
         AND EXISTS (
           SELECT 1 FROM form_field_value f2
            WHERE f2.response_id = form_field_value.response_id
              AND f2.field_key = ${newKey}
         )
    `,
  );
  await tx.$executeRaw(
    Prisma.sql`
      UPDATE form_field_value
         SET field_key = ${newKey}
       WHERE form_id = ${formDefinitionId}
         AND field_key = ${oldKey}
    `,
  );

  return moved;
}

// ─── Apply: catalogs ─────────────────────────────────────────────────────────

/**
 * Upsert one package catalog into `catalog` + `catalog_item`
 * (integration-guide §6.4).
 *   - `editable: false`  → producer-authoritative: catalog items are fully
 *     replaced (soft-delete-then-upsert), nothing local survives.
 *   - `editable: true`   → producer items are upserted; consumer-added items
 *     (codes the package does not carry) are LEFT ALONE.
 * Catalogs are matched by `code` (the slug); the stable `uid` is preserved on
 * `object_field` for traceability.
 */
async function applyCatalog(tx: Tx, cat: PackageCatalog): Promise<void> {
  const code = cat.code || slugify(cat.name ?? '');

  // Collapse the per-(value × lang) item rows into one row per `uid`.
  interface MergedItem {
    uid: string;
    value: string;
    order: number;
    labels: Record<string, string>;
  }
  const byUid = new Map<string, MergedItem>();
  for (const it of cat.items) {
    let m = byUid.get(it.uid);
    if (!m) {
      m = { uid: it.uid, value: it.value, order: it.order, labels: {} };
      byUid.set(it.uid, m);
    }
    m.labels[it.lang] = it.label;
    if (it.order < m.order) m.order = it.order;
  }

  const existing = await tx.catalog.findUnique({
    where: { code },
    select: { id: true },
  });

  let catalogId: string;
  const nameTranslations = catalogNameI18n(cat);
  if (!existing) {
    const created = await tx.catalog.create({
      data: {
        code,
        name: cat.name ?? code,
        nameTranslations:
          nameTranslations as unknown as Prisma.InputJsonValue,
        updatedAt: nowEpoch(),
      },
      select: { id: true },
    });
    catalogId = created.id;
  } else {
    catalogId = existing.id;
    await tx.catalog.update({
      where: { id: catalogId },
      data: {
        name: cat.name ?? code,
        nameTranslations:
          nameTranslations as unknown as Prisma.InputJsonValue,
        updatedAt: nowEpoch(),
      },
    });
  }

  // Non-editable catalogs are producer-authoritative: soft-delete every
  // current item first, then re-create from the package (§6.4).
  if (!cat.editable) {
    await tx.catalog_item.updateMany({
      where: { catalogId, softDelete: false },
      data: { softDelete: true },
    });
  }

  // Upsert items. `catalog_item` has no unique on (catalogId, code), so match
  // explicitly. The Form Engine option `value` is the runtime item `code`.
  for (const m of byUid.values()) {
    const itemCode = m.value;
    const label = m.labels.en ?? Object.values(m.labels)[0] ?? itemCode;
    const found = await tx.catalog_item.findFirst({
      where: { catalogId, code: itemCode },
      select: { id: true },
    });
    if (found) {
      await tx.catalog_item.update({
        where: { id: found.id },
        data: {
          label,
          labelTranslations: m.labels as unknown as Prisma.InputJsonValue,
          sortOrder: m.order,
          active: true,
          softDelete: false,
          objectField: {
            formEngineUid: m.uid,
          } as unknown as Prisma.InputJsonValue,
          updatedAt: nowEpoch(),
        },
      });
    } else {
      await tx.catalog_item.create({
        data: {
          catalogId,
          code: itemCode,
          label,
          labelTranslations: m.labels as unknown as Prisma.InputJsonValue,
          sortOrder: m.order,
          active: true,
          softDelete: false,
          objectField: {
            formEngineUid: m.uid,
          } as unknown as Prisma.InputJsonValue,
          updatedAt: nowEpoch(),
        },
      });
    }
  }
}

/** Catalog name i18n from the package i18n tree (filled by the caller). */
function catalogNameI18n(cat: PackageCatalog): Record<string, string> {
  // The package carries catalog labels under i18n[lang].casper.catalogs.<code>;
  // the caller injects the resolved map. When absent, fall back to the
  // single-language `name`.
  return cat.name ? { en: cat.name } : {};
}

// ─── Apply: i18n ─────────────────────────────────────────────────────────────

/**
 * Upsert the package i18n tree into the `translation` table. Keyed by
 * `(module, key, lang)` — module = `<namespace>.<scope>` (e.g.
 * `casper.formFields`). Returns the number of rows written.
 */
async function applyI18n(
  tx: Tx,
  i18n: FormEnginePackage['i18n'],
): Promise<number> {
  const rows = flattenI18n(i18n);
  for (const r of rows) {
    await tx.form_engine_translation.upsert({
      where: {
        module_key_lang: { module: r.module, key: r.key, lang: r.lang },
      },
      create: {
        module: r.module,
        key: r.key,
        lang: r.lang,
        value: r.value,
        updatedAt: nowEpoch(),
      },
      update: { value: r.value, updatedAt: nowEpoch() },
    });
  }
  return rows.length;
}

// ─── Public entry point ──────────────────────────────────────────────────────

/**
 * Build the Form Engine package for `projectId` and apply it, in ONE Prisma
 * transaction (integration-guide §6.1), to the runtime tables. Idempotent —
 * re-running with unchanged authoring data is a no-op beyond bumping
 * `form_definition.version` and refreshing translations.
 *
 * Throws (from `buildPackage`): `NotFoundError` (no project), `ConflictError`
 * (no active component), `ValidationError` (the built package failed the
 * canonical schema — a builder bug).
 */
export async function publish(
  ctx: RequestContext,
  projectId: string,
): Promise<PublishResult> {
  const result = await ctx.prisma.$transaction(
    async (tx) => {
      // Build inside the transaction so the package reflects one consistent
      // snapshot of the authoring tables.
      const { pkg, expressionIssues } = await buildPackage(
        ctx,
        projectId,
        tx,
      );

      // Inject resolved catalog-label i18n onto each catalog entry so the
      // runtime `catalog.name_translations` column is fully populated.
      const catalogLabelByCode = collectCatalogLabels(pkg);

      // §6.1 apply order: catalogs → forms → i18n. Forms reference catalogs
      // by `code`; catalogs must exist first for referential clarity.
      let catalogsApplied = 0;
      for (const cat of pkg.catalogs) {
        const labels = catalogLabelByCode[cat.code];
        await applyCatalog(
          tx,
          labels ? { ...cat, name: cat.name } : cat,
        );
        // Patch the resolved multi-lang label onto the catalog row.
        if (labels) {
          await tx.catalog.update({
            where: { code: cat.code },
            data: {
              nameTranslations:
                labels as unknown as Prisma.InputJsonValue,
              updatedAt: nowEpoch(),
            },
          });
        }
        catalogsApplied++;
      }

      const renames: AppliedRename[] = [];
      let formsApplied = 0;
      const formMetas: Array<{
        formDefId: string;
        formName: string;
        formSlug: string;
        schema: LeafField[];
      }> = [];
      for (const form of pkg.forms) {
        const { renames: formRenames, formDefId } = await applyForm(tx, form);
        renames.push(...formRenames);
        formMetas.push({
          formDefId,
          formName: form.name || form.formId || runtimeSlug(form),
          formSlug: runtimeSlug(form),
          schema: form.schema.filter((el): el is LeafField => el.type !== 'title'),
        });
        formsApplied++;
      }

      // Create/replace pivot views after all forms are applied
      for (const meta of formMetas) {
        const fields = meta.schema.map(el => ({ key: el.key, type: el.type }));
        const pivotResult = await createOrReplacePivotView(tx, {
          formDefinitionId: meta.formDefId,
          formSlug: meta.formSlug,
          fields,
        });

        await tx.form_pivot_meta.upsert({
          where: { formDefinitionId: meta.formDefId },
          update: {
            viewName: pivotResult.viewName,
            fieldKeys: pivotResult.fieldKeys as Prisma.InputJsonValue,
            fieldTypes: pivotResult.fieldTypes as unknown as Prisma.InputJsonValue,
            refreshStatus: 'ok',
            lastRefreshedAt: new Date(),
            updatedAt: Date.now(),
          },
          create: {
            formDefinitionId: meta.formDefId,
            viewName: pivotResult.viewName,
            fieldKeys: pivotResult.fieldKeys as Prisma.InputJsonValue,
            fieldTypes: pivotResult.fieldTypes as unknown as Prisma.InputJsonValue,
            refreshStatus: 'ok',
            lastRefreshedAt: new Date(),
            updatedAt: Date.now(),
          },
        });

        const queryKey = `form_pivot_${meta.formSlug}`;
        const columns = [
          { key: 'response_id', label: 'Response ID', type: 'uuid' },
          { key: 'submitted_at', label: 'Submitted At', type: 'datetime' },
          { key: 'user_id', label: 'User ID', type: 'string' },
          { key: 'status', label: 'Status', type: 'string' },
          ...pivotResult.fieldKeys.map(k => ({
            key: k,
            label: k,
            type: mapPivotSqlType((pivotResult.fieldTypes as Record<string, string>)[k] ?? 'TEXT'),
          })),
        ];

        await tx.form_pivot_data_source.upsert({
          where: { formDefinitionId: meta.formDefId },
          update: {
            queryKey,
            label: `Form: ${meta.formName}`,
            viewName: pivotResult.viewName,
            columns: columns as Prisma.InputJsonValue,
            updatedAt: Date.now(),
          },
          create: {
            formDefinitionId: meta.formDefId,
            queryKey,
            label: `Form: ${meta.formName}`,
            viewName: pivotResult.viewName,
            columns: columns as Prisma.InputJsonValue,
          },
        });
      }

      const translationsWritten = await applyI18n(tx, pkg.i18n);

      // Services are part of the Form Engine package but Gallium has no
      // runtime "service" table — service tabs/branding are an authoring-side
      // concept. They are reported as applied (count) and their i18n is in
      // the translation table.
      // FOLLOW-UP: if a runtime service/navigation table is added, persist
      // `pkg.services` here. FE-INT decision (SD): no runtime service table
      // exists today, so service application stays a count-only no-op.
      const servicesApplied = pkg.services.length;

      return {
        packageVersion: pkg.package.version,
        formsApplied,
        servicesApplied,
        catalogsApplied,
        renames,
        translationsWritten,
        expressionIssues,
        warnings: pkg._warnings,
      } satisfies PublishResult;
    },
    { maxWait: TX_MAX_WAIT_MS, timeout: TX_TIMEOUT_MS },
  );

  ctx.logger.info(
    {
      projectId,
      formsApplied: result.formsApplied,
      catalogsApplied: result.catalogsApplied,
      renames: result.renames.length,
      expressionIssues: result.expressionIssues.length,
    },
    'form-engine publish applied',
  );

  return result;
}

function mapPivotSqlType(sqlType: string): string {
  switch (sqlType) {
    case 'NUMERIC': return 'number';
    case 'BOOLEAN': return 'boolean';
    case 'TIMESTAMPTZ': return 'datetime';
    case 'DATE': return 'date';
    default: return 'string';
  }
}

/**
 * Pull each catalog's per-language label out of the package i18n tree
 * (`i18n[lang].<ns>.catalogs.<code>.label`) → `{ code: { lang: label } }`.
 */
function collectCatalogLabels(
  pkg: FormEnginePackage,
): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const [lang, namespaces] of Object.entries(pkg.i18n)) {
    if (!namespaces || typeof namespaces !== 'object') continue;
    for (const scopes of Object.values(namespaces)) {
      if (!scopes || typeof scopes !== 'object') continue;
      const catScope = (scopes as Record<string, unknown>).catalogs;
      if (!catScope || typeof catScope !== 'object') continue;
      for (const [code, entry] of Object.entries(
        catScope as Record<string, unknown>,
      )) {
        if (!entry || typeof entry !== 'object') continue;
        const label = (entry as Record<string, unknown>).label;
        if (typeof label === 'string') {
          out[code] ??= {};
          out[code][lang] = label;
        }
      }
    }
  }
  return out;
}

/** Re-export so callers (FE-2) can publish without importing the builder. */
export { buildPackage } from './package-builder.service';
export type { BuildPackageResult } from './package-builder.service';
