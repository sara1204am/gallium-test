/**
 * Form Engine — authoring service.
 *
 * Wraps all FE repository calls behind the service layer (Route Handlers must
 * NOT import `@/server/repositories/*` directly — Controller → Service →
 * Repository). Every function takes `RequestContext` first and throws typed
 * errors from `@/server/http/errors`. Returns plain DTOs.
 *
 * Restored + adapted from master:
 *   - `form_engine_workbench_form` → `fe_workbench_form` (via the repositories);
 *   - the autosave + create paths use the single `schema` field list (master
 *     used `fields`);
 *   - the snapshot signature takes `{ notes, label, createdBy }`;
 *   - AI analyze is OUT OF SCOPE for this phase — `getAnalyzableForm` is the
 *     non-AI pre-flight only; the AI enqueue itself is a Phase 8 seam.
 */

import type { RequestContext } from '../../http/context';
import { ConflictError, NotFoundError } from '../../http/errors';
import {
  // Project
  resolveSingletonProjectId,
  findProject,
  findProjectById,
  // Component
  findComponentsByProjectWithCounts,
  findComponentByIdWithCounts,
  createComponent,
  updateComponent,
  deleteComponent,
  syncGeneralInfoForm,
  // Service
  findServicesByProjectWithCounts,
  findServiceById,
  createService,
  updateService,
  deleteService,
  getServiceFormIds,
  replaceServiceForms,
  // WorkbenchForm
  findWorkbenchFormsByProject,
  findWorkbenchFormById,
  resolveWorkbenchFormId,
  createWorkbenchForm,
  updateWorkbenchForm,
  deleteWorkbenchForm,
  bulkDeleteWorkbenchForms,
  approveWorkbenchForm,
  appendUndoEntry,
  applyUndo,
  applyRedo,
  getUndoStatus,
  // Catalog
  findCatalogsByProject,
  findCatalogById,
  createCatalog,
  updateCatalog,
  deleteCatalog,
  promoteInlineLists,
  dedupCatalogsByValue,
  // FormVersion
  listVersions,
  snapshotForm,
  restoreVersion,
} from '../../repositories/form-engine';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Resolve the singleton project id; throw `NotFoundError` if none exists. */
async function getProjectId(ctx: RequestContext): Promise<string> {
  const projectId = await resolveSingletonProjectId(ctx.prisma);
  if (!projectId) throw new NotFoundError('no_form_engine_project');
  return projectId;
}

/**
 * Resolve a workbench form's primary `id` from either the primary id (`wf_…`)
 * or the stable 8-char `uid`. Throws `NotFoundError` when neither matches.
 */
async function resolveFormId(
  ctx: RequestContext,
  projectId: string,
  idOrUid: string,
): Promise<string> {
  const id = await resolveWorkbenchFormId(ctx.prisma, projectId, idOrUid);
  if (!id) throw new NotFoundError('workbench_form_not_found');
  return id;
}

// ─── Project ─────────────────────────────────────────────────────────────────

export async function getProject(ctx: RequestContext) {
  const projectId = await getProjectId(ctx);
  const [project, components] = await Promise.all([
    findProject(ctx.prisma),
    findComponentsByProjectWithCounts(ctx.prisma, projectId),
  ]);
  if (!project) throw new NotFoundError('no_form_engine_project');
  return { project, components };
}

export async function getProjectForTranslate(ctx: RequestContext) {
  const projectId = await getProjectId(ctx);
  const project = await findProject(ctx.prisma);
  return { projectId, project };
}

// ─── Components ───────────────────────────────────────────────────────────────

export async function listComponents(ctx: RequestContext) {
  const projectId = await getProjectId(ctx);
  return findComponentsByProjectWithCounts(ctx.prisma, projectId);
}

export async function createComponentService(
  ctx: RequestContext,
  data: { name: string; description: string; icon: string; color: string },
) {
  const projectId = await getProjectId(ctx);
  return createComponent(ctx.prisma, { projectId, ...data });
}

