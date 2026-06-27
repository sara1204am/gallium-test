import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as repo from '../../repositories/form-engine';

// Mock the entire FE repository barrel — the service is the unit under test.
vi.mock('../../repositories/form-engine', () => ({
  resolveSingletonProjectId: vi.fn(),
  findProject: vi.fn(),
  findProjectById: vi.fn(),
  findComponentsByProjectWithCounts: vi.fn(),
  findComponentByIdWithCounts: vi.fn(),
  createComponent: vi.fn(),
  updateComponent: vi.fn(),
  deleteComponent: vi.fn(),
  syncGeneralInfoForm: vi.fn(),
  findServicesByProjectWithCounts: vi.fn(),
  findServiceById: vi.fn(),
  createService: vi.fn(),
  updateService: vi.fn(),
  deleteService: vi.fn(),
  getServiceFormIds: vi.fn(),
  replaceServiceForms: vi.fn(),
  findWorkbenchFormsByProject: vi.fn(),
  findWorkbenchFormById: vi.fn(),
  resolveWorkbenchFormId: vi.fn(),
  createWorkbenchForm: vi.fn(),
  updateWorkbenchForm: vi.fn(),
  deleteWorkbenchForm: vi.fn(),
  bulkDeleteWorkbenchForms: vi.fn(),
  approveWorkbenchForm: vi.fn(),
  appendUndoEntry: vi.fn(),
  applyUndo: vi.fn(),
  applyRedo: vi.fn(),
  getUndoStatus: vi.fn(),
  findCatalogsByProject: vi.fn(),
  findCatalogById: vi.fn(),
  createCatalog: vi.fn(),
  updateCatalog: vi.fn(),
  deleteCatalog: vi.fn(),
  promoteInlineLists: vi.fn(),
  dedupCatalogsByValue: vi.fn(),
  listVersions: vi.fn(),
  snapshotForm: vi.fn(),
  restoreVersion: vi.fn(),
}));

import {
  getProject,
  getProjectForTranslate,
  listComponents,
  createComponentService,
  getComponent,
  updateComponentService,
  deleteComponentService,
  syncGeneralInfoFormService,
  listServices,
  createServiceService,
  getService,
  updateServiceService,
  deleteServiceService,
  getServiceForms,
  setServiceForms,
  listWorkbenchForms,
  createWorkbenchFormService,
  getWorkbenchForm,
  autosaveWorkbenchForm,
  deleteWorkbenchFormService,
  bulkDeleteWorkbenchFormsService,
  approveWorkbenchFormService,
  listFormVersions,
  snapshotFormService,
  restoreFormVersion,
  undoFormEdit,
  redoFormEdit,
  getFormUndoStatus,
  listFeCatalogs,
  createFeCatalog,
  getFeCatalog,
  updateFeCatalog,
  deleteFeCatalog,
  promoteInlineListsService,
  dedupCatalogsService,
  getUploadedFileOwner,
  getAnalyzableForm,
} from './authoring.service';
import { ConflictError, NotFoundError } from '../../http/errors';
import type { RequestContext } from '../../http/context';

// ── Fake context ─────────────────────────────────────────────────────────────
// prisma is filled per-test with the model accessors a given path touches.
function makeCtx(prismaOver: Record<string, unknown> = {}): RequestContext {
  return {
    requestId: 'req',
    prisma: {
      $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn({})),
      fe_workbench_form: {
        findFirst: vi.fn().mockResolvedValue(null),
        findUnique: vi.fn().mockResolvedValue(null),
      },
      ...prismaOver,
    },
    logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
  } as unknown as RequestContext;
}

beforeEach(() => {
  vi.clearAllMocks();
  // Default: a project exists and form-id resolution succeeds.
  vi.mocked(repo.resolveSingletonProjectId).mockResolvedValue('proj-1');
  vi.mocked(repo.resolveWorkbenchFormId).mockResolvedValue('wf-1');
});

