/**
 * Form Engine — WorkbenchForm repository
 *
 * The central authoring entity (`fe_workbench_form`). Covers CRUD, list by
 * project/component/service, field-UID + choiceListMeta stamping on write,
 * common-fields propagation, reviewer approval, and General-Information
 * (role='common-fields') form sync.
 *
 * Restored + adapted from master. Schema-shape changes vs master:
 *   - model `form_engine_workbench_form` → `fe_workbench_form`;
 *   - the field list is the single `schema` column (master had `fields` + a
 *     separate raw `schema`); there is NO `fields` column anymore;
 *   - there is NO `serviceId` column — service assignment is the N:N junction
 *     `fe_service_form`; `serviceIds` is resolved from the junction;
 *   - `updatedAt` is `Float` epoch-ms; new columns: `fieldCount`,
 *     `detectedLanguages`, `confidence`, `analyzeError`, `pdfSettings`,
 *     `softDelete`;
 *   - default-soft-delete filtering (`softDelete: false`) applies to reads.
 */

import type {
  ColumnDef,
  FieldElement,
  FormEngineFormRole,
  FormPdfSettings,
  I18nMap,
  WorkbenchForm,
  WorkbenchFormStatus,
} from '@ga10/shared';
import { normalizeFieldElements } from '@ga10/shared';
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  collectUsedUids,
  ensureChoiceListUids,
  ensureFieldUids,
  mintUniqueUid,
  nextRowId,
} from './uid';

type Tx = PrismaClient | Prisma.TransactionClient;

const nowEpoch = (): number => Date.now();

// ─── Common-field ref linting ─────────────────────────────────────────────────
// Port of master lib.ts:validateCommonFieldRefs + COMMON_FIELD_REF_TYPES.
// New renderer field types are used; `commonFieldRef` is dropped when the host
// field's type is incompatible with the referenced common field's intent.

const COMMON_FIELD_REF_TYPES: Record<string, Set<string>> = {
  full_name: new Set(['text', 'calculate']),
  prepared_by_name: new Set(['text', 'calculate']),
  approved_by_name: new Set(['text', 'calculate']),
  age: new Set(['number', 'calculate']),
  date: new Set(['datetime', 'calculate']),
  address: new Set(['text', 'textarea', 'calculate']),
};

function validateCommonFieldRefs(fields: unknown): void {
  if (!Array.isArray(fields)) return;
  for (const f of fields) {
    if (!f || typeof f !== 'object' || Array.isArray(f)) continue;
    const fld = f as Record<string, unknown>;
    const ref = fld.commonFieldRef;
    if (!ref || typeof ref !== 'string') continue;
    const expected = COMMON_FIELD_REF_TYPES[ref];
    if (!expected) continue;
    const ftype = typeof fld.type === 'string' ? fld.type : '';
    if (!expected.has(ftype)) delete fld.commonFieldRef;
  }
}

/** Count leaf fields (excludes section sentinels) in a `schema[]`. */
function countLeafFields(schema: unknown): number {
  if (!Array.isArray(schema)) return 0;
  let n = 0;
  for (const el of schema) {
    if (el && typeof el === 'object' && (el as Record<string, unknown>).type !== 'title') {
      n++;
    }
  }
  return n;
}

// ─── Row → shared type ────────────────────────────────────────────────────────

type FormRow = NonNullable<
  Awaited<ReturnType<PrismaClient['fe_workbench_form']['findFirst']>>
>;

export function workbenchFormRowToDto(f: FormRow): WorkbenchForm {
  return {
    id: f.id,
    projectId: f.projectId,
    componentId: f.componentId ?? null,
    formId: f.formId,
    title: f.title,
    titleI18n: (f.titleI18n as I18nMap | null) ?? null,
    uid: f.uid ?? null,
    fileName: f.fileName,
    fileSize: f.fileSize,
    fileType: f.fileType,
    fileKey: f.fileKey ?? null,
    status: f.status as WorkbenchFormStatus,
    serviceGroup: f.serviceGroup ?? null,
    // Coerce legacy/AI-analyzed fields (top-level required/relevant/…) to the
    // canonical `validators`-nested shape so the strict autosave schema accepts
    // them and runtime validation is honored.
    schema: normalizeFieldElements(f.schema),
    columns: Array.isArray(f.columns) ? (f.columns as unknown as ColumnDef[]) : [],
    choiceLists: (f.choiceLists as unknown as WorkbenchForm['choiceLists']) ?? {},
    choiceListMeta:
      (f.choiceListMeta as unknown as WorkbenchForm['choiceListMeta']) ?? {},
    detectedType: f.detectedType ?? null,
    detectedLanguages: Array.isArray(f.detectedLanguages)
      ? (f.detectedLanguages as string[])
      : null,
    confidence: f.confidence ?? null,
    fieldCount: f.fieldCount,
    analyzeError: f.analyzeError ?? null,
    role: (f.role as FormEngineFormRole) ?? 'data-collection',
    pdfSettings: (f.pdfSettings as FormPdfSettings | null) ?? null,
    currentVersion: f.currentVersion,
    reviewerApproved: f.reviewerApproved,
    reviewerApprovedAt: f.reviewerApprovedAt?.toISOString() ?? null,
    reviewerApprovedBy: f.reviewerApprovedBy ?? null,
    note: f.note ?? null,
    softDelete: f.softDelete ?? false,
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt,
  };
}