export async function getComponent(ctx: RequestContext, componentId: string) {
  const projectId = await getProjectId(ctx);
  const component = await findComponentByIdWithCounts(ctx.prisma, projectId, componentId);
  if (!component) throw new NotFoundError('component_not_found');
  return component;
}

export async function updateComponentService(
  ctx: RequestContext,
  componentId: string,
  data: {
    name?: string;
    description?: string;
    icon?: string;
    color?: string;
    active?: boolean;
    commonFields?: unknown[];
  },
) {
  const projectId = await getProjectId(ctx);
  const existing = await findComponentByIdWithCounts(ctx.prisma, projectId, componentId);
  if (!existing) throw new NotFoundError('component_not_found');

  await updateComponent(ctx.prisma, componentId, data);
  // A commonFields update keeps the General-Information master form in sync.
  if (data.commonFields !== undefined) {
    await syncGeneralInfoForm(ctx.prisma, projectId, componentId);
  }
  return findComponentByIdWithCounts(ctx.prisma, projectId, componentId);
}

export async function deleteComponentService(
  ctx: RequestContext,
  componentId: string,
): Promise<void> {
  const projectId = await getProjectId(ctx);
  await deleteComponent(ctx.prisma, projectId, componentId);
}

export async function syncGeneralInfoFormService(
  ctx: RequestContext,
  componentId: string,
) {
  const projectId = await getProjectId(ctx);
  try {
    return await syncGeneralInfoForm(ctx.prisma, projectId, componentId);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Component not found')) {
      throw new NotFoundError('component_not_found');
    }
    throw e;
  }
}

// ─── Services ────────────────────────────────────────────────────────────────

export async function listServices(ctx: RequestContext, componentId?: string) {
  const projectId = await getProjectId(ctx);
  return findServicesByProjectWithCounts(ctx.prisma, projectId, componentId);
}

export async function createServiceService(
  ctx: RequestContext,
  data: {
    name: string;
    description: string;
    componentId?: string | null;
    isDefault?: boolean;
    color?: string | null;
    icon?: string | null;
    tabLabel?: string | null;
  },
) {
  const projectId = await getProjectId(ctx);
  return createService(ctx.prisma, { projectId, ...data });
}

export async function getService(ctx: RequestContext, serviceId: string) {
  const projectId = await getProjectId(ctx);
  const service = await findServiceById(ctx.prisma, projectId, serviceId);
  if (!service) throw new NotFoundError('service_not_found');
  return service;
}

export async function updateServiceService(
  ctx: RequestContext,
  serviceId: string,
  data: Parameters<typeof updateService>[2],
) {
  const projectId = await getProjectId(ctx);
  const existing = await findServiceById(ctx.prisma, projectId, serviceId);
  if (!existing) throw new NotFoundError('service_not_found');

  // parsed.data preserves present-in-body keys (incl. explicit null) — the
  // repository uses `'<field>' in data` checks for the branding sentinels.
  await updateService(ctx.prisma, serviceId, data);
  return findServiceById(ctx.prisma, projectId, serviceId);
}

export async function deleteServiceService(
  ctx: RequestContext,
  serviceId: string,
): Promise<void> {
  const projectId = await getProjectId(ctx);
  await deleteService(ctx.prisma, projectId, serviceId);
}

export async function getServiceForms(ctx: RequestContext, serviceId: string) {
  return getServiceFormIds(ctx.prisma, serviceId);
}

export async function setServiceForms(
  ctx: RequestContext,
  serviceId: string,
  formIds: string[],
): Promise<void> {
  await replaceServiceForms(ctx.prisma, serviceId, formIds);
}

// ─── WorkbenchForms ───────────────────────────────────────────────────────────

export async function listWorkbenchForms(
  ctx: RequestContext,
  filter?: { componentId?: string; serviceId?: string },
) {
  const projectId = await getProjectId(ctx);
  return findWorkbenchFormsByProject(ctx.prisma, projectId, filter ?? {});
}