// ── getProjectId helper (exercised via every path) ───────────────────────────
describe('authoring.service — project resolution', () => {
  it('getProject returns project + components', async () => {
    vi.mocked(repo.findProject).mockResolvedValue({ id: 'proj-1' } as never);
    vi.mocked(repo.findComponentsByProjectWithCounts).mockResolvedValue([] as never);
    await expect(getProject(makeCtx())).resolves.toEqual({ project: { id: 'proj-1' }, components: [] });
  });

  it('getProject throws NotFoundError when no project id resolves', async () => {
    vi.mocked(repo.resolveSingletonProjectId).mockResolvedValue(null);
    await expect(getProject(makeCtx())).rejects.toMatchObject({
      constructor: NotFoundError,
      code: 'no_form_engine_project',
    });
  });

  it('getProject throws NotFoundError when project row is missing', async () => {
    vi.mocked(repo.findProject).mockResolvedValue(null);
    vi.mocked(repo.findComponentsByProjectWithCounts).mockResolvedValue([] as never);
    await expect(getProject(makeCtx())).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getProjectForTranslate returns projectId + project', async () => {
    vi.mocked(repo.findProject).mockResolvedValue({ id: 'proj-1' } as never);
    await expect(getProjectForTranslate(makeCtx())).resolves.toEqual({
      projectId: 'proj-1',
      project: { id: 'proj-1' },
    });
  });
});

