'use client';

import { useTranslations } from 'next-intl';
import { Icon } from './ui';

/**
 * Module header — breadcrumb + page title + subtitle, matching the prototype's
 * fixed header (translations_editor_v2/app/main.jsx, above `TabsBar`). Rendered
 * once in the module layout so it sits above the tab bar on every route.
 */
export function ModuleHeader() {
  const t = useTranslations('translationManager.header');
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: 16,
        marginBottom: 16,
      }}
    >
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginBottom: 6 }}>
          <span style={{ color: 'var(--tm-accent)', fontWeight: 600, cursor: 'pointer' }}>
            {t('breadcrumbRoot')}
          </span>
          <Icon name="chevronRight" size={13} color="var(--tm-text-3)" />
          <span style={{ color: 'var(--tm-text-3)' }}>{t('breadcrumbCurrent')}</span>
        </div>
        <h1
          style={{
            margin: 0,
            fontSize: 28,
            fontWeight: 700,
            letterSpacing: '-0.02em',
            color: 'var(--tm-text)',
          }}
        >
          {t('title')}
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: 14, color: 'var(--tm-text-2)' }}>{t('subtitle')}</p>
      </div>
      {/* Right slot reserved for future page-level actions (e.g. per-module "New" button). */}
    </div>
  );
}
