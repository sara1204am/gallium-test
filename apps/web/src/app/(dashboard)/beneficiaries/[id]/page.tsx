// Beneficiary detail page — read-only profile (SD-1: detail vs edit split).
//
// Editing now lives at `beneficiaries/[id]/edit` (modal-intercepted; this page
// links to it). This page shows the profile, documents, history and AI summary
// read-only.
'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  getBeneficiary,
  restoreBeneficiary,
  type BeneficiaryRow,
} from '@/lib/api/beneficiary';
import { listDocuments, getDownload, type DmsListItem } from '@/lib/api/dms';
import { ApiError } from '@/lib/api/client';
import { trackRecentItem } from '@/hooks/useRecentItems';
import { PortalAccountTab } from './PortalAccountTab';
import { PortalActivityTab } from './PortalActivityTab';

interface EntityAuditEntry {
  id: string;
  model: string;
  entityId: string;
  operation: string;
  userId: string | null;
  diffJson: unknown;
  createdAt: string;
}

async function fetchExplanation(row: BeneficiaryRow): Promise<string> {
  const csrf = typeof document !== 'undefined'
    ? document.cookie.split(';').map((c) => c.trim()).find((c) => c.startsWith('ga10_csrf='))?.split('=')[1]
    : undefined;
  const res = await fetch('/api/ai/explain', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(csrf ? { 'x-csrf-token': decodeURIComponent(csrf) } : {}),
    },
    body: JSON.stringify({
      entityType: 'beneficiary',
      fields: {
        firstName: row.firstName,
        lastName: row.lastName,
        status: row.status,
        genderCt: row.genderCt,
        gradeLevel: row.gradeLevel,
        cityCt: row.cityCt,
        teacherCt: row.teacherCt,
        office: row.office?.name,
        createdAt: row.createdAt,
      },
    }),
  });
  if (!res.ok) throw new Error(`explain: ${res.status}`);
  const data = await res.json() as { explanation: string };
  return data.explanation;
}

type ActiveTab = 'profile' | 'portal-account' | 'portal-activity';

