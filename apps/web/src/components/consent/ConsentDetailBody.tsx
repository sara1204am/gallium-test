'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getConsentAgreement,
  setConsentActive,
  upsertTranslation,
  listAcceptances,
  type ConsentAgreement,
  type ConsentAcceptance,
} from '@/lib/api/consent';
import { ApiError } from '@/lib/api/client';

type Tab = 'translations' | 'acceptances';

// ─── Props ────────────────────────────────────────────────────────────────────

export interface ConsentDetailBodyProps {
  id: string;
  /** Called after toggle-active or other mutating actions that should refresh the list. */
  onClose?: () => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Chrome-agnostic consent agreement management body.
 * Tabs: translations (upsert) + acceptances (read-only list).
 * Used by both the `@modal` interceptor and the full-page fallback.
 *
 */
export function ConsentDetailBody({ id, onClose }: ConsentDetailBodyProps) {
  const t = useTranslations('admin.consent');
  const tCommon = useTranslations('common');
  const qc = useQueryClient();

  const [tab, setTab] = useState<Tab>('translations');
  const [error, setError] = useState<string | null>(null);

  const agreementQuery = useQuery({
    queryKey: ['consent', id],
    queryFn: () => getConsentAgreement(id),
  });
  const agreement = agreementQuery.data ?? null;

  const toggleMutation = useMutation({
    mutationFn: (isActive: boolean) => setConsentActive(id, isActive),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['consent', id] });
    },
    onError: (e) => {
      setError(e instanceof ApiError ? `Error: ${e.code}` : 'Failed.');
    },
  });

  if (agreementQuery.isLoading) return <p style={S.muted}>{t('loading')}</p>;
  if (!agreement || agreementQuery.isError) {
    return <p style={S.errorBox}>{t('notFound')}</p>;
  }

  const TAB_LABELS: Record<Tab, string> = {
    translations: t('tabs.translations'),
    acceptances: t('tabs.acceptances'),
  };

  return (
    <div style={S.wrap}>
      {/* Header meta */}
      <div style={S.metaRow}>
        <span style={{ ...S.badge, ...(agreement.isActive ? S.activeBadge : S.inactiveBadge) }}>
          {agreement.isActive ? t('status.active') : t('status.inactive')}
        </span>
        <span style={S.metaText}>{t('acceptances', { count: agreement._count.acceptances })}</span>
        <span style={S.metaText}>{t('createdOn', { date: new Date(agreement.createdAt).toLocaleDateString() })}</span>
        <span style={{ flex: 1 }} />
        <button
          type="button"
          style={{ ...S.toggleBtn, ...(agreement.isActive ? S.deactivateBtn : S.activateBtn) }}
          disabled={toggleMutation.isPending}
          onClick={() => toggleMutation.mutate(!agreement.isActive)}
        >
          {agreement.isActive ? t('deactivate') : t('activate')}
        </button>
      </div>

      {error && <div style={S.errorBox}>{error}</div>}

      {/* Tabs */}
      <div style={S.tabs}>
        {(['translations', 'acceptances'] as Tab[]).map((key) => (
          <button
            key={key}
            type="button"
            style={{ ...S.tab, ...(tab === key ? S.tabActive : {}) }}
            onClick={() => setTab(key)}
          >
            {TAB_LABELS[key]}
          </button>
        ))}
      </div>

      {tab === 'translations' && (
        <TranslationsTab
          agreement={agreement}
          onSaved={() => void qc.invalidateQueries({ queryKey: ['consent', id] })}
        />
      )}
      {tab === 'acceptances' && <AcceptancesTab agreementId={id} />}
    </div>
  );
}

// ─── Translations Tab ─────────────────────────────────────────────────────────

function TranslationsTab({ agreement, onSaved }: { agreement: ConsentAgreement; onSaved: () => void }) {
  const t = useTranslations('admin.consent');
  const [lang, setLang] = useState('en');
  const [defaultLang, setDefaultLang] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');

  const saveMutation = useMutation({
    mutationFn: () => upsertTranslation(agreement.id, { lang, defaultLang, title, content }),
    onSuccess: () => { setTitle(''); setContent(''); onSaved(); },
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    saveMutation.mutate();
  }

  const error = saveMutation.isError
    ? saveMutation.error instanceof ApiError
      ? `Error: ${saveMutation.error.code}`
      : 'Failed.'
    : null;

  return (
    <div style={S.tabContent}>
      <div style={S.listSection}>
        <h3 style={S.sectionTitle}>{t('translationsTab.existing')}</h3>
        {agreement.translations.length === 0 && <p style={S.muted}>{t('translationsTab.noTranslations')}</p>}
        {agreement.translations.map((tr) => (
          <div key={tr.id} style={S.translationCard}>
            <div style={S.translationHeader}>
              <code style={S.code}>{tr.lang}</code>
              {tr.defaultLang && (
                <span style={{ ...S.badge, ...S.defaultBadge, marginLeft: 8 }}>
                  {t('translationsTab.default')}
                </span>
              )}
            </div>
            <p style={S.translationTitle}>{tr.title}</p>
            <p style={S.translationPreview}>{tr.content.slice(0, 160)}{tr.content.length > 160 ? '…' : ''}</p>
          </div>
        ))}
      </div>

      <form onSubmit={onSubmit} style={S.addForm}>
        <h3 style={S.sectionTitle}>{t('translationsTab.addUpdate')}</h3>
        {error && <div style={S.errorBox}>{error}</div>}
        <div style={S.row2}>
          <label style={S.field}>
            <span style={S.fieldLabel}>{t('translationsTab.languageCode')}</span>
            <input
              style={S.input}
              value={lang}
              onChange={(e) => setLang(e.target.value)}
              required
              maxLength={10}
              placeholder={t('translationsTab.languagePlaceholder')}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, paddingTop: 20 }}>
            <input type="checkbox" checked={defaultLang} onChange={(e) => setDefaultLang(e.target.checked)} />
            {t('translationsTab.defaultLanguage')}
          </label>
        </div>
        <label style={S.field}>
          <span style={S.fieldLabel}>{t('translationsTab.titleField')}</span>
          <input style={S.input} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} />
        </label>
        <label style={S.field}>
          <span style={S.fieldLabel}>{t('translationsTab.contentField')}</span>
          <textarea
            style={{ ...S.input, minHeight: 120, resize: 'vertical' }}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
          />
        </label>
        <div style={S.actions}>
          <button type="submit" style={S.primary} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? t('translationsTab.saving') : t('translationsTab.saveTranslation')}
          </button>
        </div>
      </form>
    </div>
  );
}