export async function createWorkbenchFormService(
  ctx: RequestContext,
  data: Omit<Parameters<typeof createWorkbenchForm>[1], 'projectId'>,
) {
  const projectId = await getProjectId(ctx);
  return createWorkbenchForm(ctx.prisma, { projectId, ...data });
}

export async function getWorkbenchForm(ctx: RequestContext, formId: string) {
  const projectId = await getProjectId(ctx);
  const id = await resolveFormId(ctx, projectId, formId);
  const form = await findWorkbenchFormById(ctx.prisma, projectId, id);
  if (!form) throw new NotFoundError('workbench_form_not_found');
  return form;
}

/** Map FE repository sentinel errors to typed HTTP errors. */
function mapWorkbenchError(e: unknown): Error | null {
  if (!(e instanceof Error)) return null;
  if (e.message.startsWith('WorkbenchForm not found')) {
    return new NotFoundError('workbench_form_not_found');
  }
  if (e.message.includes('Cannot delete the General Information form')) {
    return new ConflictError('cannot_delete_common_fields_form', { reason: e.message });
  }
  return null;
}

export async function autosaveWorkbenchForm(
  ctx: RequestContext,
  formId: string,
  userId: string,
  userEmail: string,
  data: Parameters<typeof updateWorkbenchForm>[3],
): Promise<void> {
  const projectId = await getProjectId(ctx);
  const id = await resolveFormId(ctx, projectId, formId);

  // When the autosave touches `schema` and/or `columns`, capture the pre-update
  // state so the undo log can roll the form back to it. R9.1: every editor
  // mutation flows through autosave; without before/after snapshots the entry
  // exists but `applyUndo` finds no `fieldUid`/`beforeState` and the toolbar
  // Undo button never lights up.
  const tracksUndo = data.schema !== undefined || data.columns !== undefined;
  let beforeState: { schema?: unknown[]; columns?: unknown[] } | null = null;
  if (tracksUndo) {
    const existing = await ctx.prisma.fe_workbench_form.findFirst({
      where: { id, projectId, softDelete: false },
      select: { schema: true, columns: true },
    });
    if (existing) {
      beforeState = {};
      if (data.schema !== undefined) {
        beforeState.schema = Array.isArray(existing.schema)
          ? (existing.schema as unknown[])
          : [];
      }
      if (data.columns !== undefined) {
        beforeState.columns = Array.isArray(existing.columns)
          ? (existing.columns as unknown[])
          : [];
      }
    }
  }

  try {
    await updateWorkbenchForm(ctx.prisma, projectId, id, data);
  } catch (e) {
    const mapped = mapWorkbenchError(e);
    if (mapped) throw mapped;
    throw e;
  }

  // Undo-log writer: a `schema`/`columns` autosave records a full-form
  // checkpoint. `applyUndo` rolls the schema + columns back to `beforeState`.
  if (tracksUndo && beforeState) {
    const afterState: { schema?: unknown[]; columns?: unknown[] } = {};
    if (data.schema !== undefined) afterState.schema = data.schema ?? [];
    if (data.columns !== undefined) afterState.columns = data.columns ?? [];
    try {
      await appendUndoEntry(ctx.prisma, {
        formId: id,
        userId,
        userName: userEmail,
        opType: 'autosave',
        beforeState,
        afterState,
        description: 'Schema autosave',
      });
    } catch (logErr) {
      // Undo-log failure must never block an autosave.
      ctx.logger.warn({ err: logErr, formId: id }, 'fe: undo-log append failed');
    }
  }
}

export async function deleteWorkbenchFormService(
  ctx: RequestContext,
  formId: string,
): Promise<void> {
  const projectId = await getProjectId(ctx);
  const id = await resolveFormId(ctx, projectId, formId);
  try {
    await deleteWorkbenchForm(ctx.prisma, projectId, id);
  } catch (e) {
    const mapped = mapWorkbenchError(e);
    if (mapped) throw mapped;
    throw e;
  }
}

