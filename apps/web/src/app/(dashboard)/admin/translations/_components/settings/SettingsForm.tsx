'use client';

/**
 * Settings page — FR-15.
 *
 * Card-stacked form on white surface. Each section is a labelled block; helper
 * text under each input. Save button (primary) sits in the bottom-right and
 * is enabled when the form is dirty.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { Btn, Icon } from '../ui';
import { clearOnboardingSuppressed } from '../onboarding/storage';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import {
  rerunBootstrap,
  reloadFromSource,
  updateSettings,
} from '@/lib/api/translations';

export interface SettingsFormProps {
  /** Active model id from the `AI_MODEL` env var (read-only, shared app-wide). */
  activeModel: string;
  initial: {
    appContext: string | null;
    appPreviewUrl: string | null;
    previewQueryParam: string;
    bootstrapCompleted: boolean;
  };
}

export function SettingsForm({ initial, activeModel }: SettingsFormProps) {
  const t = useTranslations('translationManager.settings');
  const toastRef = useTranslationsToast();
  const [appContext, setAppContext] = useState(initial.appContext ?? '');
  const [localesPath, setLocalesPath] = useState('./messages');
  const [appPreviewUrl, setAppPreviewUrl] = useState(initial.appPreviewUrl ?? '');
  const [previewQueryParam, setPreviewQueryParam] = useState(initial.previewQueryParam);
  const [saving, setSaving] = useState(false);
  const [rerunning, setRerunning] = useState(false);
  const [reloading, setReloading] = useState(false);

  const initialKey = JSON.stringify({
    appContext: initial.appContext ?? '',
    appPreviewUrl: initial.appPreviewUrl ?? '',
    previewQueryParam: initial.previewQueryParam,
  });
  const currentKey = JSON.stringify({ appContext, appPreviewUrl, previewQueryParam });
  const dirty = initialKey !== currentKey;

  const onSave = async () => {
    setSaving(true);
    try {
      await updateSettings({
        appContext: appContext || null,
        appPreviewUrl: appPreviewUrl || null,
        previewQueryParam,
      });
      toastRef.current?.show({
        severity: 'success',
        summary: t('toast.saved'),
        life: 2500,
      });
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('toast.saveFailed'),
        detail: e instanceof Error ? e.message : t('toast.unknown'),
        life: 4000,
      });
    } finally {
      setSaving(false);
    }
  };

  const onRerunBootstrap = () => {
    confirmDialog({
      message: t('rerunConfirm.message'),
      header: t('rerunConfirm.header'),
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: t('rerunConfirm.accept'),
      rejectLabel: t('rerunConfirm.reject'),
      acceptClassName: 'p-button-danger',
      accept: async () => {
        setRerunning(true);
        try {
          const res = await rerunBootstrap();
          toastRef.current?.show({
            severity: 'success',
            summary: t('toast.bootstrapComplete'),
            detail: t('toast.bootstrapCompleteDetail', { languages: res.languages, keys: res.keys, values: res.values }),
            life: 4500,
          });
          // Page state will refresh on next nav; nothing to do.
        } catch (e) {
          toastRef.current?.show({
            severity: 'error',
            summary: t('toast.bootstrapFailed'),
            detail: e instanceof Error ? e.message : t('toast.unknown'),
            life: 6000,
          });
        } finally {
          setRerunning(false);
        }
      },
    });
  };

  const onReloadFromJson = async () => {
    setReloading(true);
    try {
      const res = await reloadFromSource();
      toastRef.current?.show({
        severity: 'success',
        summary: t('toast.reloadComplete'),
        detail: t('toast.reloadCompleteDetail', { newKeys: res.newKeys, drafted: res.draftedValues, orphaned: res.orphaned }),
        life: 4500,
      });
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: t('toast.reloadFailed'),
        detail: e instanceof Error ? e.message : t('toast.unknown'),
        life: 4500,
      });
    } finally {
      setReloading(false);
    }
  };

  const onRestartOnboarding = () => {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem('ga10_tm_onboarding_done');
    // Also clear the master suppress flag, otherwise a prior "Skip setup"
    // keeps both the wizard AND every spotlight tip permanently hidden.
    clearOnboardingSuppressed();
    toastRef.current?.show({
      severity: 'info',
      summary: t('toast.onboardingRestarted'),
      detail: t('toast.onboardingRestartedDetail'),
      life: 3000,
    });
  };

  const onResetUiTips = () => {
    if (typeof window === 'undefined') return;
    const keys = Object.keys(window.localStorage).filter((k) =>
      k.startsWith('ga10_tm_spotlight_'),
    );
    for (const k of keys) window.localStorage.removeItem(k);
    // Master suppress flag also gates spotlight tips — clear it so the reset
    // actually re-shows them after a previous Skip.
    clearOnboardingSuppressed();
    toastRef.current?.show({
      severity: 'info',
      summary: t('toast.tipsReset'),
      detail: t('toast.tipsResetDetail', { count: keys.length }),
      life: 3000,
    });
  };

  return (
    <div style={{ flex: 1, background: 'var(--tm-bg)', padding: '24px 32px', overflowY: 'auto' }}>
      <ConfirmDialog />
      <div style={{ maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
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
        <p style={{ fontFamily: 'var(--tm-font)', fontSize: 13, color: 'var(--tm-text-3)', margin: 0 }}>
          {t('subtitle')}
        </p>

        <SettingsCard title={t('ai.title')} icon="sparkles" subtitle={t('ai.subtitle')}>
          <Field label={t('ai.contextLabel')} helper={t('ai.contextHelper')}>
            <InputTextarea
              rows={5}
              value={appContext}
              onChange={(e) => setAppContext(e.target.value)}
              maxLength={2000}
              style={{ width: '100%' }}
              placeholder={t('ai.contextPlaceholder')}
              aria-label={t('ai.contextLabel')}
            />
            <div style={{ fontSize: 11, color: 'var(--tm-text-3)', textAlign: 'right', marginTop: 4 }}>
              {appContext.length}/2000
            </div>
          </Field>
          <Field label={t('ai.modelLabel')} helper={t('ai.modelHelper')}>
            <InputText
              value={activeModel}
              readOnly
              disabled
              style={{ width: '100%', fontFamily: 'var(--tm-mono)' }}
              aria-label={t('ai.modelLabel')}
            />
          </Field>
        </SettingsCard>

        <SettingsCard title={t('files.title')} icon="fileText">
          <Field label={t('files.localesPathLabel')} helper={t('files.localesPathHelper')}>
            <InputText
              value={localesPath}
              onChange={(e) => setLocalesPath(e.target.value)}
              style={{ width: '100%', fontFamily: 'var(--tm-mono)' }}
              placeholder="./messages"
              aria-label={t('files.localesPathLabel')}
            />
          </Field>
          <Field label={t('files.previewUrlLabel')} helper={t('files.previewUrlHelper')}>
            <InputText
              value={appPreviewUrl}
              onChange={(e) => setAppPreviewUrl(e.target.value)}
              style={{ width: '100%' }}
              placeholder="https://app.example.com"
              aria-label={t('files.previewUrlLabel')}
            />
          </Field>
          <Field label={t('files.queryParamLabel')} helper={t('files.queryParamHelper')}>
            <InputText
              value={previewQueryParam}
              onChange={(e) => setPreviewQueryParam(e.target.value)}
              style={{ width: '100%', fontFamily: 'var(--tm-mono)' }}
              placeholder="?locale="
              aria-label={t('files.queryParamLabel')}
            />
          </Field>
        </SettingsCard>

        <SettingsCard title={t('maintenance.title')} icon="settings">
          <ActionRow
            title={t('maintenance.rerunTitle')}
            description={t('maintenance.rerunDescription')}
            action={
              <Btn variant="outline" icon="refresh" onClick={onRerunBootstrap} loading={rerunning}>
                {t('maintenance.rerunButton')}
              </Btn>
            }
          />
          <ActionRow
            title={t('maintenance.reloadTitle')}
            description={t('maintenance.reloadDescription')}
            action={
              <Btn variant="outline" icon="refresh" onClick={() => void onReloadFromJson()} loading={reloading}>
                {t('maintenance.reloadButton')}
              </Btn>
            }
          />
          <ActionRow
            title={t('maintenance.restartOnboardingTitle')}
            description={t('maintenance.restartOnboardingDescription')}
            action={
              <Btn variant="ghost" icon="undo" onClick={onRestartOnboarding}>
                {t('maintenance.restartButton')}
              </Btn>
            }
          />
          <ActionRow
            title={t('maintenance.resetTipsTitle')}
            description={t('maintenance.resetTipsDescription')}
            action={
              <Btn variant="ghost" icon="undo" onClick={onResetUiTips}>
                {t('maintenance.resetButton')}
              </Btn>
            }
          />
        </SettingsCard>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
          <Btn variant="primary" icon="check" onClick={() => void onSave()} loading={saving} disabled={!dirty}>
            {t('save')}
          </Btn>
        </div>
      </div>
    </div>
  );
}

interface SettingsCardProps {
  title: string;
  icon: 'sparkles' | 'fileText' | 'settings';
  subtitle?: string;
  children: React.ReactNode;
}

function SettingsCard({ title, icon, subtitle, children }: SettingsCardProps) {
  return (
    <section
      style={{
        background: 'var(--tm-surface, #fff)',
        border: '1px solid var(--tm-border)',
        borderRadius: 10,
        padding: 18,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <header style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div
          style={{
            width: 30,
            height: 30,
            borderRadius: 7,
            background: 'var(--tm-accent-light)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name={icon} size={15} color="var(--tm-accent)" />
        </div>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--tm-text)' }}>{title}</div>
          {subtitle && (
            <div style={{ fontSize: 11, color: 'var(--tm-text-3)', marginTop: 2 }}>{subtitle}</div>
          )}
        </div>
      </header>
      {children}
    </section>
  );
}

function Field({
  label,
  helper,
  children,
}: {
  label: string;
  helper?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--tm-text-3)',
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
          display: 'block',
          marginBottom: 6,
        }}
      >
        {label}
      </label>
      {children}
      {helper && (
        <div style={{ fontSize: 11, color: 'var(--tm-text-3)', marginTop: 4 }}>{helper}</div>
      )}
    </div>
  );
}

function ActionRow({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '10px 0',
        borderBottom: '1px solid var(--tm-border-light)',
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--tm-text)' }}>{title}</div>
        <div style={{ fontSize: 12, color: 'var(--tm-text-3)', marginTop: 2 }}>{description}</div>
      </div>
      {action}
    </div>
  );
}