// ── Components ────────────────────────────────────────────────────────────────
describe('authoring.service — components', () => {
  it('listComponents delegates with the project id', async () => {
    vi.mocked(repo.findComponentsByProjectWithCounts).mockResolvedValue([{ id: 'c1' }] as never);
    await expect(listComponents(makeCtx())).resolves.toEqual([{ id: 'c1' }]);
    expect(repo.findComponentsByProjectWithCounts).toHaveBeenCalledWith(expect.anything(), 'proj-1');
  });

  it('createComponentService injects projectId', async () => {
    vi.mocked(repo.createComponent).mockResolvedValue({ id: 'c1' } as never);
    await createComponentService(makeCtx(), { name: 'N', description: 'D', icon: 'i', color: '#fff' });
    expect(repo.createComponent).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ projectId: 'proj-1', name: 'N' }),
    );
  });

  it('getComponent throws NotFoundError when missing', async () => {
    vi.mocked(repo.findComponentByIdWithCounts).mockResolvedValue(null);
    await expect(getComponent(makeCtx(), 'c1')).rejects.toMatchObject({
      constructor: NotFoundError,
      code: 'component_not_found',
    });
  });

  it('getComponent returns the component when found', async () => {
    vi.mocked(repo.findComponentByIdWithCounts).mockResolvedValue({ id: 'c1' } as never);
    await expect(getComponent(makeCtx(), 'c1')).resolves.toEqual({ id: 'c1' });
  });

  it('updateComponentService throws NotFoundError when missing', async () => {
    vi.mocked(repo.findComponentByIdWithCounts).mockResolvedValue(null);
    await expect(updateComponentService(makeCtx(), 'c1', { name: 'x' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('updateComponentService syncs the general-info form when commonFields changes', async () => {
    vi.mocked(repo.findComponentByIdWithCounts)
      .mockResolvedValueOnce({ id: 'c1' } as never) // existence check
      .mockResolvedValueOnce({ id: 'c1', updated: true } as never); // return
    vi.mocked(repo.updateComponent).mockResolvedValue(undefined as never);
    vi.mocked(repo.syncGeneralInfoForm).mockResolvedValue(undefined as never);
    await updateComponentService(makeCtx(), 'c1', { commonFields: [] });
    expect(repo.syncGeneralInfoForm).toHaveBeenCalledWith(expect.anything(), 'proj-1', 'c1');
  });

  it('updateComponentService does NOT sync when commonFields is absent', async () => {
    vi.mocked(repo.findComponentByIdWithCounts).mockResolvedValue({ id: 'c1' } as never);
    vi.mocked(repo.updateComponent).mockResolvedValue(undefined as never);
    await updateComponentService(makeCtx(), 'c1', { name: 'renamed' });
    expect(repo.syncGeneralInfoForm).not.toHaveBeenCalled();
  });

  it('deleteComponentService delegates and resolves void', async () => {
    vi.mocked(repo.deleteComponent).mockResolvedValue(undefined as never);
    await expect(deleteComponentService(makeCtx(), 'c1')).resolves.toBeUndefined();
    expect(repo.deleteComponent).toHaveBeenCalledWith(expect.anything(), 'proj-1', 'c1');
  });

  it('syncGeneralInfoFormService maps "Component not found" to NotFoundError', async () => {
    vi.mocked(repo.syncGeneralInfoForm).mockRejectedValue(new Error('Component not found: c1'));
    await expect(syncGeneralInfoFormService(makeCtx(), 'c1')).rejects.toMatchObject({
      constructor: NotFoundError,
      code: 'component_not_found',
    });
  });

  it('syncGeneralInfoFormService rethrows other errors', async () => {
    vi.mocked(repo.syncGeneralInfoForm).mockRejectedValue(new Error('db down'));
    await expect(syncGeneralInfoFormService(makeCtx(), 'c1')).rejects.toThrow('db down');
  });
});

// ── Services ──────────────────────────────────────────────────────────────────
describe('authoring.service — services', () => {
  it('listServices passes the optional componentId through', async () => {
    vi.mocked(repo.findServicesByProjectWithCounts).mockResolvedValue([] as never);
    await listServices(makeCtx(), 'c1');
    expect(repo.findServicesByProjectWithCounts).toHaveBeenCalledWith(expect.anything(), 'proj-1', 'c1');
  });

  it('createServiceService injects projectId', async () => {
    vi.mocked(repo.createService).mockResolvedValue({ id: 's1' } as never);
    await createServiceService(makeCtx(), { name: 'S', description: 'D' });
    expect(repo.createService).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ projectId: 'proj-1', name: 'S' }),
    );
  });

  it('getService throws NotFoundError when missing', async () => {
    vi.mocked(repo.findServiceById).mockResolvedValue(null);
    await expect(getService(makeCtx(), 's1')).rejects.toMatchObject({ code: 'service_not_found' });
  });

  it('updateServiceService throws NotFoundError when missing', async () => {
    vi.mocked(repo.findServiceById).mockResolvedValue(null);
    await expect(updateServiceService(makeCtx(), 's1', {})).rejects.toBeInstanceOf(NotFoundError);
  });

  it('updateServiceService updates then re-reads', async () => {
    vi.mocked(repo.findServiceById)
      .mockResolvedValueOnce({ id: 's1' } as never)
      .mockResolvedValueOnce({ id: 's1', name: 'new' } as never);
    vi.mocked(repo.updateService).mockResolvedValue(undefined as never);
    await expect(updateServiceService(makeCtx(), 's1', { name: 'new' })).resolves.toEqual({ id: 's1', name: 'new' });
  });

  it('deleteServiceService delegates', async () => {
    vi.mocked(repo.deleteService).mockResolvedValue(undefined as never);
    await expect(deleteServiceService(makeCtx(), 's1')).resolves.toBeUndefined();
  });

  it('getServiceForms / setServiceForms delegate (no project resolution needed)', async () => {
    vi.mocked(repo.getServiceFormIds).mockResolvedValue(['f1'] as never);
    vi.mocked(repo.replaceServiceForms).mockResolvedValue(undefined as never);
    await expect(getServiceForms(makeCtx(), 's1')).resolves.toEqual(['f1']);
    await expect(setServiceForms(makeCtx(), 's1', ['f1', 'f2'])).resolves.toBeUndefined();
    expect(repo.replaceServiceForms).toHaveBeenCalledWith(expect.anything(), 's1', ['f1', 'f2']);
  });
});

