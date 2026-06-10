'use client';

/**
 * Settings page — FR-15.
 *
 * Flat sectioned form on `--tm-bg` (prototype `SettingsTab`, config.jsx
 * lines 96–138): an `SectionTitle` uppercase eyebrow heads each block; each
 * setting is a `SettingField` row (220px label column + 1fr control column with
 * a hairline bottom border). The AI model is read-only with a `configured`
 * success chip; the Files section uses mono inputs. Re-run bootstrap uses an
 * inline confirm (no modal). Save button (primary) sits bottom-left of the
 * footer and is enabled when the form is dirty.
 */
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Btn, Icon, type IconName } from '../ui';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import { rerunBootstrap, reloadFromSource, updateSettings } from '@/lib/api/translations';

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
  const [confirmRerun, setConfirmRerun] = useState(false);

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

  const onRerunBootstrap = async () => {
    setConfirmRerun(false);
    setRerunning(true);
    try {
      const res = await rerunBootstrap();
      toastRef.current?.show({
        severity: 'success',
        summary: t('toast.bootstrapComplete'),
        detail: t('toast.bootstrapCompleteDetail', {
          languages: res.languages,
          keys: res.keys,
          values: res.values,
        }),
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
  };

  const onReloadFromJson = async () => {
    setReloading(true);
    try {
      const res = await reloadFromSource();
      toastRef.current?.show({
        severity: 'success',
        summary: t('toast.reloadComplete'),
        detail: t('toast.reloadCompleteDetail', {
          newKeys: res.newKeys,
          drafted: res.draftedValues,
          orphaned: res.orphaned,
        }),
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

  const monoInputStyle = { width: '100%', fontFamily: 'var(--tm-mono)' } as const;

  return (
    <div style={{ flex: 1, background: 'var(--tm-bg)', padding: '24px 32px', overflowY: 'auto' }}>
      <div style={{ maxWidth: 760, margin: '0 auto' }}>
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
        <p
          style={{
            fontFamily: 'var(--tm-font)',
            fontSize: 13,
            color: 'var(--tm-text-3)',
            margin: '0 0 8px',
          }}
        >
          {t('subtitle')}
        </p>

        <SectionTitle icon="sparkles" tone="var(--tm-ai)">
          {t('ai.title')}
        </SectionTitle>
        <SettingField label={t('ai.contextLabel')} hint={t('ai.contextHelper')}>
          <InputTextarea
            rows={3}
            value={appContext}
            onChange={(e) => setAppContext(e.target.value)}
            maxLength={2000}
            style={{ width: '100%' }}
            placeholder={t('ai.contextPlaceholder')}
            aria-label={t('ai.contextLabel')}
          />
          <div
            style={{ fontSize: 11, color: 'var(--tm-text-3)', textAlign: 'right', marginTop: 4 }}
          >
            {appContext.length}/2000
          </div>
        </SettingField>
        <SettingField label={t('ai.modelLabel')} hint={t('ai.modelHelper')}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <InputText
              value={activeModel}
              readOnly
              disabled
              style={monoInputStyle}
              aria-label={t('ai.modelLabel')}
            />
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '3px 9px',
                borderRadius: 7,
                fontSize: 12,
                fontWeight: 500,
                color: 'var(--tm-success)',
                background: 'var(--tm-success-light)',
                whiteSpace: 'nowrap',
              }}
            >
              <Icon name="check" size={12} color="var(--tm-success)" />
              {t.has('ai.modelConfigured') ? t('ai.modelConfigured') : t('ai.modelLabel')}
            </span>
          </div>
        </SettingField>

        <SectionTitle icon="fileText" style={{ marginTop: 24 }}>
          {t('files.title')}
        </SectionTitle>
        <SettingField label={t('files.localesPathLabel')} hint={t('files.localesPathHelper')}>
          <InputText
            value={localesPath}
            onChange={(e) => setLocalesPath(e.target.value)}
            style={monoInputStyle}
            placeholder="./messages"
            aria-label={t('files.localesPathLabel')}
          />
        </SettingField>
        <SettingField label={t('files.previewUrlLabel')} hint={t('files.previewUrlHelper')}>
          <InputText
            value={appPreviewUrl}
            onChange={(e) => setAppPreviewUrl(e.target.value)}
            style={monoInputStyle}
            placeholder="https://app.example.com"
            aria-label={t('files.previewUrlLabel')}
          />
        </SettingField>
        <SettingField label={t('files.queryParamLabel')} hint={t('files.queryParamHelper')}>
          <InputText
            value={previewQueryParam}
            onChange={(e) => setPreviewQueryParam(e.target.value)}
            style={monoInputStyle}
            placeholder="?locale="
            aria-label={t('files.queryParamLabel')}
          />
        </SettingField>

        <SectionTitle icon="refresh" style={{ marginTop: 24 }}>
          {t('maintenance.title')}
        </SectionTitle>
        <SettingField label={t('maintenance.rerunTitle')} hint={t('maintenance.rerunDescription')}>
          {!confirmRerun ? (
            <Btn
              variant="outline"
              icon="refresh"
              onClick={() => setConfirmRerun(true)}
              loading={rerunning}
            >
              {t('maintenance.rerunButton')}
            </Btn>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, color: 'var(--tm-warning)' }}>
                {t('rerunConfirm.message')}
              </span>
              <Btn
                variant="danger"
                size="sm"
                onClick={() => void onRerunBootstrap()}
                loading={rerunning}
              >
                {t('rerunConfirm.accept')}
              </Btn>
              <Btn variant="ghost" size="sm" onClick={() => setConfirmRerun(false)}>
                {t('rerunConfirm.reject')}
              </Btn>
            </div>
          )}
        </SettingField>
        <SettingField
          label={t('maintenance.reloadTitle')}
          hint={t('maintenance.reloadDescription')}
        >
          <Btn
            variant="outline"
            icon="refresh"
            onClick={() => void onReloadFromJson()}
            loading={reloading}
          >
            {t('maintenance.reloadButton')}
          </Btn>
        </SettingField>

        <div style={{ marginTop: 22, display: 'flex', gap: 10 }}>
          <Btn
            variant="primary"
            icon="check"
            onClick={() => void onSave()}
            loading={saving}
            disabled={!dirty}
          >
            {t('save')}
          </Btn>
        </div>
      </div>
    </div>
  );
}

function SectionTitle({
  children,
  icon,
  tone = 'var(--tm-accent)',
  style,
}: {
  children: React.ReactNode;
  icon: IconName;
  tone?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        fontSize: 12,
        fontWeight: 700,
        letterSpacing: '0.06em',
        textTransform: 'uppercase',
        color: 'var(--tm-text-3)',
        ...style,
      }}
    >
      <Icon name={icon} size={15} color={tone} />
      {children}
    </div>
  );
}

function SettingField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '220px 1fr',
        gap: 20,
        alignItems: 'start',
        padding: '16px 0',
        borderBottom: '1px solid var(--tm-border-light)',
      }}
    >
      <div>
        <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--tm-text)' }}>{label}</div>
        {hint && (
          <div style={{ fontSize: 12, color: 'var(--tm-text-3)', marginTop: 3, lineHeight: 1.45 }}>
            {hint}
          </div>
        )}
      </div>
      <div>{children}</div>
    </div>
  );
}
