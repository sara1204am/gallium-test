'use client';

/**
 * Insights index — Casper Sub-project E.
 *
 * Landing page that lists the pre-built case-management + outcome reports,
 * grouped by domain. Each card links to a dedicated report page under
 * `/insights/<slug>` (the report itself fetches its office-scoped analytics
 * endpoint). The dashboard widgets (Builder) cover the at-a-glance view; these
 * pages are the detailed, filterable reports.
 *
 * Cards are colour-coded by domain (Cases = blue, Activity = green,
 * Outcomes = amber) via per-section `--accent`/`--accent-soft` CSS variables
 * that reference theme tokens, so the accents flip automatically across the 4
 * palettes + dark mode without any hardcoded hex.
 */

import Link from 'next/link';
import { useTranslations } from 'next-intl';

type ReportLink = { slug: string; key: string; icon: string };

// group → accent tokens (all defined in light AND dark in styles/gallium.css).
const DEFAULT_ACCENT = { accent: 'var(--g-primary)', soft: 'var(--g-primary-soft)' };
const ACCENTS: Record<string, { accent: string; soft: string }> = {
  cases: DEFAULT_ACCENT,
  activity: { accent: 'var(--g-success)', soft: 'var(--g-success-bg)' },
  outcomes: { accent: 'var(--g-warn)', soft: 'var(--g-type-warning-bg)' },
};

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

      <div className="ins-idx-body">
        {GROUPS.map(({ group, items }, gi) => {
          // Running offset across groups so the entrance stagger is continuous.
          const offset = GROUPS.slice(0, gi).reduce((n, g) => n + g.items.length, 0);
          const ac = ACCENTS[group] ?? DEFAULT_ACCENT;
          return (
            <section
              key={group}
              className="ins-idx-section"
              style={{ ['--accent']: ac.accent, ['--accent-soft']: ac.soft } as React.CSSProperties}
            >
              <h2 className="ins-idx-h2">
                <span className="ins-idx-dot" aria-hidden="true" />
                {t(`index.groups.${group}`)}
                <span className="ins-idx-count">{items.length}</span>
              </h2>
              <div className="ins-idx-grid">
                {items.map(({ slug, key, icon }, i) => (
                  <Link
                    key={slug}
                    href={`/insights/${slug}`}
                    className="ins-idx-card"
                    style={{ animationDelay: `${(offset + i) * 45}ms` }}
                  >
                    <span className="ins-idx-chip">
                      <i className={icon} aria-hidden="true" />
                    </span>
                    <span className="ins-idx-text">
                      <span className="ins-idx-title">{t(`${key}.title`)}</span>
                      {t.has(`${key}.description`) && (
                        <span className="ins-idx-desc">{t(`${key}.description`)}</span>
                      )}
                    </span>
                    <i className="ins-idx-arrow pi pi-arrow-right" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <style>{CARD_CSS}</style>
    </main>
  );
}

const CARD_CSS = `
.ins-idx-body { flex: 1; min-height: 0; overflow: auto; padding-bottom: 24px; }
.ins-idx-section { margin-bottom: 28px; }

.ins-idx-h2 {
  display: flex; align-items: center; gap: 8px;
  font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em;
  color: var(--g-muted); margin: 0 0 12px;
}
.ins-idx-dot {
  width: 8px; height: 8px; border-radius: 50%; background: var(--accent); flex: 0 0 auto;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent);
}
.ins-idx-count { color: var(--g-subtle); font-weight: 600; font-size: 11px; }

.ins-idx-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; }

.ins-idx-card {
  position: relative; overflow: hidden;
  display: flex; gap: 13px; align-items: flex-start;
  padding: 16px 16px 16px 19px;
  background: var(--g-surface);
  border: 1px solid var(--g-border);
  border-radius: var(--g-radius-lg);
  box-shadow: var(--g-shadow-xs);
  text-decoration: none; color: inherit;
  transition: transform .16s var(--g-ease), box-shadow .16s var(--g-ease), border-color .16s var(--g-ease);
  animation: insIdxIn .4s var(--g-ease) both;
}
/* Left accent rail — widens on hover. */
.ins-idx-card::before {
  content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 3px;
  background: var(--accent); transition: width .16s var(--g-ease);
}
/* Faint accent wash in the top-right corner on hover (depth, ~14% max). */
.ins-idx-card::after {
  content: ''; position: absolute; inset: 0; pointer-events: none; opacity: 0;
  background: radial-gradient(140px 140px at 100% 0%, color-mix(in srgb, var(--accent) 14%, transparent), transparent 70%);
  transition: opacity .16s var(--g-ease);
}
.ins-idx-card:hover { transform: translateY(-3px); box-shadow: var(--g-shadow-md); border-color: var(--accent); }
.ins-idx-card:hover::before { width: 5px; }
.ins-idx-card:hover::after { opacity: 1; }
.ins-idx-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

.ins-idx-chip {
  flex: 0 0 auto; width: 40px; height: 40px; border-radius: 11px;
  display: grid; place-items: center; font-size: 18px;
  background: var(--accent-soft); color: var(--accent);
  transition: transform .16s var(--g-ease);
}
.ins-idx-card:hover .ins-idx-chip { transform: scale(1.06); }

.ins-idx-text { min-width: 0; flex: 1; }
.ins-idx-title { display: block; font-size: 14.5px; font-weight: 600; color: var(--g-text); line-height: 1.3; }
.ins-idx-desc { display: block; font-size: 12.5px; color: var(--g-muted); margin-top: 3px; line-height: 1.45; }

.ins-idx-arrow {
  flex: 0 0 auto; align-self: center; font-size: 13px; color: var(--accent);
  opacity: 0; transform: translateX(-4px);
  transition: opacity .16s var(--g-ease), transform .16s var(--g-ease);
}
.ins-idx-card:hover .ins-idx-arrow { opacity: 1; transform: translateX(0); }

@keyframes insIdxIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }

@media (prefers-reduced-motion: reduce) {
  .ins-idx-card { animation: none; }
  .ins-idx-card:hover { transform: none; }
  .ins-idx-chip, .ins-idx-arrow { transition: none; }
}
`;