/** Extended DTO with the service-id list (from the junction table). */
export interface WorkbenchFormWithExtras extends WorkbenchForm {
  serviceIds: string[];
  /** null until health-score computation is ported (follow-up). */
  health: null;
}

export async function decorateFormWithExtras(
  tx: Tx,
  form: WorkbenchForm,
): Promise<WorkbenchFormWithExtras> {
  const junctions = await (tx as PrismaClient).fe_service_form.findMany({
    where: { formId: form.id },
    select: { serviceId: true },
  });
  return { ...form, serviceIds: junctions.map((j) => j.serviceId), health: null };
}

// ─── Queries ──────────────────────────────────────────────────────────────────

/**
 * List workbench forms for a project, optionally filtered by component or
 * service. Excludes soft-deleted rows.
 */
export async function findWorkbenchFormsByProject(
  tx: Tx,
  projectId: string,
  opts: { componentId?: string; serviceId?: string } = {},
): Promise<WorkbenchFormWithExtras[]> {
  const where: Prisma.fe_workbench_formWhereInput = {
    projectId,
    softDelete: false,
    ...(opts.componentId ? { componentId: opts.componentId } : {}),
    ...(opts.serviceId
      ? { serviceForms: { some: { serviceId: opts.serviceId } } }
      : {}),
  };
  const rows = await (tx as PrismaClient).fe_workbench_form.findMany({
    where,
    orderBy: { createdAt: 'asc' },
  });
  const dtos = rows.map(workbenchFormRowToDto);
  return Promise.all(dtos.map((d) => decorateFormWithExtras(tx, d)));
}

/** Fetch a single workbench form by id + project scope. */
export async function findWorkbenchFormById(
  tx: Tx,
  projectId: string,
  formId: string,
): Promise<WorkbenchFormWithExtras | null> {
  const row = await (tx as PrismaClient).fe_workbench_form.findFirst({
    where: { id: formId, projectId, softDelete: false },
  });
  if (!row) return null;
  return decorateFormWithExtras(tx, workbenchFormRowToDto(row));
}

/**
 * Resolve a form's canonical primary `id` from either the primary id (`wf_…`)
 * or the stable 8-char `uid`. The two id spaces never collide, so the OR match
 * is unambiguous. Returns null when neither matches.
 */
export async function resolveWorkbenchFormId(
  tx: Tx,
  projectId: string,
  idOrUid: string,
): Promise<string | null> {
  const row = await (tx as PrismaClient).fe_workbench_form.findFirst({
    where: { projectId, softDelete: false, OR: [{ id: idOrUid }, { uid: idOrUid }] },
    select: { id: true },
  });
  return row?.id ?? null;
}

/** Fetch by unique uid (8-char hex). */
export async function findWorkbenchFormByUid(
  tx: Tx,
  uid: string,
): Promise<WorkbenchForm | null> {
  const row = await (tx as PrismaClient).fe_workbench_form.findFirst({
    where: { uid, softDelete: false },
  });
  return row ? workbenchFormRowToDto(row) : null;
}

/**
 * Create a workbench form. Mints a form UID, stamps field + choiceListMeta
 * UIDs, lints commonFieldRefs. Returns `{ id, uid }` for fast post-create
 * redirect.
 */
