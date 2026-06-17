'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { getCsrfToken } from '@/lib/api/client';
import { COUNTRIES } from '@/lib/constants/countries';

// Reports-module settings card. Loads the singleton via the admin API and lets an
// admin edit PKI identity, signing policy, generation tuning, and retention. The
// API enforces `report:settings` admin; this component is presentation + fetch.

interface Settings {
  pkiOrgName: string;
  pkiCountry: string;
  signerNameMode: 'locked' | 'open';
  defaultSignReason: string | null;
  cacheTtlSeconds: number;
  jobTimeoutMs: number;
  maxJobRetries: number;
  retentionDays: number;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export function ReportSettingsCard() {
  const t = useTranslations('reports.admin.settings');
  const [form, setForm] = useState<Settings | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [save, setSave] = useState<SaveState>('idle');

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/reports/admin/settings');
        if (!res.ok) throw new Error(`status ${res.status}`);
        const data = (await res.json()) as Settings;
        if (!cancelled) setForm(data);
      } catch {
        if (!cancelled) setLoadError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function set<K extends keyof Settings>(key: K, value: Settings[K]) {
    setForm((f) => (f ? { ...f, [key]: value } : f));
    setSave('idle');
  }

  async function onSave() {
    if (!form) return;
    setSave('saving');
    try {
      const csrf = getCsrfToken();
      const res = await fetch('/api/reports/admin/settings', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(csrf ? { 'x-csrf-token': csrf } : {}),
        },
        body: JSON.stringify({
          ...form,
          pkiCountry: form.pkiCountry.toUpperCase(),
          defaultSignReason: form.defaultSignReason?.trim() ? form.defaultSignReason.trim() : null,
        }),
      });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const data = (await res.json()) as Settings;
      setForm(data);
      setSave('saved');
    } catch {
      setSave('error');
    }
  }

  if (loadError) {
    return (
      <div
        role="alert"
        className="flex items-center gap-2.5 rounded-[var(--radius)] border border-[var(--color-danger)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-danger)]"
      >
        <i className="pi pi-exclamation-triangle" aria-hidden />
        {t('loadError')}
      </div>
    );
  }
  if (!form) {
    return (
      <div className="flex items-center gap-2.5 rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-muted)]">
        <i className="pi pi-spin pi-spinner" aria-hidden />
        {t('loading')}
      </div>
    );
  }

  const orgTrimmedLen = form.pkiOrgName.trim().length;
  const orgInvalid = orgTrimmedLen < 3 || orgTrimmedLen > 50;

  return (
    <div className="space-y-5">
      {/* ── PKI ── */}
      <Section icon="pi-shield" title={t('pkiTitle')} description={t('pkiHelp')}>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Field label={t('orgNameLabel')} hint={t('orgNameHint')} error={orgInvalid ? t('orgNameError') : undefined}>
              <input
                type="text"
                value={form.pkiOrgName}
                minLength={3}
                maxLength={50}
                required
                aria-invalid={orgInvalid}
                onChange={(e) => set('pkiOrgName', e.target.value)}
                className={orgInvalid ? inputErrorCls : inputCls}
              />
            </Field>
          </div>
          <div className="sm:col-span-1">
            <Field label={t('countryLabel')} hint={t('countryHint')}>
              <Dropdown
                value={form.pkiCountry}
                options={COUNTRIES}
                optionLabel="name"
                optionValue="code"
                filter
                filterPlaceholder={t('countrySearchPlaceholder')}
                onChange={(e) => set('pkiCountry', e.value as string)}
                className="w-full"
              />
            </Field>
          </div>
        </div>
      </Section>

      {/* ── Firma ── */}
      <Section icon="pi-pencil" title={t('signTitle')}>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label={t('signerModeLabel')} hint={t('signerModeHint')}>
            <select
              value={form.signerNameMode}
              onChange={(e) => set('signerNameMode', e.target.value as Settings['signerNameMode'])}
              className={inputCls}
            >
              <option value="locked">{t('signerModeLocked')}</option>
              <option value="open">{t('signerModeOpen')}</option>
            </select>
          </Field>
          <Field label={t('signReasonLabel')} hint={t('signReasonHint')}>
            <input
              type="text"
              value={form.defaultSignReason ?? ''}
              maxLength={50}
              onChange={(e) => set('defaultSignReason', e.target.value)}
              className={inputCls}
            />
          </Field>
        </div>
      </Section>

      {/* ── Generación ── */}
      <Section icon="pi-bolt" title={t('genTitle')}>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          <Field label={t('cacheTtlLabel')} hint={t('cacheTtlHint')}>
            <input
              type="number"
              min={0}
              value={form.cacheTtlSeconds}
              onChange={(e) => set('cacheTtlSeconds', Number(e.target.value))}
              className={inputCls}
            />
          </Field>
          <Field label={t('timeoutLabel')} hint={t('timeoutHint')}>
            <input
              type="number"
              min={1000}
              value={form.jobTimeoutMs}
              onChange={(e) => set('jobTimeoutMs', Number(e.target.value))}
              className={inputCls}
            />
          </Field>
          <Field label={t('retriesLabel')} hint={t('retriesHint')}>
            <input
              type="number"
              min={0}
              max={10}
              value={form.maxJobRetries}
              onChange={(e) => set('maxJobRetries', Number(e.target.value))}
              className={inputCls}
            />
          </Field>
        </div>
      </Section>

      {/* ── Retención ── */}
      <Section icon="pi-history" title={t('retentionTitle')}>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div className="sm:col-span-1">
            <Field label={t('retentionDaysLabel')} hint={t('retentionDaysHint')}>
              <input
                type="number"
                min={0}
                value={form.retentionDays}
                onChange={(e) => set('retentionDays', Number(e.target.value))}
                className={inputCls}
              />
            </Field>
          </div>
        </div>
      </Section>

      {/* ── Action bar ── */}
      <div className="sticky bottom-0 z-10 mt-2 flex items-center justify-end gap-4 rounded-[10px] border border-[var(--color-border)] bg-[var(--color-bg)] px-5 py-3.5 shadow-[var(--shadow-sm)]">
        <span aria-live="polite" className="text-[13px]">
          {save === 'saved' && (
            <span className="inline-flex items-center gap-1.5 text-[var(--color-success)]">
              <i className="pi pi-check-circle" aria-hidden />
              {t('saved')}
            </span>
          )}
          {save === 'error' && (
            <span className="inline-flex items-center gap-1.5 text-[var(--color-danger)]">
              <i className="pi pi-times-circle" aria-hidden />
              {t('saveError')}
            </span>
          )}
        </span>
        <button
          type="button"
          onClick={onSave}
          disabled={save === 'saving' || orgInvalid}
          className="ss-btn-primary inline-flex items-center gap-2"
        >
          {save === 'saving' && <i className="pi pi-spin pi-spinner" aria-hidden />}
          {save === 'saving' ? t('saving') : t('save')}
        </button>
      </div>
    </div>
  );
}

