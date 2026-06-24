'use client';

/**
 * Insights index — Casper Sub-project E.
 *
 * Landing page that lists the pre-built case-management + outcome reports,
 * grouped by domain. Each card links to a dedicated report page under
 * `/insights/<slug>` (the report itself fetches its office-scoped analytics
 * endpoint). The dashboard widgets (Builder) cover the at-a-glance view; these
 * pages are the detailed, filterable reports.
 */

import Link from 'next/link';
import { useTranslations } from 'next-intl';

type ReportLink = { slug: string; key: string; icon: string };

const GROUPS: { group: string; items: ReportLink[] }[] = [
  {
    group: 'cases',
    items: [
      { slug: 'caseload-snapshot', key: 'caseloadSnapshot', icon: 'pi pi-briefcase' },
      { slug: 'active-by-service-office', key: 'activeByServiceOffice', icon: 'pi pi-sitemap' },
      { slug: 'enrollment-flow', key: 'enrollmentFlow', icon: 'pi pi-arrow-right-arrow-left' },
      { slug: 'forms-completion', key: 'formsCompletion', icon: 'pi pi-check-square' },
    ],
  },
  {
    group: 'activity',
    items: [
      { slug: 'recent-activity', key: 'recentActivity', icon: 'pi pi-history' },
      { slug: 'monthly-stats', key: 'monthlyStats', icon: 'pi pi-calendar' },
      { slug: 'age-gender', key: 'ageGender', icon: 'pi pi-users' },
    ],
  },
  {
    group: 'outcomes',
    items: [
      { slug: 'outcome-trend', key: 'outcomeTrend', icon: 'pi pi-chart-line' },
      { slug: 'outcome-change', key: 'outcomeChange', icon: 'pi pi-chart-bar' },
      { slug: 'risk-by-office', key: 'riskByOffice', icon: 'pi pi-shield' },
      { slug: 'pathway-engagement', key: 'pathwayEngagement', icon: 'pi pi-directions' },
    ],
  },
];

export default function InsightsIndexPage() {
  const t = useTranslations('insights');

  return (
    // Full-width bounded shell (mirrors the report page shells): edge-to-edge,
    // pinned header, the grouped card grid scrolls beneath it.
    <main style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', padding: '24px 20px 0' }}>
      <header style={{ paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 16, flexShrink: 0 }}>
        <p style={{ fontSize: 13, color: 'var(--color-muted)', margin: '0 0 4px' }}>
          <Link href="/" style={{ color: 'var(--color-primary, #2563eb)', textDecoration: 'none' }}>
            Gallium
          </Link>{' '}
          / {t('nav')}
        </p>
        <h1 style={{ fontSize: 24, fontWeight: 600, margin: '0 0 4px' }}>{t('index.title')}</h1>
        <p style={{ fontSize: 14, color: 'var(--color-muted)', margin: 0 }}>{t('index.subtitle')}</p>
      </header>

      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', paddingBottom: 24 }}>
      {GROUPS.map(({ group, items }) => (
        <section key={group} style={{ marginBottom: 28 }}>
          <h2 style={{ fontSize: 13, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--color-muted)', marginBottom: 10 }}>
            {t(`index.groups.${group}`)}
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
            {items.map(({ slug, key, icon }) => (
              <Link
                key={slug}
                href={`/insights/${slug}`}
                style={{
                  display: 'flex', gap: 12, alignItems: 'flex-start', padding: 16, borderRadius: 10,
                  border: '1px solid var(--surface-border, #e5e7eb)', background: 'var(--surface-card, #fff)',
                  textDecoration: 'none', color: 'inherit',
                }}
              >
                <i className={icon} style={{ fontSize: 18, color: 'var(--color-primary, #2563eb)', marginTop: 2 }} />
                <span>
                  <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{t(`${key}.title`)}</span>
                  {t.has(`${key}.description`) && (
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--color-muted)', marginTop: 2 }}>
                      {t(`${key}.description`)}
                    </span>
                  )}
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}
      </div>
    </main>
  );
}