export async function createWorkbenchForm(
  tx: Tx,
  data: {
    projectId: string;
    componentId?: string | null;
    formId?: string;
    title?: string;
    titleI18n?: Record<string, string>;
    fileName?: string;
    fileSize?: number;
    fileType?: string;
    fileKey?: string | null;
    status?: string;
    serviceGroup?: string | null;
    schema?: unknown[];
    choiceLists?: Record<string, unknown[]>;
    choiceListMeta?: Record<string, unknown>;
    columns?: unknown[];
    detectedType?: string | null;
    detectedLanguages?: string[];
    confidence?: number | null;
    analyzeError?: string | null;
    role?: string;
    pdfSettings?: FormPdfSettings | null;
    note?: string | null;
  },
): Promise<{ id: string; uid: string }> {
  const used = await collectUsedUids(tx);
  const id = nextRowId('wf');
  const uid = mintUniqueUid(used);
  if (!uid) throw new Error('Could not generate a unique form UID after 30 attempts');

  const schema = Array.isArray(data.schema) ? [...data.schema] : [];
  ensureFieldUids(schema, used);
  validateCommonFieldRefs(schema);

  const choiceLists =
    data.choiceLists && typeof data.choiceLists === 'object' && !Array.isArray(data.choiceLists)
      ? data.choiceLists
      : {};
  const choiceListMeta = ensureChoiceListUids(
    choiceLists,
    data.choiceListMeta ?? {},
    used,
  );

  await (tx as PrismaClient).fe_workbench_form.create({
    data: {
      id,
      projectId: data.projectId,
      componentId: data.componentId ?? null,
      formId: data.formId ?? '',
      title: data.title ?? '',
      titleI18n: data.titleI18n as Prisma.InputJsonValue | undefined,
      uid,
      fileName: data.fileName ?? '',
      fileSize: data.fileSize ?? 0,
      fileType: data.fileType ?? '',
      fileKey: data.fileKey ?? null,
      status: data.status ?? 'uploaded',
      serviceGroup: data.serviceGroup ?? null,
      schema: schema as Prisma.InputJsonValue,
      choiceLists: choiceLists as Prisma.InputJsonValue,
      choiceListMeta: choiceListMeta as Prisma.InputJsonValue,
      columns: (Array.isArray(data.columns) ? data.columns : []) as Prisma.InputJsonValue,
      detectedType: data.detectedType ?? null,
      detectedLanguages: data.detectedLanguages as Prisma.InputJsonValue | undefined,
      confidence: data.confidence ?? null,
      analyzeError: data.analyzeError ?? null,
      fieldCount: countLeafFields(schema),
      role: data.role ?? 'data-collection',
      pdfSettings: (data.pdfSettings ?? undefined) as Prisma.InputJsonValue | undefined,
      note: data.note ?? null,
      updatedAt: nowEpoch(),
    },
  });

  return { id, uid };
}

/** Check whether a formId slug already exists in a project (duplicate guard). */
export async function workbenchFormSlugExists(
  tx: Tx,
  projectId: string,
  formId: string,
  excludeId?: string,
): Promise<boolean> {
  const row = await (tx as PrismaClient).fe_workbench_form.findFirst({
    where: {
      projectId,
      formId,
      softDelete: false,
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
    },
    select: { id: true },
  });
  return row !== null;
}

/**
 * Autosave update. Only keys present in `data` are written. Stamps field UIDs
 * and choiceListMeta UIDs when those keys are present. Handles common-fields
 * propagation when the form has role='common-fields'.
 */