const inputCls =
  'w-full rounded-[var(--radius)] border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-sm text-[var(--color-fg)] outline-none transition-colors placeholder:text-[var(--color-muted)] focus:border-[var(--color-primary)] focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]';

const inputErrorCls =
  'w-full rounded-[var(--radius)] border border-[var(--color-danger)] bg-[var(--color-bg)] px-3 py-2 text-sm text-[var(--color-fg)] outline-none transition-colors placeholder:text-[var(--color-muted)] focus:border-[var(--color-danger)] focus-visible:ring-2 focus-visible:ring-[var(--color-danger)]';

function Section({
  icon,
  title,
  description,
  children,
}: {
  icon: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[10px] border border-[var(--color-border)] bg-[var(--color-bg)] shadow-[var(--shadow-sm)]">
      <div className="grid gap-x-8 gap-y-5 p-5 sm:p-6 md:grid-cols-[minmax(180px,240px)_1fr]">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[var(--color-surface)] text-[var(--color-primary)]">
              <i className={`pi ${icon} text-[15px]`} aria-hidden />
            </span>
            <h2 className="text-[15px] font-semibold text-[var(--color-fg)]">{title}</h2>
          </div>
          {description && (
            <p className="text-[13px] leading-relaxed text-[var(--color-muted)]">{description}</p>
          )}
        </div>
        <div>{children}</div>
      </div>
    </section>
  );
}

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-[13px] font-medium text-[var(--color-fg)]">{label}</span>
      {children}
      {error ? (
        <span className="flex items-center gap-1.5 text-[12px] leading-relaxed text-[var(--color-danger)]">
          <i className="pi pi-exclamation-circle text-[11px]" aria-hidden />
          {error}
        </span>
      ) : (
        hint && (
          <span className="block text-[12px] leading-relaxed text-[var(--color-muted)]">{hint}</span>
        )
      )}
    </label>
  );
}
