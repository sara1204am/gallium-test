// Report Designer — public barrel.
//
// RD-1's rebuilt designer surface: the report gallery and the full-page
// authoring workspace (canvas / bands / palette / inspector / preview).

export { ReportGallery } from './gallery';
export { DesignerWorkspace } from './DesignerWorkspace';
export { ReportDesignerClient } from './ReportDesignerClient';
export {
  useReportCanvas,
  makeElement,
  type ReportCanvasController,
  type ElementAddress,
} from './useReportCanvas';
export {
  ElementHost,
  ElementInspectorSlot,
  type ElementHostProps,
  type ElementInspectorSlotProps,
} from './element-slots';