export async function updateWorkbenchForm(
  tx: Tx,
  projectId: string,
  formId: string,
  data: Partial<{
    formId: string;
    title: string;
    titleI18n: Record<string, string> | null;
    fileKey: string | null;
    status: string;
    serviceGroup: string | null;
    schema: unknown[];
    choiceLists: Record<string, unknown[]>;
    choiceListMeta: Record<string, unknown>;
    columns: unknown[];
    detectedType: string | null;
    detectedLanguages: string[];
    confidence: number | null;
    analyzeError: string | null;
    componentId: string | null;
    role: string;
    pdfSettings: FormPdfSettings | null;
    note: string | null;
  }>,
): Promise<void> {
  const client = tx as PrismaClient;
  const existing = await client.fe_workbench_form.findFirst({
    where: { id: formId, projectId, softDelete: false },
    select: { schema: true, role: true, componentId: true, formId: true },
  });
  if (!existing) throw new Error(`WorkbenchForm not found: ${formId}`);

  const wasCommonFields =
    existing.role === 'common-fields' ||
    (existing.formId ?? '').startsWith('common_fields_');

  // Stamp UIDs when the field list is present.
  let usedSet: Set<string> | null = null;
  const schema = 'schema' in data ? [...(data.schema ?? [])] : null;
  if (schema) {
    usedSet = await collectUsedUids(tx);
    ensureFieldUids(schema, usedSet);
    validateCommonFieldRefs(schema);
  }

  let resolvedChoiceListMeta = data.choiceListMeta;
  if (
    data.choiceLists &&
    typeof data.choiceLists === 'object' &&
    !Array.isArray(data.choiceLists)
  ) {
    if (!usedSet) usedSet = await collectUsedUids(tx);
    resolvedChoiceListMeta = ensureChoiceListUids(
      data.choiceLists,
      data.choiceListMeta ?? {},
      usedSet,
    ) as Record<string, unknown>;
  }

  const update: Record<string, unknown> = { updatedAt: nowEpoch() };
  const directKeys = [
    'formId', 'title', 'fileKey', 'status', 'serviceGroup',
    'detectedType', 'analyzeError', 'componentId', 'note', 'role', 'confidence',
  ] as const;
  for (const k of directKeys) {
    if (k in data) update[k] = (data as Record<string, unknown>)[k];
  }
  if (schema) {
    update.schema = schema;
    update.fieldCount = countLeafFields(schema);
  }
  if ('choiceLists' in data) update.choiceLists = data.choiceLists;
  if ('columns' in data) update.columns = Array.isArray(data.columns) ? data.columns : [];
  if ('titleI18n' in data) update.titleI18n = data.titleI18n;
  if ('detectedLanguages' in data) update.detectedLanguages = data.detectedLanguages;
  if ('pdfSettings' in data) update.pdfSettings = data.pdfSettings;
  if (resolvedChoiceListMeta !== undefined) update.choiceListMeta = resolvedChoiceListMeta;

  await client.fe_workbench_form.update({
    where: { id: formId },
    data: update as Prisma.fe_workbench_formUpdateInput,
  });

  // Common-fields propagation: when the GI form's `schema` changes, mirror onto
  // fe_component.commonFields AND rewrite commonFieldRef on every sibling form.
  if (schema && wasCommonFields && existing.componentId) {
    await client.fe_component.update({
      where: { id: existing.componentId },
      data: {
        commonFields: schema as Prisma.InputJsonValue,
        updatedAt: nowEpoch(),
      },
    });

    const oldFields = Array.isArray(existing.schema)
      ? (existing.schema as Array<Record<string, unknown>>)
      : [];
    const newFields = schema as Array<Record<string, unknown>>;

    const oldNames = new Set(
      oldFields.filter((f) => f?.key).map((f) => f.key as string),
    );
    const newNames = new Set(
      newFields.filter((f) => f?.key).map((f) => f.key as string),
    );

    // Positional rename map (same-length arrays, position-matched).
    const renames: Record<string, string> = {};
    if (oldFields.length === newFields.length) {
      for (let i = 0; i < oldFields.length; i++) {
        const on = oldFields[i]?.key as string | undefined;
        const nn = newFields[i]?.key as string | undefined;
        if (on && nn && on !== nn && !newNames.has(on)) renames[on] = nn;
      }
    }
    const deletions = new Set<string>();
    for (const n of oldNames) {
      if (!newNames.has(n) && !(n in renames)) deletions.add(n);
    }

    if (Object.keys(renames).length || deletions.size) {
      const siblings = await client.fe_workbench_form.findMany({
        where: { projectId, softDelete: false, NOT: { id: formId } },
        select: { id: true, schema: true },
      });
      for (const sib of siblings) {
        if (!Array.isArray(sib.schema)) continue;
        const sibFields = sib.schema as Array<Record<string, unknown>>;
        let changed = false;
        for (const f of sibFields) {
          if (!f || typeof f !== 'object') continue;
          const ref = f.commonFieldRef;
          if (!ref || typeof ref !== 'string') continue;
          if (ref in renames) {
            f.commonFieldRef = renames[ref];
            changed = true;
          } else if (deletions.has(ref)) {
            delete f.commonFieldRef;
            changed = true;
          }
        }
        if (changed) {
          await client.fe_workbench_form.update({
            where: { id: sib.id },
            data: {
              schema: sibFields as Prisma.InputJsonValue,
              updatedAt: nowEpoch(),
            },
          });
        }
      }
    }
  }
}

