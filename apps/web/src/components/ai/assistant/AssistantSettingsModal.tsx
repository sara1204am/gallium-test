'use client';

import { type MouseEvent, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useTranslations } from 'next-intl';
import type { AssistantRole, AssistantSettings, ToastItem } from './types';
import { isWriteRole } from './types';

const settingsSchema = z.object({
  apiKey: z.string(),
  baseUrl: z.string(),
  model: z.string(),
  embeddingModel: z.string(),
  featuresEnabled: z.object({
    navigation: z.boolean(),
    search: z.boolean(),
    help: z.boolean(),
    prefillBeneficiary: z.boolean(),
    prefillAlert: z.boolean(),
    voice: z.boolean(),
  }),
  feedbackOptIn: z.boolean(),
  memoryOptIn: z.boolean(),
  historyOptIn: z.boolean(),
});

type FeatureKey = keyof AssistantSettings['featuresEnabled'];

const FEATURES: { key: FeatureKey; labelKey: string; descKey: string; perm: string | null }[] = [
  { key: 'navigation', labelKey: 'navigation', descKey: 'navigationDesc', perm: null },
  { key: 'search', labelKey: 'search', descKey: 'searchDesc', perm: null },
  { key: 'help', labelKey: 'help', descKey: 'helpDesc', perm: null },
  { key: 'prefillBeneficiary', labelKey: 'prefillBeneficiary', descKey: 'prefillBeneficiaryDesc', perm: 'beneficiary:* write' },
  { key: 'prefillAlert', labelKey: 'prefillAlert', descKey: 'prefillAlertDesc', perm: 'alert:* write' },
  { key: 'voice', labelKey: 'voice', descKey: 'voiceDesc', perm: null },
];

type TestState = 'idle' | 'testing' | 'ok' | 'fail';

function Switch({ on, disabled, onClick }: { on: boolean; disabled?: boolean; onClick?: () => void }) {
  return (
    <button
      type="button"
      className={`ai-switch${on ? ' is-on' : ''}`}
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={onClick}
    />
  );
}

