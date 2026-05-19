'use client';

// Form Engine — component detail panel.
//
// Shows one component (Casper `fe-component-detail.js`): metadata header,
// the per-component common-fields list, and the services that belong to it.
// Services / catalogs editors are owned by FE-6 — this panel only links to
// their routes.

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type {
  FieldElement,
  FormEngineComponent,
  FormEngineService,
} from '@ga10/shared';
import { isLeafField } from '@ga10/shared';

interface ComponentDetailProps {
  component: FormEngineComponent;
  services: FormEngineService[];
  /** True when this component is the project's active component. */
  isActive?: boolean;
  /** Count of workbench forms in this component, if known. */
  formCount?: number;
}

/** A common field is a leaf — section sentinels never appear in commonFields. */
function commonFieldLabel(field: FieldElement): string {
  if (!isLeafField(field)) return '';
  return field.label ?? field.key;
}

export function ComponentDetail({
  component,
  services,
  isActive,
  formCount,
}: ComponentDetailProps) {
  const t = useTranslations('formEngine.component');
  const commonFields = component.commonFields.filter(isLeafField);

  return (
    <section data-testid="fe-component-detail" style={styles.wrap}>
      <header style={styles.header}>
        <span
          aria-hidden
          style={{
            ...styles.icon,
            background: component.color || 'var(--color-bg-2)',
          }}
        >
          <i
            className={`pi pi-${component.icon || 'box'}`}
            style={{ fontSize: 16 }}
          />
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={styles.titleRow}>
            <h2 style={styles.title}>{component.name}</h2>
            {isActive && (
              <span data-testid="fe-active-badge" style={styles.activeBadge}>
                {t('activeComponent')}
              </span>
            )}
          </div>
          {component.description && (
            <p style={styles.desc}>{component.description}</p>
          )}
        </div>
      </header>

      <div style={styles.statRow}>
        <span style={styles.stat}>
          {t('serviceCount', { count: services.length })}
        </span>
        {formCount != null && (
          <span style={styles.stat}>
            {t('formCount', { count: formCount })}
          </span>
        )}
        <span style={styles.stat}>
          {t('commonFieldCount', { count: commonFields.length })}
        </span>
      </div>

      <div style={styles.block}>
        <h3 style={styles.blockHeading}>{t('commonFieldsTitle')}</h3>
        <p style={styles.blockHint}>{t('commonFieldsHint')}</p>
        {commonFields.length === 0 ? (
          <p style={styles.muted}>{t('noCommonFields')}</p>
        ) : (
          <ul style={styles.fieldList}>
            {commonFields.map((field, i) => (
              <li
                key={isLeafField(field) ? (field.uid ?? field.key) : i}
                style={styles.fieldChip}
              >
                <code style={styles.fieldKey}>
                  {isLeafField(field) ? field.key : ''}
                </code>
                <span>{commonFieldLabel(field)}</span>
                <span style={styles.fieldType}>
                  {isLeafField(field) ? field.type : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div style={styles.block}>
        <h3 style={styles.blockHeading}>{t('servicesTitle')}</h3>
        {services.length === 0 ? (
          <p style={styles.muted}>{t('noServices')}</p>
        ) : (
          <ul style={styles.serviceList}>
            {services.map((svc) => (
              <li key={svc.id}>
                {/* Deep-links into the service editor at admin/form-engine/services. */}
                <Link
                  href={`/admin/form-engine/services?serviceId=${encodeURIComponent(svc.id)}`}
                  style={styles.serviceCard}
                >
                  <span
                    aria-hidden
                    style={{
                      ...styles.serviceDot,
                      background: svc.color || 'var(--color-border)',
                    }}
                  />
                  <span style={styles.serviceName}>{svc.name}</span>
                  <span style={styles.serviceMeta}>
                    {t('serviceFormCount', { count: svc.formIds.length })}
                  </span>
                  {svc.isDefault && (
                    <span style={styles.defaultTag}>{t('defaultTag')}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 16 },
  header: { display: 'flex', gap: 12, alignItems: 'flex-start' },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 'var(--radius)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'var(--color-primary-fg)',
    flexShrink: 0,
  },
  titleRow: { display: 'flex', alignItems: 'center', gap: 8 },
  title: { margin: 0, fontSize: 18, fontWeight: 600 },
  activeBadge: {
    fontSize: 10,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: 'var(--color-success, #16a34a)',
    background:
      'color-mix(in srgb, var(--color-success, #16a34a) 16%, transparent)',
    borderRadius: 999,
    padding: '2px 8px',
  },
  desc: { margin: '2px 0 0', fontSize: 13, color: 'var(--color-muted)' },
  statRow: { display: 'flex', gap: 14, flexWrap: 'wrap' },
  stat: { fontSize: 12, color: 'var(--color-muted)' },
  block: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 14,
  },
  blockHeading: {
    margin: '0 0 4px',
    fontSize: 12,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: 'var(--color-muted)',
  },
  blockHint: { margin: '0 0 10px', fontSize: 12, color: 'var(--color-muted)' },
  muted: { margin: 0, fontSize: 13, color: 'var(--color-muted)' },
  fieldList: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    flexWrap: 'wrap',
    gap: 6,
  },
  fieldChip: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    fontSize: 12,
    border: '1px solid var(--color-border)',
    borderRadius: 999,
    padding: '3px 9px',
  },
  fieldKey: { fontSize: 11, color: 'var(--color-muted)' },
  fieldType: {
    fontSize: 10,
    color: 'var(--color-muted)',
    textTransform: 'uppercase',
  },
  serviceList: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  serviceCard: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
    textDecoration: 'none',
    color: 'inherit',
  },
  serviceDot: { width: 10, height: 10, borderRadius: '50%', flexShrink: 0 },
  serviceName: { fontSize: 13, fontWeight: 500, flex: 1, minWidth: 0 },
  serviceMeta: { fontSize: 12, color: 'var(--color-muted)' },
  defaultTag: {
    fontSize: 10,
    color: 'var(--color-muted)',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
};