// ── WorkbenchForms ────────────────────────────────────────────────────────────
describe('authoring.service — workbench forms', () => {
  it('listWorkbenchForms defaults the filter to {}', async () => {
    vi.mocked(repo.findWorkbenchFormsByProject).mockResolvedValue([] as never);
    await listWorkbenchForms(makeCtx());
    expect(repo.findWorkbenchFormsByProject).toHaveBeenCalledWith(expect.anything(), 'proj-1', {});
  });

  it('createWorkbenchFormService injects projectId', async () => {
    vi.mocked(repo.createWorkbenchForm).mockResolvedValue({ id: 'wf-1' } as never);
    await createWorkbenchFormService(makeCtx(), { name: 'F' } as never);
    expect(repo.createWorkbenchForm).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ projectId: 'proj-1' }),
    );
  });

  it('getWorkbenchForm throws NotFoundError when resolveFormId fails', async () => {
    vi.mocked(repo.resolveWorkbenchFormId).mockResolvedValue(null);
    await expect(getWorkbenchForm(makeCtx(), 'bad')).rejects.toMatchObject({
      constructor: NotFoundError,
      code: 'workbench_form_not_found',
    });
  });

  it('getWorkbenchForm throws NotFoundError when row missing post-resolution', async () => {
    vi.mocked(repo.findWorkbenchFormById).mockResolvedValue(null);
    await expect(getWorkbenchForm(makeCtx(), 'wf-1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('getWorkbenchForm returns the form', async () => {
    vi.mocked(repo.findWorkbenchFormById).mockResolvedValue({ id: 'wf-1' } as never);
    await expect(getWorkbenchForm(makeCtx(), 'wf-1')).resolves.toEqual({ id: 'wf-1' });
  });

  it('bulkDeleteWorkbenchFormsService returns the count', async () => {
    vi.mocked(repo.bulkDeleteWorkbenchForms).mockResolvedValue(3 as never);
    await expect(bulkDeleteWorkbenchFormsService(makeCtx())).resolves.toBe(3);
  });

  it('approveWorkbenchFormService delegates with approver email', async () => {
    vi.mocked(repo.approveWorkbenchForm).mockResolvedValue(undefined as never);
    await approveWorkbenchFormService(makeCtx(), 'wf-1', 'a@a.com');
    expect(repo.approveWorkbenchForm).toHaveBeenCalledWith(expect.anything(), 'wf-1', 'a@a.com');
  });
});

// ── autosaveWorkbenchForm (undo-log seam) ────────────────────────────────────
describe('authoring.service — autosaveWorkbenchForm', () => {
  it('updates without undo capture when neither schema nor columns change', async () => {
    vi.mocked(repo.updateWorkbenchForm).mockResolvedValue(undefined as never);
    const ctx = makeCtx();
    await autosaveWorkbenchForm(ctx, 'wf-1', 'u1', 'u@u.com', { name: 'x' } as never);
    expect(repo.appendUndoEntry).not.toHaveBeenCalled();
    // no pre-read needed
    expect((ctx.prisma.fe_workbench_form as never as { findFirst: ReturnType<typeof vi.fn> }).findFirst)
      .not.toHaveBeenCalled();
  });

  it('captures before/after and appends an undo entry on a schema autosave', async () => {
    vi.mocked(repo.updateWorkbenchForm).mockResolvedValue(undefined as never);
    vi.mocked(repo.appendUndoEntry).mockResolvedValue(undefined as never);
    const ctx = makeCtx({
      fe_workbench_form: {
        findFirst: vi.fn().mockResolvedValue({ schema: [{ a: 1 }], columns: 'not-array' }),
      },
    });
    await autosaveWorkbenchForm(ctx, 'wf-1', 'u1', 'u@u.com', { schema: [{ a: 2 }], columns: [{ c: 1 }] } as never);
    expect(repo.appendUndoEntry).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        formId: 'wf-1',
        opType: 'autosave',
        // existing.columns was not an array → coerced to []
        beforeState: { schema: [{ a: 1 }], columns: [] },
        afterState: { schema: [{ a: 2 }], columns: [{ c: 1 }] },
      }),
    );
  });

  it('swallows an undo-log append failure (autosave must not fail)', async () => {
    vi.mocked(repo.updateWorkbenchForm).mockResolvedValue(undefined as never);
    vi.mocked(repo.appendUndoEntry).mockRejectedValue(new Error('log down'));
    const ctx = makeCtx({
      fe_workbench_form: { findFirst: vi.fn().mockResolvedValue({ schema: [], columns: [] }) },
    });
    await expect(
      autosaveWorkbenchForm(ctx, 'wf-1', 'u1', 'u@u.com', { schema: [{ a: 1 }] } as never),
    ).resolves.toBeUndefined();
    expect(ctx.logger.warn).toHaveBeenCalled();
  });

  it('maps "WorkbenchForm not found" from update to NotFoundError', async () => {
    vi.mocked(repo.updateWorkbenchForm).mockRejectedValue(new Error('WorkbenchForm not found'));
    await expect(
      autosaveWorkbenchForm(makeCtx(), 'wf-1', 'u1', 'u@u.com', { name: 'x' } as never),
    ).rejects.toMatchObject({ constructor: NotFoundError, code: 'workbench_form_not_found' });
  });

  it('rethrows an unmapped update error', async () => {
    vi.mocked(repo.updateWorkbenchForm).mockRejectedValue(new Error('boom'));
    await expect(
      autosaveWorkbenchForm(makeCtx(), 'wf-1', 'u1', 'u@u.com', { name: 'x' } as never),
    ).rejects.toThrow('boom');
  });
});

