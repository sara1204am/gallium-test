/**
 * Form Engine — WorkbenchForm repository
 *
 * The central authoring entity. Covers:
 *  - CRUD (create / update / delete / bulk-delete)
 *  - List by project / component / service (with PSEUDO_FILTER for legacy rows)
 *  - Field-UID + choiceListMeta stamping on write
 *  - Common-fields propagation on update (mirror to component.commonFields +
 *    rewrite commonFieldRef on sibling forms)
 *  - Reviewer approval stamp
 *  - General-Information (role='common-fields') form sync
 *
 * Query logic ported from:
 *   casper-zn45/backend/src/routes/form-engine-author/index.ts
 *   (GET/POST/PUT/DELETE /workbench-forms, POST /approve, general-info-form/sync,
 *    workbenchFormWithExtras helper)
 */

import type { PrismaClient, Prisma } from '@prisma/client';
import type { WorkbenchForm, FieldElement, TableColumnDef } from '@ga10/shared';
import { normalizeFieldElements } from '@ga10/shared';
import {
  nextRowId,
  collectUsedUids,
  mintUniqueUid,
  ensureFieldUids,
  ensureChoiceListUids,
} from './uid';

type Tx = PrismaClient | Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

// ─── Common-field ref linting ─────────────────────────────────────────────────
// Port of casper lib.ts:validateCommonFieldRefs + COMMON_FIELD_REF_TYPES

