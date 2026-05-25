/**
 * Form Engine — Repository barrel
 *
 * Re-exports the full public surface of all Form Engine model repositories.
 * Import from this file in services and Route Handlers.
 */

// UID utilities (used by the service layer when it needs to mint UIDs directly)
export {
  generateFormUid,
  validateFormUid,
  nextRowId,
  collectUsedUids,
  mintUniqueUid,
  ensureFieldUids,
  ensureChoiceListUids,
  ensureCatalogOptionUids,
} from './uid';

// Project (singleton)
export {
  resolveSingletonProjectId,
  findProject,
  findProjectById,
  createProject,
  updateProject,
  setActiveComponent,
  projectRowToDto,
} from './project.repository';

// Component
export {
  findComponentsByProject,
  findComponentsByProjectWithCounts,
  findComponentById,
  findComponentByIdWithCounts,
  createComponent,
  updateComponent,
  deleteComponent,
  findActiveComponent,
  componentRowToDto,
  decorateComponentWithCounts,
} from './component.repository';
export type { ComponentWithCounts } from './component.repository';

// Service + junction
export {
  findServicesByProject,
  findServicesByProjectWithCounts,
  findServiceById,
  findServiceByIdWithCount,
  createService,
  updateService,
  deleteService,
  getServiceFormIds,
  replaceServiceForms,
  removeServiceForm,
  addServiceForm,
  serviceRowToDto,
  decorateServiceWithFormCount,
} from './service.repository';
export type { ServiceWithFormCount } from './service.repository';

// WorkbenchForm (central authoring entity)
export {
  findWorkbenchFormsByProject,
  findWorkbenchFormById,
  findWorkbenchFormByUid,
  resolveWorkbenchFormId,
  createWorkbenchForm,
  workbenchFormSlugExists,
  updateWorkbenchForm,
  deleteWorkbenchForm,
  bulkDeleteWorkbenchForms,
  approveWorkbenchForm,
  syncGeneralInfoForm,
  workbenchFormRowToDto,
  decorateFormWithExtras,
} from './workbench-form.repository';
export type { WorkbenchFormWithExtras } from './workbench-form.repository';

// Catalog (project-scoped, on the unified `catalog` table)
export {
  findCatalogsByProject,
  findAllCatalogsByProject,
  findCatalogById,
  findCatalogByUid,
  createCatalog,
  updateCatalog,
  deleteCatalog,
  dedupCatalogsByValue,
  promoteInlineLists,
  catalogRowToDto,
} from './catalog.repository';
export type { CatalogOption, FormEngineCatalog } from './catalog.repository';

// FormVersion (snapshot history)
export {
  listVersions,
  findVersion,
  snapshotForm,
  restoreVersion,
  diffFields,
  versionRowToDto,
} from './form-version.repository';
export type { FormVersionMeta, FieldDiffSummary } from './form-version.repository';

// UndoLog (per-field undo/redo)
export {
  getUndoStatus,
  appendUndoEntry,
  applyUndo,
  applyRedo,
  listUndoLog,
  clearUndoLog,
  undoLogRowToDto,
} from './undo-log.repository';
export type { UndoStatus } from './undo-log.repository';
