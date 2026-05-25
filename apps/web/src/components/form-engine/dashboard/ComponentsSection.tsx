'use client';

// Form Engine — Dashboard / Block B (spec §4): the components list.
//
// H3 heading + one link-card per component. Each card shows the component name,
// a green "Active" pill (active components), its description, and a common-fields
// meta line. Clicking a card navigates to the workbench filtered by that
// component: `/admin/form-engine/workbench?component=<id>`.

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { FormEngineComponent } from '@ga10/shared';

export interface ComponentsSectionProps {
  components: FormEngineComponent[];
}

function ComponentCard({ component }: { component: FormEngineComponent }) {
  const t = useTranslations('formEngine.dashboard');
  const commonFieldsCount = component.commonFields.length;

  return (
    <Link
      href={`/admin/form-engine/workbench?component=${encodeURIComponent(component.id)}`}
      className="fe-component-card"
      aria-label={t('openComponent', { name: component.name })}
    >
      <div className="fe-component-card-head">
        <span className="fe-component-card-name">{component.name}</span>
        {component.active && (
          <span className="fe-status-badge is-ready">
            <span className="fe-status-dot" aria-hidden />
            {t('componentActive')}
          </span>
        )}
      </div>
      {component.description && (
        <p className="fe-component-card-desc">{component.description}</p>
      )}
      <span className="fe-component-card-meta">
        {commonFieldsCount === 0
          ? t('noCommonFields')
          : t('commonFieldsCount', { count: commonFieldsCount })}
      </span>
    </Link>
  );
}

export function ComponentsSection({ components }: ComponentsSectionProps) {
  const t = useTranslations('formEngine.dashboard');

  return (
    <section className="fe-dash-components">
      <h3 className="fe-dash-section-heading">{t('componentsHeading')}</h3>
      {components.length === 0 ? (
        <p className="fe-component-card-meta">{t('componentsEmpty')}</p>
      ) : (
        <div className="fe-dash-components-grid">
          {components.map((component) => (
            <ComponentCard key={component.id} component={component} />
          ))}
        </div>
      )}
    </section>
  );
}
