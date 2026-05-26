// Form Engine — public barrel.
//
// Phase 2d exposed the TanStack Query hooks (and query-key roots) for the
// authoring UI. Phase 3 adds the shared chrome (shell) + presentational
// primitives (ui) the six authoring screens are assembled from. The editor hook
// bundle and runtime renderer land in later phases.

// Data hooks + query keys.
export * from './hooks/useFormEngine';

// Section chrome (shell).
export { FormEngineNav } from './shell/FormEngineNav';
export { SectionHeader } from './shell/SectionHeader';
export type { SectionHeaderProps } from './shell/SectionHeader';
export { HeaderActions } from './shell/HeaderActions';
export { DocsDropdown } from './shell/DocsDropdown';
export {
  FormEngineBreadcrumb,
  type BreadcrumbItem,
  type FormEngineBreadcrumbProps,
} from './shell/FormEngineBreadcrumb';

// Reusable presentational primitives (ui).
export { StatusBadge } from './ui/StatusBadge';
export type { StatusBadgeProps, StatusBadgeStatus } from './ui/StatusBadge';
export { Pill } from './ui/Pill';
export type { PillProps, PillTone } from './ui/Pill';
export { Stat } from './ui/Stat';
export type { StatProps } from './ui/Stat';
export { BrandLogo } from './ui/BrandLogo';
export type { BrandLogoProps } from './ui/BrandLogo';
export { Card } from './ui/Card';
export type { CardProps } from './ui/Card';
export { TemplateCard } from './ui/TemplateCard';
export type {
  TemplateCardProps,
  FormTemplate,
} from './ui/TemplateCard';
export { IngestPipeline } from './ui/IngestPipeline';
export type { IngestPipelineProps } from './ui/IngestPipeline';
export { MasterDetail } from './ui/MasterDetail';
export type { MasterDetailProps } from './ui/MasterDetail';
export { I18nLabelEditor } from './ui/I18nLabelEditor';
export type { I18nLabelEditorProps } from './ui/I18nLabelEditor';
export {
  ExpressionInput,
  extractRefs,
  unknownRefs,
} from './ui/ExpressionInput';
export type { ExpressionInputProps } from './ui/ExpressionInput';
export { ResizableSplitter } from './ui/ResizableSplitter';
export type { ResizableSplitterProps } from './ui/ResizableSplitter';
