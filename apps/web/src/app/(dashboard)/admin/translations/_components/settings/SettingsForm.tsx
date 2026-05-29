'use client';

/**
 * Settings page — FR-15.
 *
 * Card-stacked form on white surface. Each section is a labelled block; helper
 * text under each input. Save button (primary) sits in the bottom-right and
 * is enabled when the form is dirty.
 */
import { useState } from 'react';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { Dropdown } from 'primereact/dropdown';
import { ConfirmDialog, confirmDialog } from 'primereact/confirmdialog';
import { Btn, Icon } from '../ui';
import { useTranslationsToast } from '../../_hooks/useTranslationsToast';
import {
  rerunBootstrap,
  reloadFromSource,
  updateSettings,
} from '@/lib/api/translations';

export interface SettingsFormProps {
  initial: {
    appContext: string | null;
    aiModel: string;
    appPreviewUrl: string | null;
    previewQueryParam: string;
    bootstrapCompleted: boolean;
  };
}

const MODEL_OPTIONS = [
  {
    value: 'claude-opus-4-7',
    label: 'Claude Opus 4.7',
    description: 'Maximum quality. Slow, premium. Best for full-corpus checks.',
  },
  {
    value: 'claude-sonnet-4-6',
    label: 'Claude Sonnet 4.6',
    description: 'Balanced quality / speed. Recommended default.',
  },
  {
    value: 'claude-haiku-4-5-20251001',
    label: 'Claude Haiku 4.5',
    description: 'Fast and cheap. Great for batch generation of large key sets.',
  },
  {
    value: 'claude-sonnet-4-20250514',
    label: 'Claude Sonnet 4 (legacy)',
    description: 'Pinned legacy model. Use only for reproducibility.',
  },
];

