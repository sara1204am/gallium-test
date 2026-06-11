'use client';
// [WIZ-EPIC] converted to client to manage wizard modal state
import React, { useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import dynamic from 'next/dynamic';
import { useSession } from '@/hooks/useSession';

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

  // Discoverability of powerful-but-hidden features (#4 / 1B): doc-import AI,
  // cron+AI subscriptions, conditional formatting. Each points at the gateway
  // where the feature is reached.
  const highlights = [
    { href: '/reports/templates',     icon: 'pi-cloud-upload', label: t('featDocImport'),  desc: t('featDocImportDesc') },
    { href: '/reports/subscriptions', icon: 'pi-calendar',     label: t('featAiCron'),     desc: t('featAiCronDesc') },
    { href: '/reports/templates',     icon: 'pi-palette',      label: t('featCondFormat'), desc: t('featCondFormatDesc') },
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
            <span className="reports-hub-create-card__badge">Nuevo</span>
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

      {/* ── Discover hidden features ──────────────────────────────────────── */}
      <h2 style={styles.sectionTitle}>{t('discoverTitle')}</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {highlights.map((h, i) => (
          <Link key={`${h.href}-${i}`} href={h.href} className="reports-hub-tip group">
            <div className="reports-hub-tip__icon">
              <span className={`pi ${h.icon}`} />
            </div>
            <div className="reports-hub-card__content">
              <p className="reports-hub-card__title">{h.label}</p>
              <p className="reports-hub-tip__desc">{h.desc}</p>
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
        /* ── Create card ── */
        .reports-hub-create-card {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 20px 24px;
          background: #f0fdf4;
          border-radius: 16px;
          border: 2px dashed #86efac;
          cursor: pointer;
          text-align: left;
          transition: box-shadow 200ms ease, transform 200ms ease, border-color 200ms ease, background 200ms ease;
          outline: none;
        }
        .reports-hub-create-card:hover {
          background: #dcfce7;
          border-color: #4ade80;
          box-shadow: 0 4px 16px rgba(34,197,94,0.12);
          transform: translateY(-1px);
        }
        .reports-hub-create-card:focus-visible {
          box-shadow: 0 0 0 3px #4ade80;
        }
        .reports-hub-create-card__icon {
          flex-shrink: 0;
          width: 52px;
          height: 52px;
          background: #dcfce7;
          border-radius: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .reports-hub-create-card:hover .reports-hub-create-card__icon {
          background: #bbf7d0;
        }
        .reports-hub-create-card__icon .pi {
          font-size: 22px;
          color: #16a34a;
        }
        .reports-hub-create-card__content {
          flex: 1;
          min-width: 0;
        }
        .reports-hub-create-card__title {
          font-size: 17px;
          font-weight: 700;
          color: #14532d;
          line-height: 1.3;
        }
        .reports-hub-create-card__desc {
          font-size: 14px;
          color: #4b7c5b;
          margin-top: 2px;
          line-height: 1.4;
        }
        .reports-hub-create-card__badge {
          display: inline-flex;
          align-items: center;
          background: #16a34a;
          color: #fff;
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
          background: #ffffff;
          border-radius: 16px;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06), 0 1px 2px rgba(0, 0, 0, 0.04);
          cursor: pointer;
          text-decoration: none !important;
          transition: box-shadow 200ms ease, transform 200ms ease;
          outline: none;
        }
        .reports-hub-card:hover {
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.10), 0 2px 8px rgba(0, 0, 0, 0.06);
          transform: translateY(-2px);
          text-decoration: none !important;
        }
        .reports-hub-card:focus-visible {
          box-shadow: 0 0 0 3px #3b82f6, 0 8px 24px rgba(0, 0, 0, 0.10);
          transform: translateY(-2px);
        }
        .reports-hub-card__icon {
          flex-shrink: 0;
          width: 56px;
          height: 56px;
          background: #EEF4FF;
          border-radius: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
          transition: background 200ms ease;
        }
        .reports-hub-card:hover .reports-hub-card__icon {
          background: #dbeafe;
        }
        .reports-hub-card__icon .pi {
          font-size: 22px;
          color: #3b82f6;
        }
        .reports-hub-card__content {
          flex: 1;
          min-width: 0;
        }
        .reports-hub-card__title {
          font-size: 17px;
          font-weight: 600;
          color: #111827;
          line-height: 1.3;
          transition: color 200ms ease;
        }
        .reports-hub-card:hover .reports-hub-card__title {
          color: #1d4ed8;
        }
        .reports-hub-card__desc {
          font-size: 14px;
          color: #6b7280;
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
          color: #9ca3af;
          transition: color 200ms ease, transform 200ms ease;
        }
        .reports-hub-card:hover .reports-hub-card__arrow {
          background: #EEF4FF;
        }
        .reports-hub-card:hover .reports-hub-card__arrow .pi {
          color: #3b82f6;
          transform: translateX(2px);
        }

        /* ── Discover / tip cards ── */
        .reports-hub-tip {
          display: flex;
          align-items: flex-start;
          gap: 14px;
          padding: 18px 20px;
          background: #faf5ff;
          border: 1px solid #ede9fe;
          border-radius: 14px;
          cursor: pointer;
          text-decoration: none !important;
          transition: box-shadow 200ms ease, transform 200ms ease, background 200ms ease;
          outline: none;
        }
        .reports-hub-tip:hover {
          background: #f3e8ff;
          box-shadow: 0 6px 18px rgba(124, 58, 237, 0.10);
          transform: translateY(-2px);
        }
        .reports-hub-tip:focus-visible {
          box-shadow: 0 0 0 3px #c4b5fd;
        }
        .reports-hub-tip__icon {
          flex-shrink: 0;
          width: 44px;
          height: 44px;
          background: #ede9fe;
          border-radius: 12px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .reports-hub-tip__icon .pi {
          font-size: 18px;
          color: #7c3aed;
        }
        .reports-hub-tip__desc {
          font-size: 13px;
          color: #6b7280;
          margin-top: 4px;
          line-height: 1.45;
        }
      `}</style>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 1200, margin: '0 auto', padding: '24px 24px 64px' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  sectionTitle: { margin: '32px 0 16px', fontSize: 16, fontWeight: 600, color: 'var(--color-muted)' },
};
