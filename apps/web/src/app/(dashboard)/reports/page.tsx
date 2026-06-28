'use client';
// [WIZ-EPIC] converted to client to manage wizard modal state
import type React from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useSession } from '@/hooks/useSession';

import { ReportsHubHelp } from '@/components/reports/ReportsHubHelp';

const WizardModal = dynamic(() => import('@/components/reports/wizard/WizardModal'), { ssr: false });

export default function ReportsHubPage() {
  const t = useTranslations('reports.hub');
  const { user } = useSession();
  const isAdmin = user?.roles?.includes('admin') ?? false;
  const [wizardOpen, setWizardOpen] = useState(false);

  const cards = [
    { href: '/reports/templates',     icon: 'pi-file-pdf',    label: t('templates'),     desc: t('templatesDesc') },
    { href: '/reports/subscriptions', icon: 'pi-clock',       label: t('subscriptions'), desc: t('subscriptionsDesc') },
    { href: '/reports/broadcasting',  icon: 'pi-send',        label: t('broadcasting'),  desc: t('broadcastingDesc') },
    { href: '/reports/generated',     icon: 'pi-history',     label: t('generated'),     desc: t('generatedDesc') },
    { href: '/reports/marketplace',   icon: 'pi-th-large',    label: t('marketplace'),   desc: t('marketplaceDesc') },
  ];

  // Admin-only tools (the API routes also enforce `report:settings` admin).
  const adminCards = [
    { href: '/reports/admin/settings', icon: 'pi-cog', label: t('settings'), desc: t('settingsDesc') },
  ];

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> / {t('title')}
        </p>
        <div style={styles.titleRow}>
          <div>
            <h1 style={styles.title}>{t('title')}</h1>
            <p className="text-muted-foreground mt-1 text-sm">{t('subtitle')}</p>
          </div>
          <ReportsHubHelp onOpenWizard={() => setWizardOpen(true)} />
        </div>
      </header>

      {/* ── Create Report Card (WIZ-EPIC) ──────────────────────────────────── */}
      <button
        type="button"
        className="reports-hub-create-card"
        onClick={() => setWizardOpen(true)}
        style={{ width: '100%', marginBottom: 24 }}
      >
        <div className="reports-hub-create-card__icon">
          <span className="pi pi-plus-circle" />
        </div>
        <div className="reports-hub-create-card__content">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <p className="reports-hub-create-card__title">{t('createReport')}</p>
            <span className="reports-hub-create-card__badge">{t('newBadge')}</span>
          </div>
          <p className="reports-hub-create-card__desc">{t('createReportDesc')}</p>
        </div>
        <div className="reports-hub-card__arrow">
          <span className="pi pi-arrow-right" />
        </div>
      </button>

      {/* ── Navigation cards ──────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <Link
            key={card.href}
            href={card.href}
            className="reports-hub-card group"
          >
            <div className="reports-hub-card__icon">
              <span className={`pi ${card.icon}`} />
            </div>
            <div className="reports-hub-card__content">
              <p className="reports-hub-card__title">{card.label}</p>
              <p className="reports-hub-card__desc">{card.desc}</p>
            </div>
            <div className="reports-hub-card__arrow">
              <span className="pi pi-arrow-right" />
            </div>
          </Link>
        ))}
      </div>

      {/* ── Admin section (admins only) ───────────────────────────────────── */}
      {isAdmin && (
        <>
          <h2 style={styles.sectionTitle}>{t('adminSection')}</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {adminCards.map((card) => (
              <Link key={card.href} href={card.href} className="reports-hub-card group">
                <div className="reports-hub-card__icon">
                  <span className={`pi ${card.icon}`} />
                </div>
                <div className="reports-hub-card__content">
                  <p className="reports-hub-card__title">{card.label}</p>
                  <p className="reports-hub-card__desc">{card.desc}</p>
                </div>
                <div className="reports-hub-card__arrow">
                  <span className="pi pi-arrow-right" />
                </div>
              </Link>
            ))}
          </div>
        </>
      )}

      {/* ── Wizard modal ──────────────────────────────────────────────────── */}
      <WizardModal open={wizardOpen} onClose={() => setWizardOpen(false)} />

      <style>{`
        /* Reports hub cards — built on app theme tokens (globals.css) so they
           track dark mode and theme presets. Soft tints are derived from the
           primary token via color-mix instead of hardcoded hexes. */

        /* ── Create card (primary CTA) ── */
        .reports-hub-create-card {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 20px 24px;
          background: color-mix(in srgb, var(--color-primary) 6%, var(--color-surface));
          border-radius: 16px;
          border: 1.5px dashed color-mix(in srgb, var(--color-primary) 38%, var(--color-border));
          cursor: pointer;
          text-align: left;
          transition: box-shadow 200ms ease, transform 200ms ease, border-color 200ms ease, background 200ms ease;
          outline: none;
        }
        .reports-hub-create-card:hover {
          background: color-mix(in srgb, var(--color-primary) 12%, var(--color-surface));
          border-color: var(--color-primary);
          box-shadow: 0 8px 24px color-mix(in srgb, var(--color-primary) 18%, transparent);
          transform: translateY(-1px);
        }
        .reports-hub-create-card:focus-visible {
          box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-primary) 45%, transparent);
        }
        .reports-hub-create-card__icon {
          flex-shrink: 0;
          width: 52px;
          height: 52px;
          background: color-mix(in srgb, var(--color-primary) 14%, var(--color-surface));
          border-radius: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .reports-hub-create-card:hover .reports-hub-create-card__icon {
          background: color-mix(in srgb, var(--color-primary) 22%, var(--color-surface));
        }
        .reports-hub-create-card__icon .pi {
          font-size: 22px;
          color: var(--color-primary);
        }
        .reports-hub-create-card__content {
          flex: 1;
          min-width: 0;
        }
        .reports-hub-create-card__title {
          font-size: 17px;
          font-weight: 700;
          color: var(--color-fg);
          line-height: 1.3;
        }
        .reports-hub-create-card__desc {
          font-size: 14px;
          color: var(--color-muted);
          margin-top: 2px;
          line-height: 1.4;
        }
        .reports-hub-create-card__badge {
          display: inline-flex;
          align-items: center;
          background: var(--color-primary);
          color: var(--color-primary-fg);
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.5px;
          padding: 2px 7px;
          border-radius: 20px;
          text-transform: uppercase;
        }

        /* ── Navigation cards ── */
        .reports-hub-card {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 24px;
          background: var(--color-surface);
          border: 1px solid var(--color-border);
          border-radius: 16px;
          box-shadow: var(--shadow-sm);
          cursor: pointer;
          text-decoration: none !important;
          transition: box-shadow 200ms ease, transform 200ms ease, border-color 200ms ease;
          outline: none;
        }
        .reports-hub-card:hover {
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.10), 0 2px 8px rgba(0, 0, 0, 0.06);
          transform: translateY(-2px);
          border-color: color-mix(in srgb, var(--color-primary) 40%, var(--color-border));
          text-decoration: none !important;
        }
        .reports-hub-card:focus-visible {
          box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-primary) 45%, transparent);
          transform: translateY(-2px);
        }
        .reports-hub-card__icon {
          flex-shrink: 0;
          width: 56px;
          height: 56px;
          background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
          border-radius: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: background 200ms ease;
        }
        .reports-hub-card:hover .reports-hub-card__icon {
          background: color-mix(in srgb, var(--color-primary) 18%, var(--color-surface));
        }
        .reports-hub-card__icon .pi {
          font-size: 22px;
          color: var(--color-primary);
        }
        .reports-hub-card__content {
          flex: 1;
          min-width: 0;
        }
        .reports-hub-card__title {
          font-size: 17px;
          font-weight: 600;
          color: var(--color-fg);
          line-height: 1.3;
          transition: color 200ms ease;
        }
        .reports-hub-card:hover .reports-hub-card__title {
          color: var(--color-primary);
        }
        .reports-hub-card__desc {
          font-size: 14px;
          color: var(--color-muted);
          margin-top: 4px;
          line-height: 1.4;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .reports-hub-card__arrow {
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          width: 32px;
          height: 32px;
          border-radius: 8px;
          transition: background 200ms ease, color 200ms ease;
        }
        .reports-hub-card__arrow .pi {
          font-size: 14px;
          color: var(--color-faint);
          transition: color 200ms ease, transform 200ms ease;
        }
        .reports-hub-card:hover .reports-hub-card__arrow {
          background: color-mix(in srgb, var(--color-primary) 10%, var(--color-surface));
        }
        .reports-hub-card:hover .reports-hub-card__arrow .pi {
          color: var(--color-primary);
          transform: translateX(2px);
        }
      `}</style>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { padding: '24px 20px 48px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 16 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  sectionTitle: { margin: '32px 0 16px', fontSize: 16, fontWeight: 600, color: 'var(--color-muted)' },
};
