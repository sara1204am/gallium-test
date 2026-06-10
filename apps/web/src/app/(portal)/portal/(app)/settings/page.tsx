'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Card } from '@/components/portal/ui/Card';
import { Button } from '@/components/portal/ui/Button';
import { Switch } from '@/components/portal/ui/Switch';
import { Field } from '@/components/portal/ui/Field';
import { Select } from '@/components/portal/ui/Select';
import { Modal } from '@/components/portal/ui/Modal';
import { usePortalTheme, type PortalModePreference } from '@/components/portal/PortalThemeProvider';
import { portalApi, PortalApiError } from '@/lib/api/portal-client';
import { PORTAL_LOCALES } from '@ga10/shared';

// ── Helpers ────────────────────────────────────────────────────────────────────

const LOCALE_LABELS: Record<string, string> = {
  en: 'English',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
  it: 'Italiano',
  pt: 'Português',
  ar: 'العربية',
};

// ── Section wrapper ────────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <h2 className="h-sec" style={{ fontSize: 16, marginBottom: 16 }}>{title}</h2>
      {children}
    </Card>
  );
}

// ── Toggle row ─────────────────────────────────────────────────────────────────

function ToggleRow({
  label,
  checked,
  onChange,
  id,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  id: string;
}) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '10px 0',
        borderBottom: '1px solid var(--border)',
      }}
    >
      <label htmlFor={id} style={{ fontSize: 14, cursor: 'pointer', flex: 1 }}>
        {label}
      </label>
      <Switch id={id} checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
}

// ── Delete confirmation modal ──────────────────────────────────────────────────

function DeleteConfirmModal({
  onClose,
  onConfirm,
  loading,
}: {
  onClose: () => void;
  onConfirm: () => void;
  loading: boolean;
}) {
  const t = useTranslations('portal.settings');
  return (
    <Modal
      title={t('requestDeletion')}
      onClose={onClose}
      width={440}
      footer={
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant="danger" onClick={onConfirm} loading={loading}>
            {t('confirmDeletion')}
          </Button>
        </div>
      }
    >
      <p style={{ fontSize: 14, color: 'var(--fg-muted)', lineHeight: 1.6 }}>
        {t('deletionWarning')}
      </p>
    </Modal>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function SettingsPage() {
  const t = useTranslations('portal.settings');
  const { preference, setPreference } = usePortalTheme();

  // Notification toggles — local state (persisted on change)
  const [notifs, setNotifs] = useState({
    formAssigned: true,
    docApproved: true,
    docNeedsAttention: true,
    ticketReplied: true,
    announcements: false,
  });

  // Language — local state
  const [language, setLanguage] = useState<string>('en');

  // Deletion flow
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletionRequested, setDeletionRequested] = useState(false);
  const [deletionLoading, setDeletionLoading] = useState(false);
  const [deletionError, setDeletionError] = useState<string | null>(null);

  async function persistAppearance(updates: {
    theme?: PortalModePreference;
    preferredLanguage?: string;
  }) {
    try {
      await portalApi.patch('/api/portal/settings/appearance', updates);
    } catch {
      // Non-blocking — local state already updated, server sync is best-effort.
    }
  }

  async function handleThemeChange(pref: PortalModePreference) {
    setPreference(pref);
    await persistAppearance({ theme: pref });
  }

  async function handleLanguageChange(lang: string) {
    setLanguage(lang);
    await persistAppearance({ preferredLanguage: lang });
  }

  async function handleNotifChange(key: keyof typeof notifs, value: boolean) {
    const next = { ...notifs, [key]: value };
    setNotifs(next);
    try {
      await portalApi.patch('/api/portal/settings/notifications', next);
    } catch {
      // Non-blocking.
    }
  }

  async function handleDeleteRequest() {
    setDeletionLoading(true);
    setDeletionError(null);
    try {
      await portalApi.post('/api/portal/account/delete-request');
      setDeletionRequested(true);
      setShowDeleteConfirm(false);
    } catch (err) {
      setDeletionError(err instanceof PortalApiError ? err.code : 'generic');
    } finally {
      setDeletionLoading(false);
    }
  }

  // Compute deletion date (30 days from now) for display.
  const deletionDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toLocaleDateString();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 640 }}>
      {/* ── Appearance ── */}
      <Section title={t('appearance')}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <Field label={t('theme')} htmlFor="theme-select">
            <div style={{ display: 'flex', gap: 8 }}>
              {(['light', 'dark', 'system'] as PortalModePreference[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleThemeChange(p)}
                  style={{
                    padding: '6px 16px',
                    borderRadius: 8,
                    border: '1.5px solid',
                    borderColor: preference === p ? 'var(--accent)' : 'var(--border)',
                    background: preference === p ? 'var(--accent-soft)' : 'var(--surface)',
                    color: preference === p ? 'var(--accent)' : 'var(--fg)',
                    cursor: 'pointer',
                    fontSize: 13,
                    fontWeight: 500,
                  }}
                >
                  {p === 'light'
                    ? t('themeLight')
                    : p === 'dark'
                    ? t('themeDark')
                    : t('themeSystem')}
                </button>
              ))}
            </div>
          </Field>

          <Field label={t('language')} htmlFor="language-select">
            <Select
              id="language-select"
              value={language}
              onChange={(e) => handleLanguageChange(e.target.value)}
            >
              {PORTAL_LOCALES.map((locale) => (
                <option key={locale} value={locale}>
                  {LOCALE_LABELS[locale] ?? locale}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Section>

      {/* ── Notifications ── */}
      <Section title={t('notifications')}>
        <ToggleRow
          id="notif-form-due"
          label={t('notifFormDue')}
          checked={notifs.formAssigned}
          onChange={(v) => handleNotifChange('formAssigned', v)}
        />
        <ToggleRow
          id="notif-messages"
          label={t('notifMessages')}
          checked={notifs.ticketReplied}
          onChange={(v) => handleNotifChange('ticketReplied', v)}
        />
        <ToggleRow
          id="notif-documents"
          label={t('notifDocuments')}
          checked={notifs.docApproved}
          onChange={(v) => handleNotifChange('docApproved', v)}
        />
        <ToggleRow
          id="notif-announcements"
          label="Announcements"
          checked={notifs.announcements}
          onChange={(v) => handleNotifChange('announcements', v)}
        />
      </Section>

      {/* ── Privacy & Data / Danger zone ── */}
      <Section title={t('privacy')}>
        {deletionRequested ? (
          <div
            style={{
              padding: 16,
              borderRadius: 10,
              background: 'var(--danger-soft)',
              border: '1px solid var(--danger)',
              color: 'var(--danger)',
              fontSize: 14,
            }}
          >
            {t('deletionRequested', { date: deletionDate })}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ fontSize: 14, color: 'var(--fg-muted)', lineHeight: 1.6 }}>
              {t('deletionWarning')}
            </p>
            {deletionError && (
              <p style={{ color: 'var(--danger)', fontSize: 13 }}>{deletionError}</p>
            )}
            <div>
              <Button
                variant="danger-soft"
                size="sm"
                onClick={() => setShowDeleteConfirm(true)}
              >
                {t('requestDeletion')}
              </Button>
            </div>
          </div>
        )}
      </Section>

      {/* ── Delete confirm modal ── */}
      {showDeleteConfirm && (
        <DeleteConfirmModal
          onClose={() => setShowDeleteConfirm(false)}
          onConfirm={handleDeleteRequest}
          loading={deletionLoading}
        />
      )}
    </div>
  );
}
