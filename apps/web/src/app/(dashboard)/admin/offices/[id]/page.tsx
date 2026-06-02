// Office detail page — read-only (SD-1: detail vs edit split).
//
// Editing now lives at `offices/[id]/edit` (modal-intercepted; this page links
// to it). This page shows the office detail + history read-only, plus the rich
// hero (badges, parent link), Statistics, Operating Hours, Sub-offices, and the
// soft-deleted Restore flow. Spec §10.
'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  getOffice,
  getOfficeTree,
  restoreOffice,
  type OfficeRow,
  type OfficeNode,
} from '@/lib/api/office';
import { ApiError } from '@/lib/api/client';
import { trackRecentItem } from '@/hooks/useRecentItems';
import { StatusBadge, TypeBadge, CodeBadge } from '@/components/offices/badges';
import { HoursDisplay } from '@/components/offices/HoursDisplay';
import { OFFICE_TYPE_LABELS } from '@/components/offices/office-types';
import { OfficeStats } from '@/components/offices/OfficeStats';
import { useToast } from '@/context/ToastContext';

interface EntityAuditEntry {
  id: string; operation: string; userId: string | null; createdAt: string;
}

/** Locate a node and its parent within the office tree by id. */
function findNodeAndParent(
  nodes: OfficeNode[],
  id: string,
  parent: OfficeNode | null = null,
): { node: OfficeNode | null; parent: OfficeNode | null } {
  for (const n of nodes) {
    if (n.id === id) return { node: n, parent };
    const found = findNodeAndParent(n.children, id, n);
    if (found.node) return found;
  }
  return { node: null, parent: null };
}

