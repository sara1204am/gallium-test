'use client';

// Form Engine — Dashboard / Block B: the components section.
//
// Faithful port of the prototype (tmp/form_engine/src/app.jsx): an uppercase H2
// "Components" with a right-aligned "New component" ghost button, then a
// responsive grid of component cards. Each card shows a puzzle icon tile, the
// component name, "Component bundle", an Active(good dot)/Draft(neutral) Pill,
// and a meta line "N forms · M common fields". Clicking a card navigates to the
// workbench filtered by that component.
//
// Form counts come from the workbench-forms list (grouped by component, master
// "common-fields" rows excluded); common-field counts come from the component.

import { useState, type RefObject } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import type { Toast } from 'primereact/toast';
import type { FormEngineComponent } from '@ga10/shared';
import { Pill } from '../ui/Pill';
import { NewComponentDialog } from './NewComponentDialog';

export interface ComponentsSectionProps {
  components: FormEngineComponent[];
  /** Data-collection form counts keyed by component id. */
  formCounts: Record<string, number>;
  toastRef: RefObject<Toast | null>;
}

function ComponentCard({
  component,
  formCount,
}: {
  component: FormEngineComponent;
  formCount: number;
}) {
  const t = useTranslations('formEngine.dashboard');
  const commonFieldsCount = component.commonFields.length;

  return (
    <Link
      href={`/admin/form-engine/workbench?component=${encodeURIComponent(component.id)}`}
      className="fe-component-card"
      aria-label={t('openComponent', { name: component.name })}
    >
      <div className="fe-component-card-head">
        <span className="fe-component-card-icon">
          <i className="pi pi-th-large" aria-hidden />
        </span>
        <span className="fe-component-card-titles">
          <span className="fe-component-card-name">{component.name}</span>
          <span className="fe-component-card-kind">{t('componentBundle')}</span>
        </span>
        {component.active ? (
          <Pill tone="good" dot>
            {t('componentActive')}
          </Pill>
        ) : (
          <Pill tone="neutral">{t('componentDraft')}</Pill>
        )}
      </div>
      <span className="fe-component-card-meta">
        {t('componentMeta', {
          forms: formCount,
          fields: commonFieldsCount,
        })}
      </span>
    </Link>
  );
}

export function ComponentsSection({
  components,
  formCounts,
  toastRef,
}: ComponentsSectionProps) {
  const t = useTranslations('formEngine.dashboard');
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <section>
      <div className="fe-dash-section-head">
        <h2>{t('componentsHeading')}</h2>
        <span className="fe-dash-section-spacer" />
        <Button
          icon="pi pi-plus"
          label={t('newComponent')}
          text
          size="small"
          onClick={() => setDialogOpen(true)}
        />
      </div>
      {components.length === 0 ? (
        <p className="fe-component-card-meta">{t('componentsEmpty')}</p>
      ) : (
        <div className="fe-dash-components-grid">
          {components.map((component) => (
            <ComponentCard
              key={component.id}
              component={component}
              formCount={formCounts[component.id] ?? 0}
            />
          ))}
        </div>
      )}
      <NewComponentDialog
        visible={dialogOpen}
        onHide={() => setDialogOpen(false)}
        toastRef={toastRef}
      />
    </section>
  );
}
