// Form Engine — Dashboard screen barrel.
//
// Co-located exports for the /admin/form-engine dashboard. The route page
// imports `Dashboard` from here. The module-level barrel
// (`components/form-engine/index.ts`) is intentionally NOT touched — these
// screen components are private to the route.

export { Dashboard } from './Dashboard';
export { ProjectCard, type ProjectCardProps } from './ProjectCard';
export {
  ComponentsSection,
  type ComponentsSectionProps,
} from './ComponentsSection';
export {
  TemplatesSection,
  type TemplatesSectionProps,
} from './TemplatesSection';
export { PublishCard, type PublishCardProps } from './PublishCard';
export {
  NewComponentDialog,
  type NewComponentDialogProps,
} from './NewComponentDialog';