export function SettingsForm({ initial }: SettingsFormProps) {
  const toastRef = useTranslationsToast();
  const [appContext, setAppContext] = useState(initial.appContext ?? '');
  const [aiModel, setAiModel] = useState(initial.aiModel);
  const [localesPath, setLocalesPath] = useState('./messages');
  const [appPreviewUrl, setAppPreviewUrl] = useState(initial.appPreviewUrl ?? '');
  const [previewQueryParam, setPreviewQueryParam] = useState(initial.previewQueryParam);
  const [saving, setSaving] = useState(false);
  const [rerunning, setRerunning] = useState(false);
  const [reloading, setReloading] = useState(false);

  const initialKey = JSON.stringify({
    appContext: initial.appContext ?? '',
    aiModel: initial.aiModel,
    appPreviewUrl: initial.appPreviewUrl ?? '',
    previewQueryParam: initial.previewQueryParam,
  });
  const currentKey = JSON.stringify({ appContext, aiModel, appPreviewUrl, previewQueryParam });
  const dirty = initialKey !== currentKey;

  const onSave = async () => {
    setSaving(true);
    try {
      await updateSettings({
        appContext: appContext || null,
        aiModel,
        appPreviewUrl: appPreviewUrl || null,
        previewQueryParam,
      });
      toastRef.current?.show({
        severity: 'success',
        summary: 'Settings saved',
        life: 2500,
      });
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Save failed',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4000,
      });
    } finally {
      setSaving(false);
    }
  };

  const onRerunBootstrap = () => {
    confirmDialog({
      message:
        'This will re-import all translations from messages/*.json, replacing the current Translation Manager data. Drafts not yet published will be lost. Continue?',
      header: 'Re-run bootstrap',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Re-run',
      rejectLabel: 'Cancel',
      acceptClassName: 'p-button-danger',
      accept: async () => {
        setRerunning(true);
        try {
          const res = await rerunBootstrap();
          toastRef.current?.show({
            severity: 'success',
            summary: 'Bootstrap complete',
            detail: `${res.languages} languages, ${res.keys} keys, ${res.values} values imported.`,
            life: 4500,
          });
          // Page state will refresh on next nav; nothing to do.
        } catch (e) {
          toastRef.current?.show({
            severity: 'error',
            summary: 'Bootstrap failed',
            detail: e instanceof Error ? e.message : 'Unknown',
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
        summary: 'Reload complete',
        detail: `${res.newKeys} new, ${res.draftedValues} drafted, ${res.orphaned} orphaned.`,
        life: 4500,
      });
    } catch (e) {
      toastRef.current?.show({
        severity: 'error',
        summary: 'Reload failed',
        detail: e instanceof Error ? e.message : 'Unknown',
        life: 4500,
      });
    } finally {
      setReloading(false);
    }
  };

  const onRestartOnboarding = () => {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem('ga10_tm_onboarding_done');
    toastRef.current?.show({
      severity: 'info',
      summary: 'Onboarding restarted',
      detail: 'The wizard will show on your next visit to /admin/translations.',
      life: 3000,
    });
  };

  const onResetUiTips = () => {
    if (typeof window === 'undefined') return;
    const keys = Object.keys(window.localStorage).filter((k) =>
      k.startsWith('ga10_tm_spotlight_'),
    );
    for (const k of keys) window.localStorage.removeItem(k);
    toastRef.current?.show({
      severity: 'info',
      summary: 'Spotlight tips reset',
      detail: `Cleared ${keys.length} tip(s). They will appear again on next visit.`,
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
          Translation Manager settings
        </h1>
        <p style={{ fontFamily: 'var(--tm-font)', fontSize: 13, color: 'var(--tm-text-3)', margin: 0 }}>
          Configure AI behaviour, preview URLs, and maintenance actions. All changes apply immediately.
        </p>

        <SettingsCard title="AI assistant" icon="sparkles" subtitle="Used by every AI feature in the module.">
          <Field
            label="Project context"
            helper="Injected into every AI prompt as project context. Describe the product domain, audience, and tone in 2-3 sentences."
          >
            <InputTextarea
              rows={5}
              value={appContext}
              onChange={(e) => setAppContext(e.target.value)}
              maxLength={2000}
              style={{ width: '100%' }}
              placeholder="e.g. Humanitarian aid CRM used by NGO case workers. Audience: bilingual office staff. Tone: formal but approachable."
            />
            <div style={{ fontSize: 11, color: 'var(--tm-text-3)', textAlign: 'right', marginTop: 4 }}>
              {appContext.length}/2000
            </div>
          </Field>
          <Field label="AI model" helper="Higher tiers cost more but produce more reliable JSON.">
            <Dropdown
              value={aiModel}
              options={MODEL_OPTIONS}
              optionLabel="label"
              optionValue="value"
              onChange={(e) => setAiModel(e.value)}
              itemTemplate={(opt: (typeof MODEL_OPTIONS)[number]) => (
                <div style={{ padding: '4px 0' }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{opt.label}</div>
                  <div style={{ fontSize: 11, color: 'var(--tm-text-3)' }}>{opt.description}</div>
                </div>
              )}
              style={{ width: '100%' }}
            />
          </Field>
        </SettingsCard>

        <SettingsCard title="Files & preview" icon="fileText">
          <Field
            label="Locales path"
            helper="Path to the locale JSON directory relative to apps/web. Read by bootstrap + reload-from-JSON."
          >
            <InputText
              value={localesPath}
              onChange={(e) => setLocalesPath(e.target.value)}
              style={{ width: '100%', fontFamily: 'var(--tm-mono)' }}
              placeholder="./messages"
            />
          </Field>
          <Field
            label="App preview URL"
            helper="Base URL of the running app for in-context preview (FR-UX-04). Leave empty to disable the eye button in the editor."
          >
            <InputText
              value={appPreviewUrl}
              onChange={(e) => setAppPreviewUrl(e.target.value)}
              style={{ width: '100%' }}
              placeholder="https://app.example.com"
            />
          </Field>
          <Field
            label="Preview query param"
            helper="Appended to the preview URL when switching languages."
          >
            <InputText
              value={previewQueryParam}
              onChange={(e) => setPreviewQueryParam(e.target.value)}
              style={{ width: '100%', fontFamily: 'var(--tm-mono)' }}
              placeholder="?locale="
            />
          </Field>
        </SettingsCard>

        <SettingsCard title="Maintenance" icon="settings">
          <ActionRow
            title="Re-run bootstrap"
            description="Wipes the Translation Manager and re-imports every messages/*.json file. Destructive: unpublished drafts are lost."
            action={
              <Btn variant="outline" icon="refresh" onClick={onRerunBootstrap} loading={rerunning}>
                Re-run
              </Btn>
            }
          />
          <ActionRow
            title="Reload from JSON"
            description="Merges new/modified keys from messages/*.json without wiping drafts. Same as the toolbar 'Reload' button."
            action={
              <Btn variant="outline" icon="refresh" onClick={() => void onReloadFromJson()} loading={reloading}>
                Reload
              </Btn>
            }
          />
          <ActionRow
            title="Restart onboarding"
            description="Clears the localStorage flag so the welcome wizard shows on next visit."
            action={
              <Btn variant="ghost" icon="undo" onClick={onRestartOnboarding}>
                Restart
              </Btn>
            }
          />
          <ActionRow
            title="Reset UI tips"
            description="Clears every spotlight-tour completion flag. Tips will re-appear on next visit."
            action={
              <Btn variant="ghost" icon="undo" onClick={onResetUiTips}>
                Reset
              </Btn>
            }
          />
        </SettingsCard>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
          <Btn variant="primary" icon="check" onClick={() => void onSave()} loading={saving} disabled={!dirty}>
            Save changes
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