/** Soft delete a single workbench form (blocks role='common-fields'). */
export async function deleteWorkbenchForm(
  tx: Tx,
  projectId: string,
  formId: string,
): Promise<void> {
  const client = tx as PrismaClient;
  const f = await client.fe_workbench_form.findFirst({
    where: { id: formId, projectId, softDelete: false },
    select: { role: true },
  });
  if (!f) throw new Error(`WorkbenchForm not found: ${formId}`);
  if (f.role === 'common-fields') {
    throw new Error(
      "Cannot delete the General Information form — it holds the component's common-fields definitions.",
    );
  }
  await client.fe_workbench_form.update({
    where: { id: formId },
    data: { softDelete: true, updatedAt: nowEpoch() },
  });
}

/** Bulk soft-delete all non-common-fields forms in a project (reset workbench). */
export async function bulkDeleteWorkbenchForms(
  tx: Tx,
  projectId: string,
): Promise<number> {
  const client = tx as PrismaClient;
  const targets = await client.fe_workbench_form.findMany({
    where: { projectId, softDelete: false, NOT: { role: 'common-fields' } },
    select: { id: true },
  });
  const ids = targets.map((t) => t.id);
  if (!ids.length) return 0;
  await client.fe_workbench_form.updateMany({
    where: { id: { in: ids } },
    data: { softDelete: true, updatedAt: nowEpoch() },
  });
  return ids.length;
}

// ─── Reviewer Mode ────────────────────────────────────────────────────────────

/**
 * Stamp reviewer approval on a workbench form. Idempotent. `approverName`
 * comes from the JWT claims of the acting user.
 */
export async function approveWorkbenchForm(
  tx: Tx,
  formId: string,
  approverName: string,
): Promise<void> {
  await (tx as PrismaClient).fe_workbench_form.update({
    where: { id: formId },
    data: {
      reviewerApproved: true,
      reviewerApprovedAt: new Date(),
      reviewerApprovedBy: approverName,
      status: 'approved',
      updatedAt: nowEpoch(),
    },
  });
}

// ─── General-Information form sync ───────────────────────────────────────────

/**
 * Create (or refresh) the role='common-fields' workbench form that mirrors the
 * component's `commonFields` JSON column. Idempotent. Returns `{ uid, created }`.
 */
export async function syncGeneralInfoForm(
  tx: Tx,
  projectId: string,
  componentId: string,
): Promise<{ uid: string; created: boolean }> {
  const client = tx as PrismaClient;
  const cmp = await client.fe_component.findFirst({
    where: { id: componentId, projectId },
    select: { commonFields: true },
  });
  if (!cmp) throw new Error(`Component not found: ${componentId}`);

  const fields = Array.isArray(cmp.commonFields)
    ? (cmp.commonFields as unknown[])
    : [];

  const existing = await client.fe_workbench_form.findFirst({
    where: { projectId, componentId, role: 'common-fields' },
    select: { id: true, uid: true },
  });

  if (existing) {
    await client.fe_workbench_form.update({
      where: { id: existing.id },
      data: {
        schema: fields as Prisma.InputJsonValue,
        fieldCount: countLeafFields(fields),
        softDelete: false,
        updatedAt: nowEpoch(),
      },
    });
    return { uid: existing.uid ?? '', created: false };
  }

  const used = await collectUsedUids(tx);
  const formUid = mintUniqueUid(used);
  if (!formUid) throw new Error('Could not generate a unique form UID');

  const stampedFields = [...fields];
  ensureFieldUids(stampedFields, used);

  const proj = await client.fe_project.findUnique({
    where: { id: projectId },
    select: { defaultLanguage: true },
  });
  const defaultLang = proj?.defaultLanguage ?? 'en';
  const wid = `wf_gi_${componentId}`;

  await client.fe_workbench_form.upsert({
    where: { id: wid },
    create: {
      id: wid,
      projectId,
      componentId,
      formId: `general_information_${componentId}`,
      title: 'General Information',
      titleI18n: { [defaultLang]: 'General Information' },
      fileName: 'general-information.json',
      fileType: 'application/json',
      status: 'analyzed',
      schema: stampedFields as Prisma.InputJsonValue,
      choiceLists: {},
      choiceListMeta: {},
      fieldCount: countLeafFields(stampedFields),
      uid: formUid,
      role: 'common-fields',
      updatedAt: nowEpoch(),
    },
    update: {
      schema: stampedFields as Prisma.InputJsonValue,
      fieldCount: countLeafFields(stampedFields),
      softDelete: false,
      updatedAt: nowEpoch(),
    },
  });

  return { uid: formUid, created: true };
}