const COMMON_FIELD_REF_TYPES: Record<string, Set<string>> = {
  full_name: new Set(['text', 'string', 'calculate']),
  prepared_by_name: new Set(['text', 'string', 'calculate']),
  approved_by_name: new Set(['text', 'string', 'calculate']),
  age: new Set(['integer', 'decimal', 'number', 'calculate']),
  date: new Set(['date', 'dateTime', 'datetime']),
  address: new Set(['text', 'textarea', 'string', 'calculate']),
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

// ─── Row → shared type ────────────────────────────────────────────────────────

type FormRow = Awaited<
  ReturnType<PrismaClient['form_engine_workbench_form']['findFirst']>
>;

export function workbenchFormRowToDto(f: NonNullable<FormRow>): WorkbenchForm {
  return {
    id: f.id,
    projectId: f.projectId,
    componentId: f.componentId ?? null,
    serviceId: f.serviceId ?? null,
    formId: f.formId,
    title: f.title,
    titleI18n: f.titleI18n ? (f.titleI18n as WorkbenchForm['titleI18n']) : null,
    uid: f.uid ?? null,
    fileName: f.fileName,
    fileSize: f.fileSize,
    fileType: f.fileType,
    fileKey: f.fileKey ?? null,
    status: f.status as WorkbenchForm['status'],
    serviceGroup: f.serviceGroup ?? null,
    // REQ-23: coerce legacy/AI-analyzed fields (top-level required/relevant/…)
    // to the canonical `validators`-nested shape so the strict autosave schema
    // accepts them and runtime validation is honored.
    fields: normalizeFieldElements(f.fields),
    choiceLists: f.choiceLists ? (f.choiceLists as unknown as WorkbenchForm['choiceLists']) : {},
    choiceListMeta: f.choiceListMeta ? (f.choiceListMeta as unknown as WorkbenchForm['choiceListMeta']) : {},
    columns: Array.isArray(f.columns) ? (f.columns as unknown as TableColumnDef[]) : [],
    detectedType: f.detectedType ?? null,
    detectedLanguages: f.detectedLanguages
      ? (f.detectedLanguages as string[])
      : null,
    confidence: f.confidence ?? null,
    analyzeError: f.analyzeError ?? null,
    schema: f.schema ? (f.schema as unknown as FieldElement[]) : null,
    role: (f.role as WorkbenchForm['role']) ?? 'data-collection',
    currentVersion: f.currentVersion,
    reviewerApproved: f.reviewerApproved,
    reviewerApprovedAt: f.reviewerApprovedAt?.toISOString() ?? null,
    reviewerApprovedBy: f.reviewerApprovedBy ?? null,
    note: f.note ?? null,
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt.toISOString(),
  };
}

/** Extended row with the service-id list (from the junction table). */
export interface WorkbenchFormWithExtras extends WorkbenchForm {
  serviceIds: string[];
  /** null until health-score computation is ported (Phase 2 follow-up). */
  health: null;
}

export async function decorateFormWithExtras(
  tx: Tx,
  form: WorkbenchForm,
): Promise<WorkbenchFormWithExtras> {
  const junctions = await (tx as PrismaClient).form_engine_service_form.findMany({
    where: { formId: form.id },
    select: { serviceId: true },
  });
  return { ...form, serviceIds: junctions.map((j) => j.serviceId), health: null };
}

// ─── Queries ──────────────────────────────────────────────────────────────────

// PSEUDO_FILTER: excludes legacy rows that older Casper builds wrote
// for common-fields data (safety net so the list doesn't surface them).
const PSEUDO_FILTER: Prisma.form_engine_workbench_formWhereInput = {
  NOT: [
    { formId: { startsWith: 'component_common_fields_' } },
    { fileName: 'common-fields.json' },
    { fileName: 'component-common-fields.json' },
  ],
};

/**
 * List workbench forms for a project, optionally filtered by component or
 * service. Applies PSEUDO_FILTER to exclude legacy pseudo-rows.
 */
export async function findWorkbenchFormsByProject(
  tx: Tx,
  projectId: string,
  opts: { componentId?: string; serviceId?: string } = {},
): Promise<WorkbenchFormWithExtras[]> {
  const rows = await (tx as PrismaClient).form_engine_workbench_form.findMany({
    where: {
      projectId,
      ...(opts.serviceId ? { serviceId: opts.serviceId } : {}),
      ...(opts.componentId ? { componentId: opts.componentId } : {}),
      ...PSEUDO_FILTER,
    },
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
  const row = await (tx as PrismaClient).form_engine_workbench_form.findFirst({
    where: { id: formId, projectId },
  });
  if (!row) return null;
  return decorateFormWithExtras(tx, workbenchFormRowToDto(row));
}

/**
 * Resolve a form's canonical primary `id` from either the primary id (`wf_…`)
 * or the stable 8-char `uid`. The editor + deep links use the uid as the public
 * identifier, so authoring endpoints accept both. The two id spaces never
 * collide, so the OR match is unambiguous. Returns null when neither matches.
 */
export async function resolveWorkbenchFormId(
  tx: Tx,
  projectId: string,
  idOrUid: string,
): Promise<string | null> {
  const row = await (tx as PrismaClient).form_engine_workbench_form.findFirst({
    where: { projectId, OR: [{ id: idOrUid }, { uid: idOrUid }] },
    select: { id: true },
  });
  return row?.id ?? null;
}

/** Fetch by unique uid (8-char hex). */
export async function findWorkbenchFormByUid(
  tx: Tx,
  uid: string,
): Promise<WorkbenchForm | null> {
  const row = await (tx as PrismaClient).form_engine_workbench_form.findFirst({
    where: { uid },
  });
  return row ? workbenchFormRowToDto(row) : null;
}

/**
 * Create a workbench form.
 * Mints a form UID, stamps field + choiceListMeta UIDs, lints commonFieldRefs.
 * Returns `{ id, uid }` for fast post-create redirect.
 */
export async function createWorkbenchForm(
  tx: Tx,
  data: {
    projectId: string;
    componentId?: string | null;
    serviceId?: string | null;
    formId?: string;
    title?: string;
    titleI18n?: Record<string, string>;
    fileName?: string;
    fileSize?: number;
    fileType?: string;
    fileKey?: string | null;
    status?: string;
    serviceGroup?: string | null;
    fields?: unknown[];
    choiceLists?: Record<string, unknown[]>;
    choiceListMeta?: Record<string, unknown>;
    columns?: unknown[];
    detectedType?: string | null;
    detectedLanguages?: string[];
    confidence?: number | null;
    analyzeError?: string | null;
    schema?: unknown;
    role?: string;
    note?: string | null;
  },
): Promise<{ id: string; uid: string }> {
  const used = await collectUsedUids(tx);
  const id = nextRowId('wf');
  const uid = mintUniqueUid(used);
  if (!uid) throw new Error('Could not generate a unique form UID after 30 attempts');

  const fields = Array.isArray(data.fields) ? [...data.fields] : [];
  ensureFieldUids(fields, used);
  validateCommonFieldRefs(fields);

  const choiceLists =
    data.choiceLists && typeof data.choiceLists === 'object' && !Array.isArray(data.choiceLists)
      ? data.choiceLists
      : {};
  const choiceListMeta = ensureChoiceListUids(
    choiceLists,
    data.choiceListMeta ?? {},
    used,
  );

  await (tx as PrismaClient).form_engine_workbench_form.create({
    data: {
      id,
      projectId: data.projectId,
      componentId: data.componentId ?? null,
      serviceId: data.serviceId ?? null,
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
      fields: fields as Prisma.InputJsonValue,
      choiceLists: choiceLists as Prisma.InputJsonValue,
      choiceListMeta: choiceListMeta as Prisma.InputJsonValue,
      columns: (Array.isArray(data.columns) ? data.columns : []) as Prisma.InputJsonValue,
      detectedType: data.detectedType ?? null,
      detectedLanguages: data.detectedLanguages as Prisma.InputJsonValue | undefined,
      confidence: data.confidence ?? null,
      analyzeError: data.analyzeError ?? null,
      schema: data.schema as Prisma.InputJsonValue | undefined,
      role: data.role ?? 'data-collection',
      note: data.note ?? null,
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
  const row = await (tx as PrismaClient).form_engine_workbench_form.findFirst({
    where: { projectId, formId, ...(excludeId ? { NOT: { id: excludeId } } : {}) },
    select: { id: true },
  });
  return row !== null;
}

/**
 * Autosave update. Only keys present in `data` are written.
 * Stamps field UIDs and choiceListMeta UIDs when those keys are present.
 * Handles common-fields propagation when the form has role='common-fields'.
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
    fields: unknown[];
    choiceLists: Record<string, unknown[]>;
    choiceListMeta: Record<string, unknown>;
    columns: unknown[];
    detectedType: string | null;
    detectedLanguages: string[];
    confidence: number | null;
    analyzeError: string | null;
    schema: unknown;
    serviceId: string | null;
    componentId: string | null;
    role: string;
    note: string | null;
  }>,
): Promise<void> {
  const existing = await (tx as PrismaClient).form_engine_workbench_form.findFirst({
    where: { id: formId, projectId },
    select: {
      fields: true,
      role: true,
      componentId: true,
    },
  });
  if (!existing) throw new Error(`WorkbenchForm not found: ${formId}`);

  const wasCommonFields =
    existing.role === 'common-fields' ||
    (await (async () => {
      const f = await (tx as PrismaClient).form_engine_workbench_form.findUnique({
        where: { id: formId },
        select: { formId: true },
      });
      return (f?.formId ?? '').startsWith('common_fields_');
    })());

  // Stamp UIDs when field-bearing keys are present
  let usedSet: Set<string> | null = null;
  const fields = 'fields' in data ? [...(data.fields ?? [])] : null;
  if (fields) {
    usedSet = await collectUsedUids(tx);
    ensureFieldUids(fields, usedSet);
    validateCommonFieldRefs(fields);
  }

  let resolvedChoiceListMeta = data.choiceListMeta;
  if (data.choiceLists && typeof data.choiceLists === 'object' && !Array.isArray(data.choiceLists)) {
    if (!usedSet) usedSet = await collectUsedUids(tx);
    resolvedChoiceListMeta = ensureChoiceListUids(
      data.choiceLists,
      data.choiceListMeta ?? {},
      usedSet,
    ) as Record<string, unknown>;
  }

  const update: Record<string, unknown> = { updatedAt: new Date() };
  const directKeys = [
    'formId', 'title', 'fileKey', 'status', 'serviceGroup',
    'detectedType', 'analyzeError', 'serviceId', 'componentId', 'note', 'role',
  ] as const;
  for (const k of directKeys) {
    if (k in data) update[k] = (data as Record<string, unknown>)[k];
  }
  if (fields) update.fields = fields;
  if ('choiceLists' in data) update.choiceLists = data.choiceLists;
  if ('columns' in data) update.columns = Array.isArray(data.columns) ? data.columns : [];
  if ('titleI18n' in data) update.titleI18n = data.titleI18n;
  if ('detectedLanguages' in data) update.detectedLanguages = data.detectedLanguages;
  if ('confidence' in data) update.confidence = data.confidence;
  if ('schema' in data) update.schema = data.schema;
  if (resolvedChoiceListMeta !== undefined) update.choiceListMeta = resolvedChoiceListMeta;

  await (tx as PrismaClient).form_engine_workbench_form.update({
    where: { id: formId },
    data: update as Prisma.form_engine_workbench_formUpdateInput,
  });

  // Common-fields propagation: when the GI form's `fields` changes, mirror
  // onto form_engine_component.commonFields AND rewrite commonFieldRef on
  // every sibling form in the project.
  if (fields && wasCommonFields && existing.componentId) {
    await (tx as PrismaClient).form_engine_component.update({
      where: { id: existing.componentId },
      data: { commonFields: fields as Prisma.InputJsonValue, updatedAt: new Date() },
    });

    const oldFields = Array.isArray(existing.fields) ? (existing.fields as Array<Record<string, unknown>>) : [];
    const newFields = fields as Array<Record<string, unknown>>;

    const oldNames = new Set(oldFields.filter((f) => f?.name).map((f) => f.name as string));
    const newNames = new Set(newFields.filter((f) => f?.name).map((f) => f.name as string));

    // Build rename map (positional — same length arrays, position-matched)
    const renames: Record<string, string> = {};
    if (oldFields.length === newFields.length) {
      for (let i = 0; i < oldFields.length; i++) {
        const on = oldFields[i]?.name as string | undefined;
        const nn = newFields[i]?.name as string | undefined;
        if (on && nn && on !== nn && !newNames.has(on)) renames[on] = nn;
      }
    }
    const deletions = new Set<string>();
    for (const n of oldNames) {
      if (!newNames.has(n) && !(n in renames)) deletions.add(n);
    }

    if (Object.keys(renames).length || deletions.size) {
      const siblings = await (tx as PrismaClient).form_engine_workbench_form.findMany({
        where: { projectId, NOT: { id: formId } },
        select: { id: true, fields: true },
      });
      for (const sib of siblings) {
        if (!Array.isArray(sib.fields)) continue;
        const sibFields = sib.fields as Array<Record<string, unknown>>;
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
          await (tx as PrismaClient).form_engine_workbench_form.update({
            where: { id: sib.id },
            data: { fields: sibFields as Prisma.InputJsonValue, updatedAt: new Date() },
          });
        }
      }
    }
  }
}

/** Hard delete a single workbench form (blocks deletion of role='common-fields'). */
export async function deleteWorkbenchForm(
  tx: Tx,
  projectId: string,
  formId: string,
): Promise<void> {
  const f = await (tx as PrismaClient).form_engine_workbench_form.findFirst({
    where: { id: formId, projectId },
    select: { role: true },
  });
  if (!f) throw new Error(`WorkbenchForm not found: ${formId}`);
  if (f.role === 'common-fields') {
    throw new Error(
      'Cannot delete the General Information form — it holds the component\'s common-fields definitions.',
    );
  }
  await (tx as PrismaClient).form_engine_workbench_form.deleteMany({
    where: { id: formId, projectId },
  });
}

/** Bulk delete all non-common-fields forms in a project (reset workbench). */
export async function bulkDeleteWorkbenchForms(
  tx: Tx,
  projectId: string,
): Promise<number> {
  const targets = await (tx as PrismaClient).form_engine_workbench_form.findMany({
    where: { projectId, NOT: { role: 'common-fields' } },
    select: { id: true },
  });
  const ids = targets.map((t) => t.id);
  if (!ids.length) return 0;
  await (tx as PrismaClient).form_engine_workbench_form.deleteMany({
    where: { id: { in: ids } },
  });
  return ids.length;
}

// ─── Reviewer Mode ────────────────────────────────────────────────────────────

/**
 * Stamp reviewer approval on a workbench form. Idempotent.
 * `approverName` comes from the JWT claims of the acting user.
 */
export async function approveWorkbenchForm(
  tx: Tx,
  formId: string,
  approverName: string,
): Promise<void> {
  await (tx as PrismaClient).form_engine_workbench_form.update({
    where: { id: formId },
    data: {
      reviewerApproved: true,
      reviewerApprovedAt: new Date(),
      reviewerApprovedBy: approverName,
    },
  });
}

// ─── General-Information form sync ───────────────────────────────────────────

/**
 * Create (or refresh) the role='common-fields' workbench form that mirrors the
 * component's `commonFields` JSONB column. Idempotent. Returns `{ uid, created }`.
 *
 * Port of Casper's `_ensure_general_info_form` / POST general-info-form/sync.
 */
export async function syncGeneralInfoForm(
  tx: Tx,
  projectId: string,
  componentId: string,
): Promise<{ uid: string; created: boolean }> {
  const cmp = await (tx as PrismaClient).form_engine_component.findFirst({
    where: { id: componentId, projectId },
    select: { commonFields: true },
  });
  if (!cmp) throw new Error(`Component not found: ${componentId}`);

  const fields = Array.isArray(cmp.commonFields)
    ? (cmp.commonFields as unknown[])
    : [];

  const existing = await (tx as PrismaClient).form_engine_workbench_form.findFirst({
    where: { projectId, componentId, role: 'common-fields' },
    select: { id: true, uid: true },
  });

  if (existing) {
    await (tx as PrismaClient).form_engine_workbench_form.update({
      where: { id: existing.id },
      data: { fields: fields as Prisma.InputJsonValue, updatedAt: new Date() },
    });
    return { uid: existing.uid ?? '', created: false };
  }

  const used = await collectUsedUids(tx);
  const formUid = mintUniqueUid(used);
  if (!formUid) throw new Error('Could not generate a unique form UID');

  const stampedFields = [...fields];
  ensureFieldUids(stampedFields, used);

  const firstSvc = await (tx as PrismaClient).form_engine_service.findFirst({
    where: { componentId },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  const proj = await (tx as PrismaClient).form_engine_project.findUnique({
    where: { id: projectId },
    select: { defaultLanguage: true },
  });
  const defaultLang = proj?.defaultLanguage ?? 'en';
  const wid = `wf_gi_${componentId}`;

  await (tx as PrismaClient).form_engine_workbench_form.upsert({
    where: { id: wid },
    create: {
      id: wid,
      projectId,
      componentId,
      serviceId: firstSvc?.id ?? null,
      formId: `general_information_${componentId}`,
      title: 'General Information',
      titleI18n: { [defaultLang]: 'General Information' },
      fileName: 'general-information.json',
      fileType: 'application/json',
      status: 'analyzed',
      fields: stampedFields as Prisma.InputJsonValue,
      choiceLists: {},
      choiceListMeta: {},
      uid: formUid,
      role: 'common-fields',
    },
    update: {
      fields: stampedFields as Prisma.InputJsonValue,
      updatedAt: new Date(),
    },
  });

  return { uid: formUid, created: true };
}