export default function OfficeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations('dashboardPages');

  const [row, setRow] = useState<OfficeRow | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [children, setChildren] = useState<OfficeNode[]>([]);
  const [parent, setParent] = useState<OfficeNode | null>(null);
  const [history, setHistory] = useState<EntityAuditEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const loadHistory = useCallback(() => {
    setHistoryLoading(true);
    fetch(`/api/admin/offices/${id}/history?limit=20`, { credentials: 'include' })
      .then((r) => r.json() as Promise<{ rows: EntityAuditEntry[] }>)
      .then((d) => setHistory(d.rows ?? []))
      .catch(() => {})
      .finally(() => setHistoryLoading(false));
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    getOffice(id)
      .then((r) => {
        if (cancelled) return;
        setRow(r);
        trackRecentItem({ href: `/admin/offices/${id}`, label: r.name ?? r.code, module: 'office' });
      })
      .catch((e) => {
        if (!cancelled) {
          if (e instanceof ApiError) {
            if (e.status === 404) setLoadError(t('offices.detail.errorNotFound'));
            else if (e.status === 403) setLoadError(t('offices.detail.errorForbidden'));
            else setLoadError(t('offices.errors.generic'));
          } else {
            setLoadError(e instanceof Error ? e.message : t('offices.errors.unknown'));
          }
        }
      });
    return () => { cancelled = true; };
  }, [id, t]);

  // Resolve sub-offices + parent from the tree (children aren't on the row).
  useEffect(() => {
    let cancelled = false;
    getOfficeTree()
      .then((tree) => {
        if (cancelled) return;
        const { node, parent: p } = findNodeAndParent(tree, id);
        setChildren((node?.children ?? []).filter((c) => !c.softDelete));
        setParent(p);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [id]);

  const handleRestore = useCallback(() => {
    setRestoring(true);
    restoreOffice(id)
      .then(() => {
        toast.success(t('offices.detail.restoredTitle'), t('offices.detail.restored'));
        router.push('/admin/offices');
      })
      .catch((e) => {
        setRestoring(false);
        toast.error(
          e instanceof ApiError ? t('offices.errors.generic') : t('offices.errors.unknown'),
        );
      });
  }, [id, router, t, toast]);

  if (loadError) {
    return (
      <main style={styles.page}>
        <div style={styles.error}>{loadError}</div>
        <Link href="/admin/offices" style={styles.back}>{t('offices.detail.backLink')}</Link>
      </main>
    );
  }
  if (!row) return <main style={styles.page}><p style={styles.muted}>{t('offices.detail.loading')}</p></main>;

  const displayName = row.name ?? row.code;
  const isDeleted = row.softDelete;
  const parentName = parent ? (parent.name ?? parent.code) : null;

  return (
    <main style={styles.page}>
      <p style={styles.crumb}>
        <Link href="/">Gallium</Link> /{' '}
        <Link href="/admin/offices">{t('offices.title')}</Link> / {displayName}
      </p>

      {/* ── Hero ── */}
      <header style={styles.hero}>
        <div style={styles.heroLeft}>
          {row.icon && (
            <div style={styles.iconWrap}>
              <span style={{ fontSize: 36, lineHeight: 1 }}>{row.icon}</span>
            </div>
          )}
          <div>
            <h1 style={styles.title}>{displayName}</h1>
            <div style={styles.badges}>
              <StatusBadge status={row.status} deleted={isDeleted} />
              {row.typeId && <TypeBadge typeId={row.typeId} />}
              <CodeBadge code={row.code} />
            </div>
          </div>
        </div>
        <div style={styles.heroBtns}>
          {isDeleted ? (
            <button
              type="button"
              style={styles.restoreBtn}
              onClick={handleRestore}
              disabled={restoring}
            >
              {restoring ? t('offices.detail.restoring') : t('offices.detail.restore')}
            </button>
          ) : (
            <Link href={`/admin/offices/${id}/edit`} style={styles.editLink}>
              {t('offices.detail.editLink')}
            </Link>
          )}
          <Link href="/admin/offices" style={styles.backBtn}>{t('offices.detail.backBtn')}</Link>
        </div>
      </header>

      {/* ── Parent link ── */}
      {row.officeDependencyId && (
        <p style={styles.parentRow}>
          {t('offices.detail.parent')}:{' '}
          <Link href={`/admin/offices/${row.officeDependencyId}`} style={styles.parentLink}>
            {parentName ?? row.officeDependencyId}
          </Link>
        </p>
      )}

      {/* ── 2-col: General Info + Statistics ── */}
      <div style={styles.grid2}>
        <section style={styles.card}>
          <h2 style={styles.sectionTitle}>{t('offices.detail.generalInfo')}</h2>
          <dl style={styles.detailGrid}>
            <DetailRow label={t('offices.detail.fieldCode')} value={row.code} />
            <DetailRow label={t('offices.detail.fieldName')} value={row.name} />
            <DetailRow
              label={t('offices.detail.fieldType')}
              value={row.typeId ? OFFICE_TYPE_LABELS[row.typeId] : null}
            />
            <DetailRow label={t('offices.detail.fieldIcon')} value={row.icon} />
            <DetailRow label={t('offices.detail.fieldCountry')} value={row.countryCt} />
            <DetailRow label={t('offices.detail.fieldRegion')} value={row.regionCt} />
            <DetailRow label={t('offices.detail.fieldCity')} value={row.cityCt} />
            <DetailRow label={t('offices.detail.fieldGps')} value={row.gpsCoordinates} />
            <DetailRow label={t('offices.detail.fieldPhone')} value={row.phone} />
            <DetailRow label={t('offices.detail.fieldAddress')} value={row.address} wide />
            <DetailRow label={t('offices.detail.fieldNotes')} value={row.notes} wide />
          </dl>
        </section>

        <div style={styles.rightCol}>
          <section style={styles.card}>
            <h2 style={styles.sectionTitle}>{t('offices.detail.statisticsTitle')}</h2>
            <OfficeStats officeId={id} />
          </section>

          {children.length > 0 && (
            <section style={styles.card}>
              <h2 style={styles.sectionTitle}>
                {t('offices.detail.subOffices')} ({children.length})
              </h2>
              <div style={styles.childList}>
                {children.slice(0, 6).map((child) => (
                  <div key={child.id} style={styles.childRow}>
                    {child.icon && <span style={{ fontSize: 15 }}>{child.icon}</span>}
                    <span style={styles.childName}>{child.name ?? child.code}</span>
                    {child.typeId && <TypeBadge typeId={child.typeId} small />}
                  </div>
                ))}
                {children.length > 6 && (
                  <div style={styles.childMore}>
                    {t('offices.detail.subOfficesMore', { count: children.length - 6 })}
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* ── Operating Hours ── */}
      {Array.isArray(row.hours) && row.hours.length > 0 && (
        <section style={{ ...styles.card, marginTop: 16 }}>
          <h2 style={styles.sectionTitle}>{t('offices.detail.operatingHours')}</h2>
          <HoursDisplay hours={row.hours} />
        </section>
      )}

      {/* ── Audit History ── */}
      <section style={styles.historySection}>
        <div style={styles.aiHeader}>
          <h2 style={styles.sectionTitle}>{t('offices.detail.historyTitle')}</h2>
          <button type="button" style={styles.loadBtn} onClick={loadHistory} disabled={historyLoading}>
            {historyLoading ? t('offices.detail.historyLoading') : history.length === 0 ? t('offices.detail.historyLoad') : t('offices.detail.historyRefresh')}
          </button>
        </div>
        {history.length > 0 && (
          <ol style={styles.historyList}>
            {history.map((entry) => (
              <li key={entry.id} style={styles.historyItem}>
                <span style={{
                  ...styles.historyOp,
                  ...(entry.operation === 'delete' ? { background: '#fef2f2', color: '#b91c1c' }
                    : entry.operation === 'create' ? { background: '#dcfce7', color: '#166534' }
                    : {}),
                }}>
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
    </main>
  );
}

function DetailRow({ label, value, wide }: { label: string; value: string | null | undefined; wide?: boolean }) {
  return (
    <div style={{ ...styles.detailItem, ...(wide ? { gridColumn: '1 / -1' } : {}) }}>
      <dt style={styles.detailLabel}>{label}</dt>
      <dd style={styles.detailValue}>{value || <span style={styles.muted}>—</span>}</dd>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: { maxWidth: 900, margin: '0 auto', padding: '24px 24px 64px' },
  crumb: { margin: '0 0 16px', color: 'var(--color-muted)', fontSize: 13 },
  hero: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, paddingBottom: 16 },
  heroLeft: { display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 },
  iconWrap: { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 52, height: 52, borderRadius: 10, background: '#f8fafc', border: '1px solid #f1f5f9', flexShrink: 0 },
  title: { margin: 0, fontSize: 22, fontWeight: 600 },
  badges: { display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'wrap' },
  heroBtns: { display: 'flex', gap: 8, flexShrink: 0 },
  editLink: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', borderRadius: 'var(--radius)', padding: '7px 14px', fontSize: 14, fontWeight: 500, textDecoration: 'none' },
  restoreBtn: { background: '#16a34a', color: '#fff', border: 'none', borderRadius: 'var(--radius)', padding: '7px 14px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  backBtn: { background: 'transparent', color: 'var(--color-fg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '7px 14px', fontSize: 14, fontWeight: 500, textDecoration: 'none' },
  parentRow: { margin: '0 0 16px', fontSize: 13, color: 'var(--color-muted)' },
  parentLink: { color: '#2563eb', textDecoration: 'none', fontWeight: 500 },
  grid2: { display: 'grid', gridTemplateColumns: '1.2fr .8fr', gap: 16, alignItems: 'start' },
  rightCol: { display: 'flex', flexDirection: 'column', gap: 16 },
  card: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: 16 },
  sectionTitle: { margin: '0 0 12px', fontSize: 14, fontWeight: 600 },
  detailGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, margin: 0 },
  detailItem: { display: 'flex', flexDirection: 'column', gap: 2 },
  detailLabel: { fontSize: 12, color: 'var(--color-muted)' },
  detailValue: { margin: 0, fontSize: 14, whiteSpace: 'pre-wrap' },
  childList: { display: 'flex', flexDirection: 'column', gap: 6 },
  childRow: { display: 'flex', alignItems: 'center', gap: 8, padding: '6px 8px', background: '#f8fafc', borderRadius: 7, fontSize: 13 },
  childName: { flex: 1, fontWeight: 500, color: '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  childMore: { fontSize: 12, color: '#94a3b8', textAlign: 'center', paddingTop: 4 },
  error: { color: 'var(--color-danger, #dc2626)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px' },
  muted: { color: 'var(--color-muted)', fontSize: 14 },
  back: { color: 'var(--color-primary)', textDecoration: 'none', fontSize: 14 },
  historySection: { paddingTop: 16, borderTop: '1px solid var(--color-border)', marginTop: 24 },
  aiHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  loadBtn: { fontSize: 12, padding: '4px 10px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', background: 'transparent', cursor: 'pointer' },
  historyList: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 },
  historyItem: { display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 },
  historyOp: { display: 'inline-block', padding: '2px 8px', borderRadius: 10, fontSize: 11, fontWeight: 600, background: '#f3f4f6', color: '#374151', minWidth: 64, textAlign: 'center' },
  historyMeta: { color: 'var(--color-muted)' },
};
