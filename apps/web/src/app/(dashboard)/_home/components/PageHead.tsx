'use client';

// Dashboard Builder — page head (breadcrumbs + title/subtitle + actions).
//
// Faithful port of the prototype `.crumbs` + `.page-head` block: a "Gallium /
// Dashboard" breadcrumb, the page title/subtitle, an autosave indicator driven
// by the `useDashboard().saveState` machine, a "Dashboard settings" icon
// button, an "Add widget" button (edit mode only), and a View/Edit
// `SelectButton`. Hidden chrome (autosave / actions) collapses on mobile, where
// the orchestrator forces view mode + a banner.

import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { Button } from 'primereact/button';
import { SelectButton } from 'primereact/selectbutton';
import type { AutosaveState } from '../hooks/useAutosave';

export type DashboardMode = 'view' | 'edit';

export interface PageHeadProps {
  /** Current view/edit mode (forced to `view` on mobile by the orchestrator). */
  mode: DashboardMode;
  /** Mobile collapses the autosave indicator + actions (view-only). */
  mobile: boolean;
  /** Autosave status machine state. */
  saveState: AutosaveState;
  /** Switch view/edit mode. */
  onModeChange: (mode: DashboardMode) => void;
  /** Open the Add-widget catalog (edit mode). */
  onAddWidget: () => void;
  /** Open the dashboard settings (config) modal. */
  onOpenSettings: () => void;
}

interface ModeOption {
  label: string;
  value: DashboardMode;
  icon: string;
}

export function PageHead({
  mode,
  mobile,
  saveState,
  onModeChange,
  onAddWidget,
  onOpenSettings,
}: PageHeadProps): React.JSX.Element {
  const t = useTranslations('dashboardPages.builder');

  const modeOptions: ModeOption[] = [
    { label: t('mode.view'), value: 'view', icon: 'pi pi-eye' },
    { label: t('mode.edit'), value: 'edit', icon: 'pi pi-pencil' },
  ];

  const modeItemTemplate = (option: ModeOption) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <i className={option.icon} style={{ fontSize: 13 }} />
      {option.label}
    </span>
  );

  return (
    <>
      <div className="crumbs">
        <Link href="/">{t('breadcrumbs.root')}</Link> / {t('breadcrumbs.dashboard')}
      </div>
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('title')}</h1>
          <div className="page-sub">{t('subtitle')}</div>
        </div>
        {!mobile && (
          <div className="page-head__actions">
            <div className={`autosave ${saveState === 'idle' ? '' : saveState}`}>
              {saveState === 'saving' && (
                <>
                  <i className="pi pi-spin pi-spinner" />
                  {t('autosave.saving')}
                </>
              )}
              {saveState === 'saved' && (
                <>
                  <i className="pi pi-check" />
                  {t('autosave.saved')}
                </>
              )}
              {saveState === 'failed' && (
                <>
                  <i className="pi pi-exclamation-circle" />
                  {t('autosave.failed')}
                </>
              )}
              {saveState === 'idle' && (
                <span style={{ color: 'var(--g-faint)' }}>{t('autosave.idle')}</span>
              )}
            </div>
            {mode === 'edit' && (
              <Button label={t('addWidget.button')} icon="pi pi-plus" onClick={onAddWidget} />
            )}
            <Button
              icon="pi pi-sliders-h"
              outlined
              severity="secondary"
              tooltip={t('settings.tooltip')}
              tooltipOptions={{ position: 'bottom' }}
              aria-label={t('settings.tooltip')}
              onClick={onOpenSettings}
            />
            <SelectButton
              value={mode}
              options={modeOptions}
              allowEmpty={false}
              itemTemplate={modeItemTemplate}
              onChange={(e) => {
                if (e.value) onModeChange(e.value as DashboardMode);
              }}
            />
          </div>
        )}
      </div>
    </>
  );
}
