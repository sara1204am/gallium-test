/**
 * Form Engine — authoring service.
 *
 * Wraps all FE-1 repository calls that were previously made directly from
 * Route Handlers. Route Handlers must NOT import `@/server/repositories/*`
 * directly (server-layer.md rule: Controller → Service → Repository).
 *
 * All functions take `RequestContext` as the first argument and throw typed
 * errors from `@/server/http/errors` (NotFoundError, ConflictError, etc.).
 * They return plain DTO objects — never raw Prisma types.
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

/**
 * Resolve the singleton project id and throw `NotFoundError` if none exists.
 * All authoring operations are scoped to this single project.
 */
async function getProjectId(ctx: RequestContext): Promise<string> {
  const projectId = await resolveSingletonProjectId(ctx.prisma);
  if (!projectId) throw new NotFoundError('no_form_engine_project');
  return projectId;
}

/**
 * Resolve a workbench form's primary `id` from either the primary id (`wf_…`)
 * or the stable 8-char `uid`. The editor + deep links use the uid as the public
 * identifier, so every authoring endpoint must accept both. The two id spaces
 * never collide (one is `wf_…`, the other 8-char hex), so an OR match is safe.
 * Throws `NotFoundError` when neither matches within the project.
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

// ─── Components ───────────────────────────────────────────────────────────────

export async function listComponents(ctx: RequestContext) {
  const projectId = await getProjectId(ctx);
  return findComponentsByProjectWithCounts(ctx.prisma, projectId);
}

export async function createComponentService(
  ctx: RequestContext,
  data: {
    name: string;
    description: string;
    icon: string;
    color: string;
  },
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

export async function listServices(
  ctx: RequestContext,
  componentId?: string,
) {
  const projectId = await getProjectId(ctx);
  return findServicesByProjectWithCounts(ctx.prisma, projectId, componentId);
}

export async function createServiceService(
  ctx: RequestContext,
  data: {
    name: string;
    description: string;
    componentId?: string | null;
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
  data: Record<string, unknown>,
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

export async function getProjectForTranslate(ctx: RequestContext) {
  const projectId = await getProjectId(ctx);
  const project = await findProject(ctx.prisma);
  return { projectId, project };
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
  data: Record<string, unknown>,
) {
  const projectId = await getProjectId(ctx);
  return createWorkbenchForm(ctx.prisma, { projectId, ...data } as Parameters<typeof createWorkbenchForm>[1]);
}

export async function getWorkbenchForm(ctx: RequestContext, formId: string) {
  const projectId = await getProjectId(ctx);
  const id = await resolveFormId(ctx, projectId, formId);
  const form = await findWorkbenchFormById(ctx.prisma, projectId, id);
  if (!form) throw new NotFoundError('workbench_form_not_found');
  return form;
}

/** Map FE-1 repository sentinel errors to typed HTTP errors. */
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
  data: Record<string, unknown>,
): Promise<void> {
  const projectId = await getProjectId(ctx);
  const id = await resolveFormId(ctx, projectId, formId);
  try {
    await updateWorkbenchForm(ctx.prisma, projectId, id, data as Parameters<typeof updateWorkbenchForm>[3]);
  } catch (e) {
    const mapped = mapWorkbenchError(e);
    if (mapped) throw mapped;
    throw e;
  }

  // Undo-log writer: a `fields` autosave records an editor checkpoint. Use the
  // canonical id so undo history keys consistently regardless of whether the
  // caller passed the uid or the id.
  if (data.fields !== undefined) {
    try {
      await appendUndoEntry(ctx.prisma, {
        formId: id,
        userId,
        userName: userEmail,
        opType: 'autosave',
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
  notes: string,
) {
  const projectId = await getProjectId(ctx);
  const id = await resolveFormId(ctx, projectId, formId);
  try {
    return await snapshotForm(ctx.prisma, id, notes);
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
) {
  const projectId = await getProjectId(ctx);
  const id = await resolveFormId(ctx, projectId, formId);
  try {
    return await restoreVersion(ctx.prisma, id, version);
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

export async function listFeCatalogs(
  ctx: RequestContext,
  componentId?: string,
) {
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
  data: Record<string, unknown>,
) {
  const projectId = await getProjectId(ctx);
  const existing = await findCatalogById(ctx.prisma, projectId, catalogId);
  if (!existing) throw new NotFoundError('catalog_not_found');
  // parsed.data preserves present-in-body keys — the repository's
  // `'title' in data` / `'note' in data` checks honour explicit-null clears.
  return updateCatalog(ctx.prisma, catalogId, data as Parameters<typeof updateCatalog>[2]);
}

export async function deleteFeCatalog(
  ctx: RequestContext,
  catalogId: string,
): Promise<void> {
  const projectId = await getProjectId(ctx);
  await deleteCatalog(ctx.prisma, projectId, catalogId);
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

/**
 * Re-export so the publish/package routes can resolve the project id
 * without importing the repository directly.
 */
export { resolveSingletonProjectId };

// ─── AI Analyze pre-flight ───────────────────────────────────────────────────

/**
 * Validate that a workbench form is in an analyzable state, then resolve the
 * project language settings needed by the queue job. Throws on invalid state.
 * Returns the form data and project language settings for the caller to enqueue.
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
  const form = await ctx.prisma.form_engine_workbench_form.findUnique({
    where: { id: workbenchFormId },
    select: { id: true, fileKey: true, fileName: true, fileType: true, status: true, projectId: true },
  });
  if (!form) throw new NotFoundError('form_not_found');
  if (!form.fileKey) {
    // Use a ConflictError subtype-compatible error — the route maps this to 422.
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