export function AssistantSettingsModal({
  role,
  initial,
  onSave,
  onClose,
  onToast,
}: {
  role: AssistantRole;
  initial: AssistantSettings;
  onSave: (s: AssistantSettings) => void;
  onClose: () => void;
  onToast: (toast: Omit<ToastItem, 'id'>) => void;
}) {
  const t = useTranslations('aiAssistant');
  const [loading, setLoading] = useState(true);
  const [test, setTest] = useState<TestState>('idle');
  const [confirmClear, setConfirmClear] = useState(false);
  const [guard, setGuard] = useState(false);
  const canWrite = isWriteRole(role);

  const { register, handleSubmit, watch, setValue, formState } = useForm<AssistantSettings>({
    resolver: zodResolver(settingsSchema),
    defaultValues: initial,
  });
  const dirty = formState.isDirty;
  const values = watch();

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 650);
    return () => clearTimeout(timer);
  }, []);

  const setFeature = (k: FeatureKey, v: boolean) =>
    setValue(`featuresEnabled.${k}`, v, { shouldDirty: true });
  const setOptIn = (k: 'feedbackOptIn' | 'memoryOptIn' | 'historyOptIn', v: boolean) =>
    setValue(k, v, { shouldDirty: true });

  const runTest = () => {
    setTest('testing');
    // Simulated in slice 1; production pings a /api/ai/settings/test endpoint.
    setTimeout(() => {
      const ok = !!values.baseUrl && /^https?:\/\//.test(values.baseUrl) && !!values.apiKey;
      setTest(ok ? 'ok' : 'fail');
    }, 1100);
  };

  const attemptClose = () => {
    if (dirty) {
      setGuard(true);
      return;
    }
    onClose();
  };

  const onSubmit = handleSubmit((data) => {
    // The host runs the PUT mutation and toasts success/error on settle.
    onSave(data);
    onClose();
  });

  const onScrimDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) attemptClose();
  };

  if (loading) {
    return (
      <div className="ai-modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className="ai-modal" role="dialog" aria-label={t('settings.title')} aria-busy="true">
          <div className="ai-modal-head">
            <div className="ai-head-mark">
              <i className="pi pi-cog" aria-hidden="true" />
            </div>
            <div>
              <div className="ai-modal-title">{t('settings.title')}</div>
            </div>
          </div>
          <div className="ai-modal-body">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                style={{ height: 44, margin: '14px 0', borderRadius: 8, background: 'var(--color-surface-2)', opacity: 1 - i * 0.12 }}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="ai-modal-scrim" onMouseDown={onScrimDown}>
      <div className="ai-modal" role="dialog" aria-modal="true" aria-label={t('settings.title')}>
        <div className="ai-modal-head">
          <div className="ai-head-mark">
            <i className="pi pi-cog" aria-hidden="true" />
          </div>
          <div style={{ flex: 1 }}>
            <div className="ai-modal-title">{t('settings.title')}</div>
            <div className="ai-modal-sub">{t('settings.subtitle')}</div>
          </div>
          <button type="button" className="ai-hbtn" aria-label={t('settings.close')} onClick={attemptClose}>
            <i className="pi pi-times" aria-hidden="true" />
          </button>
        </div>

        <div className="ai-modal-body gx-scroll">
          {/* Provider */}
          <div className="ai-sec">
            <div className="ai-sec-title">
              <i className="pi pi-key" style={{ color: 'var(--color-primary)' }} /> {t('settings.provider.title')}
            </div>
            <div className="ai-sec-desc">{t('settings.provider.desc')}</div>

            <div className="ai-field">
              <label className="ai-label" htmlFor="ai-set-apikey">
                {t('settings.provider.apiKey')} <span className="opt">{t('settings.provider.apiKeyOpt')}</span>
              </label>
              <input
                id="ai-set-apikey"
                className="ai-text-input"
                type="password"
                placeholder="••••••••••••••••"
                {...register('apiKey', { onChange: () => setTest('idle') })}
              />
            </div>
            <div className="ai-field">
              <label className="ai-label" htmlFor="ai-set-baseurl">
                {t('settings.provider.baseUrl')}
              </label>
              <input
                id="ai-set-baseurl"
                className="ai-text-input"
                type="text"
                placeholder="https://api.openai.com/v1"
                {...register('baseUrl', { onChange: () => setTest('idle') })}
              />
              <div className="ai-hint">{t('settings.provider.baseUrlHint')}</div>
            </div>
            <div className="ai-input-row">
              <div className="ai-field" style={{ flex: 1, marginBottom: 0 }}>
                <label className="ai-label" htmlFor="ai-set-model">
                  {t('settings.provider.model')}
                </label>
                <input id="ai-set-model" className="ai-text-input" type="text" placeholder="gpt-4o-mini" {...register('model')} />
              </div>
              <div className="ai-field" style={{ flex: 1, marginBottom: 0 }}>
                <label className="ai-label" htmlFor="ai-set-embed">
                  {t('settings.provider.embeddingModel')} <span className="opt">{t('settings.provider.embeddingOpt')}</span>
                </label>
                <input
                  id="ai-set-embed"
                  className="ai-text-input"
                  type="text"
                  placeholder="text-embedding-3-small"
                  {...register('embeddingModel')}
                />
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
              <button type="button" className="ai-btn ai-btn-ghost" onClick={runTest} disabled={test === 'testing'}>
                {test === 'testing' ? <i className="pi pi-spin pi-spinner" /> : <i className="pi pi-bolt" />}{' '}
                {t('settings.provider.test')}
              </button>
              {test === 'testing' && (
                <span className="ai-test-result is-testing">
                  <i className="pi pi-spin pi-spinner" /> {t('settings.provider.testing')}
                </span>
              )}
              {test === 'ok' && (
                <span className="ai-test-result is-ok">
                  <i className="pi pi-check-circle" /> {t('settings.provider.testOk')}
                </span>
              )}
              {test === 'fail' && (
                <span className="ai-test-result is-fail">
                  <i className="pi pi-times-circle" /> {t('settings.provider.testFail')}
                </span>
              )}
            </div>
            {test === 'fail' && (
              <div className="ai-hint" style={{ color: 'var(--color-warning)', marginTop: 8 }}>
                <i className="pi pi-exclamation-triangle" /> {t('settings.provider.testFailHint')}
              </div>
            )}
          </div>

          {/* Features */}
          <div className="ai-sec">
            <div className="ai-sec-title">
              <i className="pi pi-sliders-h" style={{ color: 'var(--color-primary)' }} /> {t('settings.features.title')}
            </div>
            <div className="ai-sec-desc">{t('settings.features.desc')}</div>
            {FEATURES.map((ft) => {
              const locked = !!ft.perm && !canWrite;
              return (
                <div className="ai-toggle-row" key={ft.key}>
                  <div className="ai-toggle-text">
                    <div className="ai-toggle-label">
                      {t(`settings.features.${ft.labelKey}`)}
                      {locked && (
                        <span
                          className="ai-tip"
                          role="img"
                          data-tip={t('settings.features.requires', { perm: ft.perm })}
                          aria-label={t('settings.features.requires', { perm: ft.perm })}
                        >
                          <i className="pi pi-lock ai-lock" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                    <div className="ai-toggle-desc">{t(`settings.features.${ft.descKey}`)}</div>
                  </div>
                  <Switch
                    on={!locked && !!values.featuresEnabled[ft.key]}
                    disabled={locked}
                    onClick={() => !locked && setFeature(ft.key, !values.featuresEnabled[ft.key])}
                  />
                </div>
              );
            })}
          </div>

          {/* Privacy & learning */}
          <div className="ai-sec">
            <div className="ai-sec-title">
              <i className="pi pi-shield" style={{ color: 'var(--color-primary)' }} /> {t('settings.privacy.title')}
            </div>
            <div className="ai-sec-desc">{t('settings.privacy.desc')}</div>
            <div className="ai-toggle-row">
              <div className="ai-toggle-text">
                <div className="ai-toggle-label">{t('settings.privacy.feedback')}</div>
                <div className="ai-toggle-desc">{t('settings.privacy.feedbackDesc')}</div>
              </div>
              <Switch on={values.feedbackOptIn} onClick={() => setOptIn('feedbackOptIn', !values.feedbackOptIn)} />
            </div>
            <div className="ai-toggle-row">
              <div className="ai-toggle-text">
                <div className="ai-toggle-label">{t('settings.privacy.memory')}</div>
                <div className="ai-toggle-desc">{t('settings.privacy.memoryDesc')}</div>
              </div>
              <Switch on={values.memoryOptIn} onClick={() => setOptIn('memoryOptIn', !values.memoryOptIn)} />
            </div>
            <div className="ai-toggle-row">
              <div className="ai-toggle-text">
                <div className="ai-toggle-label">{t('settings.privacy.history')}</div>
                <div className="ai-toggle-desc">{t('settings.privacy.historyDesc')}</div>
              </div>
              <Switch on={values.historyOptIn} onClick={() => setOptIn('historyOptIn', !values.historyOptIn)} />
            </div>

            <div className="ai-field" style={{ marginTop: 16 }}>
              {!confirmClear ? (
                <button type="button" className="ai-danger-btn" onClick={() => setConfirmClear(true)}>
                  <i className="pi pi-trash" aria-hidden="true" /> {t('settings.privacy.clear')}
                </button>
              ) : (
                <div className="ai-confirm">
                  <p>
                    <i className="pi pi-exclamation-triangle" aria-hidden="true" /> {t('settings.privacy.clearConfirm')}
                  </p>
                  <div className="ai-confirm-row">
                    <button type="button" className="ai-btn ai-btn-ghost" onClick={() => setConfirmClear(false)}>
                      {t('settings.privacy.clearCancel')}
                    </button>
                    <button
                      type="button"
                      className="ai-danger-btn"
                      onClick={() => {
                        setConfirmClear(false);
                        onToast({ kind: 'success', text: t('toast.historyCleared') });
                      }}
                    >
                      <i className="pi pi-trash" aria-hidden="true" /> {t('settings.privacy.clearYes')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="ai-modal-foot">
          {guard ? (
            <>
              <span className="ai-dirty">
                <i className="pi pi-exclamation-circle" aria-hidden="true" /> {t('settings.discardPrompt')}
              </span>
              <button type="button" className="ai-btn ai-btn-ghost" onClick={() => setGuard(false)}>
                {t('settings.keepEditing')}
              </button>
              <button type="button" className="ai-btn ai-btn-primary" onClick={onClose}>
                {t('settings.discard')}
              </button>
            </>
          ) : (
            <>
              {dirty && (
                <span className="ai-dirty">
                  <i className="pi pi-circle-fill" style={{ fontSize: 8 }} aria-hidden="true" /> {t('settings.unsaved')}
                </span>
              )}
              <button
                type="button"
                className="ai-btn ai-btn-ghost"
                style={{ marginLeft: dirty ? 0 : 'auto' }}
                onClick={attemptClose}
              >
                {t('settings.cancel')}
              </button>
              <button type="button" className="ai-btn ai-btn-primary" onClick={onSubmit} disabled={!dirty}>
                {t('settings.save')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
