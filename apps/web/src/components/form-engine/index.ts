// Form Engine — public component exports.
//
// FE-4 owns the shell / dashboard / workbench / upload surfaces. FE-5 (editor)
// and FE-6 (catalogs / services / reviewer / xlsform / preview) add their own
// exports here as their areas land.

// Hooks
export * from './hooks/useFormEngine';

// Workbench & dashboard
export { ProjectDashboard } from './workbench/ProjectDashboard';
export { PublishPanel } from './workbench/PublishPanel';
export { WorkbenchClient } from './workbench/WorkbenchClient';
export { WorkbenchFormList } from './workbench/WorkbenchFormList';
export { WorkbenchDetail } from './workbench/WorkbenchDetail';
export { ComponentDetail } from './workbench/ComponentDetail';
export { IngestPipeline } from './workbench/IngestPipeline';
export { FormStatusBadge } from './workbench/FormStatusBadge';

// Upload & ingest
export { SourceFileUpload } from './upload/SourceFileUpload';
export { AnalyzeTrigger } from './upload/AnalyzeTrigger';