export default function BeneficiaryDetailPage() {
  const { id } = useParams<{ id: string }>();
  const t = useTranslations('dashboardPages');
  const tPortal = useTranslations('beneficiaries.portalAccount');

  const [activeTab, setActiveTab] = useState<ActiveTab>('profile');

  const [row, setRow] = useState<BeneficiaryRow | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [docs, setDocs] = useState<DmsListItem[]>([]);
  const [docsLoading, setDocsLoading] = useState(false);

  const [aiExplanation, setAiExplanation] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [restoring, setRestoring] = useState(false);

  const [history, setHistory] = useState<EntityAuditEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const loadHistory = useCallback(() => {
    setHistoryLoading(true);
    fetch(`/api/beneficiaries/${id}/history?limit=20`, { credentials: 'include' })
      .then((r) => r.json() as Promise<{ rows: EntityAuditEntry[] }>)
      .then((d) => setHistory(d.rows ?? []))
      .catch(() => {})
      .finally(() => setHistoryLoading(false));
  }, [id]);

  const loadDocs = useCallback(() => {
    setDocsLoading(true);
    listDocuments({ model: 'beneficiary', modelId: id, limit: 50 })
      .then((r) => setDocs(r.items))
      .catch(() => {})
      .finally(() => setDocsLoading(false));
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    getBeneficiary(id, { includeDeleted: true })
      .then((r) => {
        if (cancelled) return;
        setRow(r);
        trackRecentItem({ href: `/beneficiaries/${id}`, label: [r.firstName, r.lastName].filter(Boolean).join(' ') || r.id, module: 'beneficiary' });
        loadDocs();
      })
      .catch((e) => {
        if (!cancelled) {
          const raw = formatError(e);
          if (raw === 'not_found') setLoadError(t('beneficiaries.detail.errorNotFound'));
          else if (raw.startsWith('api_error:')) setLoadError(t('beneficiaries.detail.errorApi', { detail: raw.replace('api_error:', '') }));
          else setLoadError(raw);
        }
      });
    return () => { cancelled = true; };
  }, [id, loadDocs, t]);

  async function onRestore() {
    setRestoring(true);
    try {
      await restoreBeneficiary(id);
      const refreshed = await getBeneficiary(id, { includeDeleted: false });
      setRow(refreshed);
    } catch {
      /* keep the deleted banner; restore failed */
    } finally {
      setRestoring(false);
    }
  }

  if (loadError) {
    return (
      <main style={styles.page}>
        <div style={styles.error}>{loadError}</div>
        <Link href="/beneficiaries" style={styles.back}>{t('beneficiaries.detail.backLink')}</Link>
      </main>
    );
  }

  if (!row) {
    return <main style={styles.page}><p style={styles.muted}>{t('beneficiaries.detail.loading')}</p></main>;
  }

  const displayName = [row.firstName, row.lastName].filter(Boolean).join(' ') || row.username || row.id;

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <p style={styles.crumb}>
          <Link href="/">Gallium</Link> /{' '}
          <Link href="/beneficiaries">{t('beneficiaries.title')}</Link> / {displayName}
        </p>
        <div style={styles.titleRow}>
          <h1 style={styles.title}>{displayName}</h1>
          <span style={{
            display: 'inline-block',
            padding: '3px 10px',
            borderRadius: 12,
            fontSize: 13,
            fontWeight: 500,
            background: row.status === 'active' ? '#dcfce7' : '#f3f4f6',
            color: row.status === 'active' ? '#166534' : '#6b7280',
          }}>
            {row.status ?? 'active'}
          </span>
          <div style={{ flex: 1 }} />
          {!row.softDelete && (
            <Link href={`/beneficiaries/${id}/edit`} style={styles.editLink}>{t('beneficiaries.detail.editLink')}</Link>
          )}
        </div>
        {row.office && (
          <p style={styles.sub}>{t('beneficiaries.detail.officeLabel')}: {row.office.name} ({row.office.code})</p>
        )}
      </header>

      {row.softDelete && (
        <div style={styles.deletedBanner}>
          <span>{t('beneficiaries.detail.deletedBanner')}</span>
          <button type="button" onClick={onRestore} style={styles.restoreBtn} disabled={restoring}>
            {restoring ? t('beneficiaries.detail.restoring') : t('beneficiaries.detail.restore')}
          </button>
        </div>
      )}

      {/* Tab navigation */}
      <nav style={styles.tabNav} aria-label="Beneficiary detail tabs">
        {(['profile', 'portal-account', 'portal-activity'] as ActiveTab[]).map((tab) => {
          const labels: Record<ActiveTab, string> = {
            'profile': 'Profile',
            'portal-account': tPortal('tab'),
            'portal-activity': tPortal('activityTab'),
          };
          return (
            <button
              key={tab}
              type="button"
              style={{
                ...styles.tabBtn,
                ...(activeTab === tab ? styles.tabBtnActive : {}),
              }}
              onClick={() => setActiveTab(tab)}
              aria-current={activeTab === tab ? 'page' : undefined}
            >
              {labels[tab]}
            </button>
          );
        })}
      </nav>

      {/* Portal Account tab */}
      {activeTab === 'portal-account' && (
        <PortalAccountTab beneficiaryId={id} />
      )}

      {/* Portal Activity tab */}
      {activeTab === 'portal-activity' && (
        <PortalActivityTab beneficiaryId={id} />
      )}

      {/* Profile tab content (all existing sections) */}
      {activeTab === 'profile' && <>

      <section style={styles.detailSection}>
        <dl style={styles.detailGrid}>
          <DetailRow label={t('beneficiaries.detail.fieldFirstName')} value={row.firstName} />
          <DetailRow label={t('beneficiaries.detail.fieldLastName')} value={row.lastName} />
          <DetailRow label={t('beneficiaries.detail.fieldEmail')} value={row.email} />
          <DetailRow label={t('beneficiaries.detail.fieldUsername')} value={row.username} />
          <DetailRow label={t('beneficiaries.detail.fieldGender')} value={row.genderCt} />
          <DetailRow label={t('beneficiaries.detail.fieldGradeLevel')} value={row.gradeLevel} />
          <DetailRow label={t('beneficiaries.detail.fieldCity')} value={row.cityCt} />
          <DetailRow label={t('beneficiaries.detail.fieldTeacher')} value={row.teacherCt} />
          <DetailRow label={t('beneficiaries.detail.fieldBirthDate')} value={row.birthDate ? row.birthDate.slice(0, 10) : null} />
          <DetailRow label={t('beneficiaries.detail.fieldOfficeId')} value={row.officeId} />
        </dl>
      </section>

      <section style={styles.docsSection}>
        <h2 style={styles.docsTitle}>{t('beneficiaries.detail.docsTitle')}</h2>
        {docsLoading ? (
          <p style={styles.muted}>{t('beneficiaries.detail.docsLoading')}</p>
        ) : docs.length > 0 ? (
          <ul style={styles.docsList}>
            {docs.map((doc) => (
              <li key={doc.id} style={styles.docItem}>
                <span style={styles.docName}>{doc.name}</span>
                <span style={styles.docMeta}>{doc.fileName} · {formatBytes(doc.fileSize ?? 0)}</span>
                <button
                  type="button"
                  style={styles.docDownload}
                  onClick={async () => {
                    try {
                      const info = await getDownload(doc.id);
                      window.open(info.url, '_blank');
                    } catch { /* noop */ }
                  }}
                >
                  {t('beneficiaries.detail.docsDownload')}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p style={styles.muted}>{t('beneficiaries.detail.docsEmpty')}</p>
        )}
      </section>

      <section style={styles.historySection}>
        <div style={styles.aiHeader}>
          <h2 style={styles.docsTitle}>{t('beneficiaries.detail.historyTitle')}</h2>
          <button type="button" style={styles.aiBtn} onClick={loadHistory} disabled={historyLoading}>
            {historyLoading ? t('beneficiaries.detail.historyLoading') : history.length === 0 ? t('beneficiaries.detail.historyLoad') : t('beneficiaries.detail.historyRefresh')}
          </button>
        </div>
        {history.length > 0 && (
          <ol style={styles.historyList}>
            {history.map((entry) => (
              <li key={entry.id} style={styles.historyItem}>
                <span style={{ ...styles.historyOp, ...(entry.operation === 'delete' ? { background: '#fef2f2', color: '#b91c1c' } : entry.operation === 'create' ? { background: '#dcfce7', color: '#166534' } : {}) }}>
                  {entry.operation}
                </span>
                <span style={styles.historyMeta}>
                  {entry.userId ? <code style={{ fontSize: 11 }}>{entry.userId.slice(0, 8)}…</code> : <em>system</em>}
                  {' · '}
                  {new Date(entry.createdAt).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section style={styles.aiSection}>
        <div style={styles.aiHeader}>
          <h2 style={styles.docsTitle}>{t('beneficiaries.detail.aiTitle')}</h2>
          {!aiExplanation && (
            <button
              type="button"
              style={styles.aiBtn}
              disabled={aiLoading}
              onClick={async () => {
                setAiLoading(true);
                setAiError(null);
                try {
                  const text = await fetchExplanation(row);
                  setAiExplanation(text);
                } catch {
                  setAiError(t('beneficiaries.detail.aiError'));
                } finally {
                  setAiLoading(false);
                }
              }}
            >
              {aiLoading ? t('beneficiaries.detail.aiThinking') : t('beneficiaries.detail.aiExplain')}
            </button>
          )}
          {aiExplanation && (
            <button
              type="button"
              style={{ ...styles.aiBtn, background: 'transparent', color: 'var(--color-muted)', border: '1px solid var(--color-border)' }}
              onClick={() => setAiExplanation(null)}
            >
              {t('beneficiaries.detail.aiClear')}
            </button>
          )}
        </div>
        {aiError && <p style={styles.error}>{aiError}</p>}
        {aiExplanation && <p style={styles.aiText}>{aiExplanation}</p>}
      </section>

      </>}
    </main>
  );
}

function DetailRow({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div style={styles.detailItem}>
      <dt style={styles.detailLabel}>{label}</dt>
      <dd style={styles.detailValue}>{value || <span style={styles.muted}>—</span>}</dd>
    </div>
  );
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// formatError is called before the component renders, so we cannot use useTranslations here.
// Translated error strings are set after load via t() in the effect catch block.
// These fallback strings are intentionally left in English as they are debug-level messages.
function formatError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 404) return 'not_found';
    return `api_error:${e.code}:${e.status}`;
  }
  return e instanceof Error ? e.message : 'unknown';
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 720, margin: '0 auto', padding: '24px 24px 64px' },
  tabNav: { display: 'flex', gap: 0, borderBottom: '1px solid var(--color-border)', marginBottom: 24, marginTop: 8 },
  tabBtn: { background: 'none', border: 'none', borderBottom: '2px solid transparent', padding: '8px 16px', fontSize: 14, fontWeight: 500, cursor: 'pointer', color: 'var(--color-muted)', transition: 'color 0.15s, border-color 0.15s' },
  tabBtnActive: { color: 'var(--color-primary)', borderBottom: '2px solid var(--color-primary)' },
  header: { paddingBottom: 16, borderBottom: '1px solid var(--color-border)', marginBottom: 24 },
  crumb: { margin: 0, color: 'var(--color-muted)', fontSize: 13 },
  titleRow: { display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  sub: { margin: '4px 0 0', fontSize: 13, color: 'var(--color-muted)' },
  editLink: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', borderRadius: 'var(--radius)', padding: '7px 14px', fontSize: 14, fontWeight: 500, textDecoration: 'none' },
  detailSection: { marginBottom: 8 },
  detailGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, margin: 0 },
  detailItem: { display: 'flex', flexDirection: 'column', gap: 2 },
  detailLabel: { fontSize: 12, color: 'var(--color-muted)' },
  detailValue: { margin: 0, fontSize: 14 },
  error: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  back: { color: 'var(--color-primary)', textDecoration: 'none', fontSize: 14 },
  deletedBanner: { display: 'flex', alignItems: 'center', gap: 12, background: '#fef9c3', border: '1px solid #fde047', borderRadius: 'var(--radius)', padding: '10px 14px', fontSize: 13, color: '#713f12', marginBottom: 16 },
  restoreBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '5px 12px', fontSize: 13, cursor: 'pointer', marginLeft: 'auto' },
  docsSection: { marginTop: 32, display: 'flex', flexDirection: 'column', gap: 16 },
  docsTitle: { margin: 0, fontSize: 17, fontWeight: 600 },
  docsList: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  docItem: { display: 'flex', alignItems: 'center', gap: 10, border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '10px 14px' },
  docName: { fontWeight: 500, fontSize: 14, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  docMeta: { fontSize: 12, color: 'var(--color-muted)', flexShrink: 0 },
  docDownload: { background: 'none', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '3px 10px', fontSize: 12, cursor: 'pointer', flexShrink: 0 },
  historySection: { marginTop: 32, display: 'flex', flexDirection: 'column', gap: 12 },
  historyList: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 },
  historyItem: { display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)' },
  historyOp: { fontFamily: 'monospace', fontSize: 11, fontWeight: 600, padding: '1px 6px', borderRadius: 3, background: '#eff6ff', color: '#1d4ed8', flexShrink: 0 },
  historyMeta: { color: 'var(--color-muted)', fontSize: 12 },
  aiSection: { marginTop: 32, display: 'flex', flexDirection: 'column', gap: 12 },
  aiHeader: { display: 'flex', alignItems: 'center', gap: 12 },
  aiBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '5px 14px', fontSize: 13, fontWeight: 500, cursor: 'pointer' },
  aiText: { margin: 0, fontSize: 14, color: 'var(--color-fg)', lineHeight: 1.6, background: '#f8fafc', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '12px 16px' },
};
