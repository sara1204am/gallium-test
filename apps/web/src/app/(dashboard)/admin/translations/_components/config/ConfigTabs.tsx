'use client';

/**
 * Config screen — two internal sub-tabs (Languages | Settings) matching the
 * prototype `ConfigScreen` (config.jsx lines 3–23): a bordered, rounded card
 * with a sub-tab strip (icon + label, accent active state, 2px accent bottom
 * border) over a padded body. Languages is the default sub-tab; Settings
 * renders the existing redesigned `SettingsForm`.
 */
import { useState, type CSSProperties } from 'react';
import { useTranslations } from 'next-intl';
import { Icon, type IconName } from '../ui';
import { LanguagesTab, type LanguagesTabProps } from './LanguagesTab';
import { SettingsForm, type SettingsFormProps } from '../settings/SettingsForm';

type ConfigSubTab = 'languages' | 'settings';

interface SubTabDef {
  id: ConfigSubTab;
  icon: IconName;
}

const SUBTABS: readonly SubTabDef[] = [
  { id: 'languages', icon: 'language' },
  { id: 'settings', icon: 'settings' },
];

export interface ConfigTabsProps {
  languages: LanguagesTabProps;
  settings: SettingsFormProps;
}

export function ConfigTabs({ languages, settings }: ConfigTabsProps) {
  const t = useTranslations('translationManager.config');
  const [tab, setTab] = useState<ConfigSubTab>('languages');

  return (
    <div style={{ padding: '24px 32px', maxWidth: 1320, margin: '0 auto', width: '100%' }}>
      <header style={{ marginBottom: 18 }}>
        <h1
          style={{
            fontFamily: 'var(--tm-font)',
            fontSize: 22,
            fontWeight: 700,
            color: 'var(--tm-text)',
            margin: '0 0 4px',
          }}
        >
          {t('title')}
        </h1>
        <p style={{ fontSize: 13, color: 'var(--tm-text-3)', margin: 0 }}>{t('subtitle')}</p>
      </header>

      <div
        style={{
          background: 'var(--tm-surface)',
          border: '1px solid var(--tm-border)',
          borderRadius: 14,
          boxShadow: 'var(--tm-sh-sm)',
          overflow: 'hidden',
        }}
      >
        <div
          role="tablist"
          aria-label={t('aria.subtabList')}
          style={{
            display: 'flex',
            gap: 2,
            borderBottom: '1px solid var(--tm-border)',
            padding: '0 8px',
          }}
        >
          {SUBTABS.map((st) => {
            const sel = tab === st.id;
            const style: CSSProperties = {
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '13px 15px',
              fontSize: 13.5,
              fontWeight: 600,
              color: sel ? 'var(--tm-accent)' : 'var(--tm-text-2)',
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              fontFamily: 'var(--tm-font)',
              borderBottom: sel ? '2px solid var(--tm-accent)' : '2px solid transparent',
              marginBottom: -1,
              transition: 'color 0.12s',
            };
            return (
              <button
                key={st.id}
                type="button"
                role="tab"
                aria-selected={sel}
                onClick={() => setTab(st.id)}
                data-testid={`tm-config-subtab-${st.id}`}
                style={style}
              >
                <Icon name={st.icon} size={16} color="currentColor" />
                {t(`subtabs.${st.id}`)}
              </button>
            );
          })}
        </div>

        <div role="tabpanel" style={{ padding: 22 }}>
          {tab === 'languages' ? (
            <LanguagesTab
              initialCoverage={languages.initialCoverage}
              namespaceCoverage={languages.namespaceCoverage}
            />
          ) : (
            <SettingsForm initial={settings.initial} activeModel={settings.activeModel} />
          )}
        </div>
      </div>
    </div>
  );
}