// ─── Acceptances Tab ──────────────────────────────────────────────────────────

function AcceptancesTab({ agreementId }: { agreementId: string }) {
  const t = useTranslations('admin.consent');

  const acceptancesQuery = useQuery({
    queryKey: ['consent-acceptances', agreementId],
    queryFn: () => listAcceptances(agreementId, { limit: 50 }),
  });
  const rows = acceptancesQuery.data?.rows ?? [];

  if (acceptancesQuery.isLoading) return <p style={S.muted}>{t('acceptancesTab.loading')}</p>;
  if (acceptancesQuery.isError) return <div style={S.errorBox}>Failed to load.</div>;
  if (rows.length === 0) return <p style={S.muted}>{t('acceptancesTab.noAcceptances')}</p>;

  return (
    <table style={S.table}>
      <thead>
        <tr>
          <th style={S.th}>{t('acceptancesTab.columns.subjectId')}</th>
          <th style={S.th}>{t('acceptancesTab.columns.model')}</th>
          <th style={S.th}>{t('acceptancesTab.columns.language')}</th>
          <th style={S.th}>{t('acceptancesTab.columns.acceptedAt')}</th>
          <th style={S.th}>{t('acceptancesTab.columns.ip')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} style={S.tr}>
            <td style={S.td}><code style={S.code}>{r.subjectId}</code></td>
            <td style={S.td}>{r.model}</td>
            <td style={S.td}><code style={S.code}>{r.translationId.slice(0, 8)}</code></td>
            <td style={S.td}>{new Date(r.acceptedAt).toLocaleString()}</td>
            <td style={S.td}>{r.ip ?? '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const S: Record<string, React.CSSProperties> = {
  wrap:             { display: 'flex', flexDirection: 'column', gap: 16 },
  metaRow:          { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  badge:            { display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 12, fontWeight: 500 },
  activeBadge:      { background: '#d1fae5', color: '#065f46' },
  inactiveBadge:    { background: '#f1f5f9', color: '#64748b' },
  defaultBadge:     { background: '#dbeafe', color: '#1e40af' },
  metaText:         { color: 'var(--color-muted)', fontSize: 13 },
  toggleBtn:        { border: 'none', borderRadius: 'var(--radius)', padding: '6px 12px', fontSize: 13, fontWeight: 500, cursor: 'pointer' },
  activateBtn:      { background: '#d1fae5', color: '#065f46' },
  deactivateBtn:    { background: '#fee2e2', color: '#991b1b' },
  errorBox:         { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  muted:            { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  tabs:             { display: 'flex', borderBottom: '1px solid var(--color-border)' },
  tab:              { background: 'none', border: 'none', borderBottom: '2px solid transparent', padding: '8px 16px', fontSize: 14, cursor: 'pointer', color: 'var(--color-muted)' },
  tabActive:        { borderBottomColor: 'var(--color-primary)', color: 'var(--color-fg)', fontWeight: 500 },
  tabContent:       { display: 'flex', flexDirection: 'column', gap: 20 },
  listSection:      { display: 'flex', flexDirection: 'column', gap: 10 },
  sectionTitle:     { margin: '0 0 10px', fontSize: 14, fontWeight: 600 },
  translationCard:  { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '10px 14px' },
  translationHeader: { display: 'flex', alignItems: 'center', marginBottom: 4 },
  translationTitle: { margin: '4px 0 2px', fontWeight: 600, fontSize: 14 },
  translationPreview: { margin: 0, fontSize: 13, color: 'var(--color-muted)', lineHeight: 1.5 },
  addForm:          { display: 'flex', flexDirection: 'column', gap: 12, border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '16px 20px' },
  row2:             { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 },
  field:            { display: 'flex', flexDirection: 'column', gap: 4 },
  fieldLabel:       { fontSize: 13, color: 'var(--color-muted)' },
  input:            { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 10px', fontSize: 14, width: '100%', boxSizing: 'border-box' },
  actions:          { display: 'flex', justifyContent: 'flex-end' },
  primary:          { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  code:             { fontFamily: 'monospace', background: 'var(--color-surface, #f8fafc)', border: '1px solid var(--color-border)', borderRadius: 4, padding: '2px 6px', fontSize: 12 },
  table:            { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
  th:               { textAlign: 'left', padding: '8px 10px', borderBottom: '2px solid var(--color-border)', color: 'var(--color-muted)', fontWeight: 500, fontSize: 13 },
  tr:               { borderBottom: '1px solid var(--color-border)' },
  td:               { padding: '10px', verticalAlign: 'middle' },
};