// ── deleteWorkbenchFormService error mapping ─────────────────────────────────
describe('authoring.service — deleteWorkbenchFormService', () => {
  it('maps the General-Information delete guard to ConflictError', async () => {
    vi.mocked(repo.deleteWorkbenchForm).mockRejectedValue(
      new Error('Cannot delete the General Information form'),
    );
    await expect(deleteWorkbenchFormService(makeCtx(), 'wf-1')).rejects.toMatchObject({
      constructor: ConflictError,
      code: 'cannot_delete_common_fields_form',
    });
  });

  it('maps "WorkbenchForm not found" to NotFoundError', async () => {
    vi.mocked(repo.deleteWorkbenchForm).mockRejectedValue(new Error('WorkbenchForm not found'));
    await expect(deleteWorkbenchFormService(makeCtx(), 'wf-1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rethrows an unmapped delete error', async () => {
    vi.mocked(repo.deleteWorkbenchForm).mockRejectedValue(new Error('other'));
    await expect(deleteWorkbenchFormService(makeCtx(), 'wf-1')).rejects.toThrow('other');
  });

  it('resolves void on success', async () => {
    vi.mocked(repo.deleteWorkbenchForm).mockResolvedValue(undefined as never);
    await expect(deleteWorkbenchFormService(makeCtx(), 'wf-1')).resolves.toBeUndefined();
  });
});

// ── FormVersions ──────────────────────────────────────────────────────────────
describe('authoring.service — form versions', () => {
  it('listFormVersions delegates with the resolved id', async () => {
    vi.mocked(repo.listVersions).mockResolvedValue([] as never);
    await listFormVersions(makeCtx(), 'wf-1');
    expect(repo.listVersions).toHaveBeenCalledWith(expect.anything(), 'wf-1');
  });

  it('snapshotFormService runs inside a transaction', async () => {
    vi.mocked(repo.snapshotForm).mockResolvedValue({ version: 2 } as never);
    const ctx = makeCtx();
    await expect(snapshotFormService(ctx, 'wf-1', { notes: 'n' })).resolves.toEqual({ version: 2 });
    expect(ctx.prisma.$transaction).toHaveBeenCalled();
  });

  it('snapshotFormService maps "WorkbenchForm not found" to NotFoundError', async () => {
    vi.mocked(repo.snapshotForm).mockRejectedValue(new Error('WorkbenchForm not found'));
    await expect(snapshotFormService(makeCtx(), 'wf-1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('snapshotFormService rethrows other errors', async () => {
    vi.mocked(repo.snapshotForm).mockRejectedValue(new Error('tx failure'));
    await expect(snapshotFormService(makeCtx(), 'wf-1')).rejects.toThrow('tx failure');
  });

  it('restoreFormVersion maps any "not found" error to NotFoundError', async () => {
    vi.mocked(repo.restoreVersion).mockRejectedValue(new Error('version Not Found'));
    await expect(restoreFormVersion(makeCtx(), 'wf-1', 3)).rejects.toMatchObject({
      constructor: NotFoundError,
      code: 'version_or_form_not_found',
    });
  });

  it('restoreFormVersion returns the repo result on success', async () => {
    vi.mocked(repo.restoreVersion).mockResolvedValue({ version: 3 } as never);
    await expect(restoreFormVersion(makeCtx(), 'wf-1', 3, 'u1')).resolves.toEqual({ version: 3 });
  });
});

// ── Undo / Redo ───────────────────────────────────────────────────────────────
describe('authoring.service — undo/redo', () => {
  it('undoFormEdit delegates with resolved id + userId', async () => {
    vi.mocked(repo.applyUndo).mockResolvedValue({ ok: true } as never);
    await expect(undoFormEdit(makeCtx(), 'wf-1', 'u1')).resolves.toEqual({ ok: true });
    expect(repo.applyUndo).toHaveBeenCalledWith(expect.anything(), 'wf-1', 'u1');
  });

  it('redoFormEdit delegates', async () => {
    vi.mocked(repo.applyRedo).mockResolvedValue({ ok: true } as never);
    await expect(redoFormEdit(makeCtx(), 'wf-1', 'u1')).resolves.toEqual({ ok: true });
  });

  it('getFormUndoStatus delegates', async () => {
    vi.mocked(repo.getUndoStatus).mockResolvedValue({ canUndo: true } as never);
    await expect(getFormUndoStatus(makeCtx(), 'wf-1', 'u1')).resolves.toEqual({ canUndo: true });
  });
});

// ── Catalogs ──────────────────────────────────────────────────────────────────
describe('authoring.service — catalogs', () => {
  it('listFeCatalogs delegates', async () => {
    vi.mocked(repo.findCatalogsByProject).mockResolvedValue([] as never);
    await listFeCatalogs(makeCtx(), 'c1');
    expect(repo.findCatalogsByProject).toHaveBeenCalledWith(expect.anything(), 'proj-1', 'c1');
  });

  it('createFeCatalog injects projectId', async () => {
    vi.mocked(repo.createCatalog).mockResolvedValue({ id: 'cat1' } as never);
    await createFeCatalog(makeCtx(), { name: 'N', description: 'D', options: [], aliases: [] });
    expect(repo.createCatalog).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ projectId: 'proj-1' }),
    );
  });

  it('getFeCatalog throws NotFoundError when missing', async () => {
    vi.mocked(repo.findCatalogById).mockResolvedValue(null);
    await expect(getFeCatalog(makeCtx(), 'cat1')).rejects.toMatchObject({ code: 'catalog_not_found' });
  });

  it('updateFeCatalog throws NotFoundError when missing', async () => {
    vi.mocked(repo.findCatalogById).mockResolvedValue(null);
    await expect(updateFeCatalog(makeCtx(), 'cat1', {})).rejects.toBeInstanceOf(NotFoundError);
  });

  it('updateFeCatalog updates when present', async () => {
    vi.mocked(repo.findCatalogById).mockResolvedValue({ id: 'cat1' } as never);
    vi.mocked(repo.updateCatalog).mockResolvedValue({ id: 'cat1', name: 'new' } as never);
    await expect(updateFeCatalog(makeCtx(), 'cat1', { name: 'new' })).resolves.toEqual({ id: 'cat1', name: 'new' });
  });

  it('deleteFeCatalog scrubs + deletes inside a transaction', async () => {
    vi.mocked(repo.deleteCatalog).mockResolvedValue(undefined as never);
    const ctx = makeCtx();
    await expect(deleteFeCatalog(ctx, 'cat1')).resolves.toBeUndefined();
    expect(ctx.prisma.$transaction).toHaveBeenCalled();
  });

  it('promoteInlineListsService + dedupCatalogsService delegate', async () => {
    vi.mocked(repo.promoteInlineLists).mockResolvedValue({ promoted: 1 } as never);
    vi.mocked(repo.dedupCatalogsByValue).mockResolvedValue({ merged: 2 } as never);
    await expect(promoteInlineListsService(makeCtx())).resolves.toEqual({ promoted: 1 });
    await expect(dedupCatalogsService(makeCtx())).resolves.toEqual({ merged: 2 });
  });
});

// ── getUploadedFileOwner ──────────────────────────────────────────────────────
describe('authoring.service — getUploadedFileOwner', () => {
  it('returns the owning form metadata for a key', async () => {
    const ctx = makeCtx({
      fe_workbench_form: {
        findFirst: vi.fn().mockResolvedValue({ fileName: 'a.pdf', fileSize: 10, fileType: 'application/pdf' }),
      },
    });
    await expect(getUploadedFileOwner(ctx, 'k1')).resolves.toEqual({
      fileName: 'a.pdf',
      fileSize: 10,
      fileType: 'application/pdf',
    });
  });

  it('returns null when no row references the key', async () => {
    const ctx = makeCtx({ fe_workbench_form: { findFirst: vi.fn().mockResolvedValue(null) } });
    await expect(getUploadedFileOwner(ctx, 'missing')).resolves.toBeNull();
  });
});

// ── getAnalyzableForm (pre-flight) ───────────────────────────────────────────
describe('authoring.service — getAnalyzableForm', () => {
  function ctxWithForm(form: Record<string, unknown> | null) {
    return makeCtx({
      fe_workbench_form: { findUnique: vi.fn().mockResolvedValue(form) },
    });
  }

  it('throws NotFoundError when the form does not exist', async () => {
    await expect(getAnalyzableForm(ctxWithForm(null), 'wf-1')).rejects.toMatchObject({
      constructor: NotFoundError,
      code: 'form_not_found',
    });
  });

  it('throws a 422-tagged error when no file is uploaded', async () => {
    const ctx = ctxWithForm({ id: 'wf-1', fileKey: '', status: 'idle', projectId: 'proj-1' });
    await expect(getAnalyzableForm(ctx, 'wf-1')).rejects.toMatchObject({
      message: 'no_file_uploaded',
      statusCode: 422,
    });
  });

  it('throws ConflictError when the form is already analyzing', async () => {
    const ctx = ctxWithForm({ id: 'wf-1', fileKey: 'k', status: 'analyzing', projectId: 'proj-1' });
    await expect(getAnalyzableForm(ctx, 'wf-1')).rejects.toMatchObject({
      constructor: ConflictError,
      code: 'already_analyzing',
    });
  });

  it('returns the analyzable DTO with project language defaults when project is missing', async () => {
    const ctx = ctxWithForm({
      id: 'wf-1', fileKey: 'k', fileName: 'f.pdf', fileType: '', status: 'idle', projectId: 'proj-1',
    });
    vi.mocked(repo.findProjectById).mockResolvedValue(null);
    await expect(getAnalyzableForm(ctx, 'wf-1')).resolves.toEqual({
      id: 'wf-1',
      fileKey: 'k',
      fileName: 'f.pdf',
      fileType: 'application/octet-stream', // '' falls back to octet-stream
      status: 'idle',
      projectId: 'proj-1',
      projectLanguages: ['en'],
      defaultLanguage: 'en',
    });
  });

  it('returns the project language settings when present', async () => {
    const ctx = ctxWithForm({
      id: 'wf-1', fileKey: 'k', fileName: 'f.pdf', fileType: 'application/pdf', status: 'idle', projectId: 'proj-1',
    });
    vi.mocked(repo.findProjectById).mockResolvedValue({ languages: ['es', 'en'], defaultLanguage: 'es' } as never);
    await expect(getAnalyzableForm(ctx, 'wf-1')).resolves.toMatchObject({
      projectLanguages: ['es', 'en'],
      defaultLanguage: 'es',
    });
  });
});
