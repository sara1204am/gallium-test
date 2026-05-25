'use client';

// Form Engine — Dashboard screen (spec §4).
//
// The landing screen for the authoring studio, rendered inside the section
// chrome (breadcrumb + H1 + sub-nav) supplied by the route layout. Three stacked
// cards:
//   A. ProjectCard       — singleton project + languages + counts
//   B. ComponentsSection — one link-card per component → workbench
//   C. PublishCard       — build + apply the active component's package
//
// All data flows through `useProjectOverview()`; nothing is hardcoded. The
// single PrimeReact Toast container lives here and is shared by child cards.

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { Toast } from 'primereact/toast';
import { useProjectOverview } from '../hooks/useFormEngine';
import { ProjectCard } from './ProjectCard';
import { ComponentsSection } from './ComponentsSection';
import { PublishCard } from './PublishCard';
import './dashboard.css';

export function Dashboard() {
  const t = useTranslations('formEngine.dashboard');
  const toastRef = useRef<Toast>(null);
  const { data, isLoading, isError } = useProjectOverview();

  if (isLoading) {
    return (
      <div className="fe-dash-state" role="status">
        <i className="pi pi-spinner pi-spin" aria-hidden />
        {t('loading')}
      </div>
    );
  }

  if (isError || !data) {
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
        project={data.project}
        componentsCount={data.components.length}
      />
      <ComponentsSection components={data.components} />
      <PublishCard toastRef={toastRef} />
    </div>
  );
}