export async function bulkDeleteWorkbenchFormsService(
  ctx: RequestContext,
): Promise<number> {
  const projectId = await getProjectId(ctx);
  return bulkDeleteWorkbenchForms(ctx.prisma, projectId);
}

export async function approveWorkbenchFormService(
  ctx: RequestContext,
  formId: string,
  approverEmail: string,
): Promise<void> {
  const projectId = await getProjectId(ctx);
  const id = await resolveFormId(ctx, projectId, formId);
  await approveWorkbenchForm(ctx.prisma, id, approverEmail);
}

// ─── FormVersions ─────────────────────────────────────────────────────────────

export async function listFormVersions(ctx: RequestContext, formId: string) {
  const projectId = await getProjectId(ctx);
  const id = await resolveFormId(ctx, projectId, formId);
  return listVersions(ctx.prisma, id);
}

export async function snapshotFormService(
  ctx: RequestContext,
  formId: string,
  opts: { notes?: string; label?: string | null; createdBy?: string | null } = {},
) {
  const projectId = await getProjectId(ctx);
  const id = await resolveFormId(ctx, projectId, formId);
  try {
    // REQUIREMENTS R13: atomic multi-write — the version-create + currentVersion
    // bump must commit together, so run them in one transaction.
    return await ctx.prisma.$transaction((tx) => snapshotForm(tx, id, opts));
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('WorkbenchForm not found')) {
      throw new NotFoundError('workbench_form_not_found');
    }
    throw e;
  }
}

export async function restoreFormVersion(
  ctx: RequestContext,
  formId: string,
  version: number,
  createdBy?: string | null,
) {
  const projectId = await getProjectId(ctx);
  const id = await resolveFormId(ctx, projectId, formId);
  try {
    // REQUIREMENTS R13: atomic multi-write — overwrite-current + append-version
    // must commit together.
    return await ctx.prisma.$transaction((tx) => restoreVersion(tx, id, version, createdBy));
  } catch (e) {
    if (e instanceof Error && /not found/i.test(e.message)) {
      throw new NotFoundError('version_or_form_not_found');
    }
    throw e;
  }
}

// ─── Undo / Redo ─────────────────────────────────────────────────────────────

export async function undoFormEdit(
  ctx: RequestContext,
  formId: string,
  userId: string,
) {
  const projectId = await getProjectId(ctx);
  const id = await resolveFormId(ctx, projectId, formId);
  return applyUndo(ctx.prisma, id, userId);
}

export async function redoFormEdit(
  ctx: RequestContext,
  formId: string,
  userId: string,
) {
  const projectId = await getProjectId(ctx);
  const id = await resolveFormId(ctx, projectId, formId);
  return applyRedo(ctx.prisma, id, userId);
}

export async function getFormUndoStatus(
  ctx: RequestContext,
  formId: string,
  userId: string,
) {
  const projectId = await getProjectId(ctx);
  const id = await resolveFormId(ctx, projectId, formId);
  return getUndoStatus(ctx.prisma, id, userId);
}

// ─── FE Catalogs ─────────────────────────────────────────────────────────────

export async function listFeCatalogs(ctx: RequestContext, componentId?: string) {
  const projectId = await getProjectId(ctx);
  return findCatalogsByProject(ctx.prisma, projectId, componentId);
}

export async function createFeCatalog(
  ctx: RequestContext,
  data: {
    name: string;
    description: string;
    options: Record<string, unknown>[];
    componentId?: string | null;
    aliases: string[];
    title?: string | null;
    note?: string | null;
  },
) {
  const projectId = await getProjectId(ctx);
  return createCatalog(ctx.prisma, { projectId, ...data });
}

export async function getFeCatalog(ctx: RequestContext, catalogId: string) {
  const projectId = await getProjectId(ctx);
  const catalog = await findCatalogById(ctx.prisma, projectId, catalogId);
  if (!catalog) throw new NotFoundError('catalog_not_found');
  return catalog;
}

