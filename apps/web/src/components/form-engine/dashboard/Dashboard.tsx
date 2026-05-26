'use client';

// Form Engine — Dashboard screen.
//
// The landing screen for the authoring studio, rendered inside the section chrome
// (breadcrumb + H1 + sub-nav + header Publish) supplied by the route layout.
// Faithful to the Claude Design prototype's `DashboardView`, top to bottom:
//   A. ProjectCard       — gradient "G" + name/code/Singleton + Stats row
//   B. ComponentsSection — "New component" + a grid of component bundle cards
//   C. TemplatesSection  — "Start from a template" gallery
//   D. PublishCard       — accent→pink gradient publish-to-runtime card
//
// Data flows through the hooks — nothing is hardcoded:
//   • useProjectOverview() → project (name/code/languages) + components
//   • useTemplates()       → the template gallery
//   • useWorkbenchForms()  → per-component form counts + the "Active forms" stat
//                            (forms in ready/approved status)
// The single PrimeReact Toast container lives here and is shared by child cards.

import { useMemo, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Toast } from 'primereact/toast';
import {
  useProjectOverview,
  useTemplates,
  useWorkbenchForms,
} from '../hooks/useFormEngine';
import { ProjectCard } from './ProjectCard';
import { ComponentsSection } from './ComponentsSection';
import { TemplatesSection } from './TemplatesSection';
import { PublishCard } from './PublishCard';
import './dashboard.css';

/** Statuses that count toward the "Active forms" stat. */
const ACTIVE_STATUSES = new Set(['ready', 'approved']);

export function Dashboard() {
  const t = useTranslations('formEngine.dashboard');
  const toastRef = useRef<Toast>(null);

  const overview = useProjectOverview();
  const templates = useTemplates();
  const forms = useWorkbenchForms();

  // Per-component data-collection form counts (master "common-fields" rows
  // excluded) + the project-wide "Active forms" count, derived from the list.
  const { formCounts, activeFormsCount } = useMemo(() => {
    const counts: Record<string, number> = {};
    let active = 0;
    for (const form of forms.data ?? []) {
      if (ACTIVE_STATUSES.has(form.status)) active += 1;
      if (form.role === 'common-fields') continue;
      if (form.componentId) {
        counts[form.componentId] = (counts[form.componentId] ?? 0) + 1;
      }
    }
    return { formCounts: counts, activeFormsCount: active };
  }, [forms.data]);

  if (overview.isLoading) {
    return (
      <div className="fe-dash-state" role="status">
        <i className="pi pi-spinner pi-spin" aria-hidden />
        {t('loading')}
      </div>
    );
  }

  if (overview.isError || !overview.data) {
    return (
      <div className="fe-dash-state" role="alert">
        <i className="pi pi-exclamation-triangle" aria-hidden />
        {t('loadError')}
      </div>
    );
  }

  return (
    <div className="fe-dashboard">
      <Toast ref={toastRef} position="top-right" />
      <ProjectCard
        project={overview.data.project}
        componentsCount={overview.data.components.length}
        activeFormsCount={activeFormsCount}
      />
      <ComponentsSection
        components={overview.data.components}
        formCounts={formCounts}
        toastRef={toastRef}
      />
      <TemplatesSection
        templates={templates.data ?? []}
        toastRef={toastRef}
      />
      <PublishCard toastRef={toastRef} />
    </div>
  );
}
