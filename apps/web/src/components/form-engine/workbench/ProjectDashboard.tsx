'use client';

// Form Engine — project dashboard.
//
// The Form Engine landing screen. The Gallium project is a SINGLETON (PLAN
// §2.3 — no multi-project), so this is not a project picker: it shows the one
// project's metadata + a grid of its components (Casper `fe-project-dashboard.js`
// component cards). Each card deep-links into that component's workbench.

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { ApiError } from '@/lib/api/client';
import { useProjectOverview } from '../hooks/useFormEngine';
import { PublishPanel } from './PublishPanel';

export function ProjectDashboard() {
  const t = useTranslations('formEngine.dashboard');
  const { data, isPending, isError, error } = useProjectOverview();

  if (isPending) {
    return <p style={styles.muted}>{t('loading')}</p>;
  }

  if (isError) {
    return (
      <div style={styles.error}>
        {error instanceof ApiError
          ? t('loadError', { code: error.code })
          : t('loadErrorGeneric')}
      </div>
    );
  }

  const { project, components } = data;

  return (
    <div data-testid="fe-project-dashboard" style={styles.wrap}>
      <section style={styles.projectCard}>
        <div style={styles.projectMeta}>
          <h2 style={styles.projectName}>{project.name}</h2>
          <code style={styles.projectCode}>{project.code}</code>
        </div>
        {project.description && (
          <p style={styles.projectDesc}>{project.description}</p>
        )}
        <dl style={styles.projectStats}>
          <div style={styles.statItem}>
            <dt style={styles.statLabel}>{t('languages')}</dt>
            <dd style={styles.statValue}>{project.languages.join(', ')}</dd>
          </div>
          <div style={styles.statItem}>
            <dt style={styles.statLabel}>{t('defaultLanguage')}</dt>
            <dd style={styles.statValue}>{project.defaultLanguage}</dd>
          </div>
          <div style={styles.statItem}>
            <dt style={styles.statLabel}>{t('componentCount')}</dt>
            <dd style={styles.statValue}>{components.length}</dd>
          </div>
        </dl>
      </section>

      <section>
        <h3 style={styles.sectionHeading}>{t('componentsTitle')}</h3>
        {components.length === 0 ? (
          <p style={styles.muted}>{t('noComponents')}</p>
        ) : (
          <ul style={styles.grid}>
            {components.map((component) => {
              const active = project.activeComponentId === component.id;
              return (
                <li key={component.id}>
                  <Link
                    href={`/admin/form-engine/workbench?component=${encodeURIComponent(component.id)}`}
                    style={styles.componentCard}
                    data-testid="fe-component-card"
                  >
                    <span
                      aria-hidden
                      style={{
                        ...styles.componentIcon,
                        background:
                          component.color || 'var(--color-bg-2)',
                      }}
                    >
                      <i
                        className={`pi pi-${component.icon || 'box'}`}
                        style={{ fontSize: 16 }}
                      />
                    </span>
                    <span style={styles.componentBody}>
                      <span style={styles.componentTitleRow}>
                        <span style={styles.componentName}>
                          {component.name}
                        </span>
                        {active && (
                          <span style={styles.activeBadge}>
                            {t('active')}
                          </span>
                        )}
                      </span>
                      <span style={styles.componentDesc}>
                        {component.description || t('noDescription')}
                      </span>
                      <span style={styles.componentMeta}>
                        {t('commonFieldCount', {
                          count: component.commonFields.length,
                        })}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <PublishPanel />
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 24 },
  projectCard: {
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 18,
  },
  projectMeta: { display: 'flex', alignItems: 'baseline', gap: 10 },
  projectName: { margin: 0, fontSize: 18, fontWeight: 600 },
  projectCode: { fontSize: 12, color: 'var(--color-muted)' },
  projectDesc: {
    margin: '6px 0 0',
    fontSize: 13,
    color: 'var(--color-muted)',
  },
  projectStats: {
    margin: '14px 0 0',
    display: 'flex',
    gap: 28,
    flexWrap: 'wrap',
  },
  statItem: { margin: 0 },
  statLabel: {
    margin: 0,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: 'var(--color-muted)',
  },
  statValue: { margin: '2px 0 0', fontSize: 14, fontWeight: 500 },
  sectionHeading: {
    margin: '0 0 12px',
    fontSize: 12,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: 'var(--color-muted)',
  },
  grid: {
    listStyle: 'none',
    margin: 0,
    padding: 0,
    display: 'grid',
    gap: 12,
    gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
  },
  componentCard: {
    display: 'flex',
    gap: 12,
    alignItems: 'flex-start',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 14,
    textDecoration: 'none',
    color: 'inherit',
  },
  componentIcon: {
    width: 36,
    height: 36,
    borderRadius: 'var(--radius)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: 'var(--color-primary-fg)',
    flexShrink: 0,
  },
  componentBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: 3,
    minWidth: 0,
  },
  componentTitleRow: { display: 'flex', alignItems: 'center', gap: 8 },
  componentName: { fontSize: 14, fontWeight: 600 },
  activeBadge: {
    fontSize: 10,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: 'var(--color-success, #16a34a)',
    background:
      'color-mix(in srgb, var(--color-success, #16a34a) 16%, transparent)',
    borderRadius: 999,
    padding: '1px 7px',
  },
  componentDesc: { fontSize: 12, color: 'var(--color-muted)' },
  componentMeta: { fontSize: 11, color: 'var(--color-muted)', marginTop: 2 },
  muted: { fontSize: 13, color: 'var(--color-muted)', margin: 0 },
  error: {
    color: 'var(--color-danger, #dc2626)',
    fontSize: 13,
    background:
      'color-mix(in srgb, var(--color-danger, #dc2626) 8%, transparent)',
    border:
      '1px solid color-mix(in srgb, var(--color-danger, #dc2626) 30%, transparent)',
    borderRadius: 'var(--radius)',
    padding: '8px 10px',
  },
};