export async function updateFeCatalog(
  ctx: RequestContext,
  catalogId: string,
  data: Parameters<typeof updateCatalog>[2],
) {
  const projectId = await getProjectId(ctx);
  const existing = await findCatalogById(ctx.prisma, projectId, catalogId);
  if (!existing) throw new NotFoundError('catalog_not_found');
  // parsed.data preserves present-in-body keys — the repository's `'title' in
  // data` / `'note' in data` checks honour explicit-null clears.
  return updateCatalog(ctx.prisma, catalogId, data);
}

export async function deleteFeCatalog(
  ctx: RequestContext,
  catalogId: string,
): Promise<void> {
  const projectId = await getProjectId(ctx);
  // REQUIREMENTS R13: atomic multi-write — scrubbing catalog refs from sibling
  // forms + deleting the catalog must commit together.
  await ctx.prisma.$transaction((tx) => deleteCatalog(tx, projectId, catalogId));
}

export async function promoteInlineListsService(ctx: RequestContext) {
  const projectId = await getProjectId(ctx);
  return promoteInlineLists(ctx.prisma, projectId);
}

export async function dedupCatalogsService(ctx: RequestContext) {
  const projectId = await getProjectId(ctx);
  return dedupCatalogsByValue(ctx.prisma, projectId);
}

// ─── Project-scoped singleton project id (for publish/package routes) ─────────

/** Re-export so publish/package routes resolve the project id without the repo. */
export { resolveSingletonProjectId };

// ─── Uploaded-file metadata (MinIO key → owning workbench form) ───────────────

/**
 * Look up the size/mime/name recorded on the workbench form that owns a given
 * MinIO object key (set at upload time by POST /files). Returns `null` when no
 * row references the key. The route layer combines this with a storage
 * existence check — keeping Prisma out of the route per the Controller→Service
 * boundary.
 */
export async function getUploadedFileOwner(
  ctx: RequestContext,
  key: string,
): Promise<{ fileName: string; fileSize: number; fileType: string } | null> {
  const owner = await ctx.prisma.fe_workbench_form.findFirst({
    where: { fileKey: key },
    select: { fileName: true, fileSize: true, fileType: true },
  });
  return owner;
}

// ─── AI Analyze pre-flight (non-AI portion only) ─────────────────────────────

/**
 * Validate that a workbench form is in an analyzable state and resolve the
 * project language settings the analyze job needs. This is the NON-AI pre-flight
 * only — it performs no AI work and enqueues nothing.
 *
 * Phase 8b: the actual analyze enqueue lives in `ingest.service.ts`
 * (`enqueueAnalyze`), which calls this pre-flight and then produces the BullMQ
 * job consumed by apps/worker/src/jobs/form-engine-analyze.job.ts.
 */
export async function getAnalyzableForm(
  ctx: RequestContext,
  workbenchFormId: string,
): Promise<{
  id: string;
  fileKey: string;
  fileName: string;
  fileType: string;
  status: string;
  projectId: string;
  projectLanguages: string[];
  defaultLanguage: string;
}> {
  const form = await ctx.prisma.fe_workbench_form.findUnique({
    where: { id: workbenchFormId },
    select: {
      id: true,
      fileKey: true,
      fileName: true,
      fileType: true,
      status: true,
      projectId: true,
    },
  });
  if (!form) throw new NotFoundError('form_not_found');
  if (!form.fileKey) {
    // The route maps a 422-compatible error.
    throw Object.assign(new Error('no_file_uploaded'), { statusCode: 422 });
  }
  if (form.status === 'analyzing') {
    throw new ConflictError('already_analyzing');
  }

  const project = await findProjectById(ctx.prisma, form.projectId);
  const projectLanguages = project?.languages ?? ['en'];
  const defaultLanguage = project?.defaultLanguage ?? 'en';

  return {
    id: form.id,
    fileKey: form.fileKey,
    fileName: form.fileName,
    fileType: form.fileType || 'application/octet-stream',
    status: form.status,
    projectId: form.projectId,
    projectLanguages,
    defaultLanguage,
  };
}
