// Office detail page — read-only (SD-1: detail vs edit split).
//
// Editing lives at `offices/[id]/edit`. This page shows the office detail +
// history read-only, faithful to the prototype design (spec §10): hero with
// badges + parent link, det-card sections (General Information, Statistics,
// Sub-offices, Operating Hours, Audit History) with indigo header icons,
// uppercase det-field labels, a styled hours-table and a history-timeline.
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
  type OperatingHours,
} from '@/lib/api/office';
import { ApiError } from '@/lib/api/client';
import { trackRecentItem } from '@/hooks/useRecentItems';
import { StatusBadge, TypeBadge, CodeBadge } from '@/components/offices/badges';
import { OFFICE_TYPE_LABELS } from '@/components/offices/office-types';
import { OfficeStats } from '@/components/offices/OfficeStats';
import { useToast } from '@/context/ToastContext';
import './../offices.css';

interface EntityAuditEntry {
  id: string;
  operation: string;
  userId: string | null;
  createdAt: string;
}

const OP_COLOR: Record<string, string> = {
  create: '#22c55e',
  update: '#3b82f6',
  delete: '#ef4444',
};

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
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const loadHistory = useCallback(() => {
    setHistoryLoading(true);
    fetch(`/api/admin/offices/${id}/history?limit=20`, { credentials: 'include' })
      .then((r) => r.json() as Promise<{ rows: EntityAuditEntry[] }>)
      .then((d) => {
        setHistory(d.rows ?? []);
        setHistoryLoaded(true);
      })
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
        if (cancelled) return;
        if (e instanceof ApiError) {
          if (e.status === 404) setLoadError(t('offices.detail.errorNotFound'));
          else if (e.status === 403) setLoadError(t('offices.detail.errorForbidden'));
          else setLoadError(t('offices.errors.generic'));
        } else {
          setLoadError(e instanceof Error ? e.message : t('offices.errors.unknown'));
        }
      });
    return () => {
      cancelled = true;
    };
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
    return () => {
      cancelled = true;
    };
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
        toast.error(e instanceof ApiError ? t('offices.errors.generic') : t('offices.errors.unknown'));
      });
  }, [id, router, t, toast]);

  if (loadError) {
    return (
      <main className="detail-page">
        <div
          style={{
            color: '#dc2626',
            fontSize: 13,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 8,
            padding: '8px 10px',
          }}
        >
          {loadError}
        </div>
        <Link href="/admin/offices" style={{ color: '#3b82f6', textDecoration: 'none', fontSize: 14, display: 'inline-block', marginTop: 12 }}>
          {t('offices.detail.backLink')}
        </Link>
      </main>
    );
  }
  if (!row) {
    return (
      <main className="detail-page">
        <p style={{ color: '#94a3b8', fontSize: 14 }}>{t('offices.detail.loading')}</p>
      </main>
    );
  }

  const displayName = row.name ?? row.code;
  const isDeleted = row.softDelete;
  const parentName = parent ? (parent.name ?? parent.code) : null;
  const hours = Array.isArray(row.hours) ? (row.hours as OperatingHours[]) : [];

  const infoFields: Array<{ label: string; value: string | null; mono?: boolean }> = [
    { label: t('offices.detail.fieldCode'), value: row.code, mono: true },
    { label: t('offices.detail.fieldName'), value: row.name },
    { label: t('offices.detail.fieldType'), value: row.typeId ? OFFICE_TYPE_LABELS[row.typeId] : null },
    { label: t('offices.detail.fieldIcon'), value: row.icon },
    { label: t('offices.detail.fieldCountry'), value: row.countryCt },
    { label: t('offices.detail.fieldRegion'), value: row.regionCt },
    { label: t('offices.detail.fieldCity'), value: row.cityCt },
    { label: t('offices.detail.fieldGps'), value: row.gpsCoordinates, mono: true },
    { label: t('offices.detail.fieldPhone'), value: row.phone },
  ];

  return (
    <main className="detail-page">
      <p className="detail-crumb">
        <Link href="/">Gallium</Link> / <Link href="/admin/offices">{t('offices.title')}</Link> / {displayName}
      </p>

      {/* ── Hero ── */}
      <div className="detail-hero">
        <div className="detail-hero-left">
          {row.icon && (
            <div className="detail-icon-wrap">
              <span style={{ fontSize: 30, lineHeight: 1 }}>{row.icon}</span>
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <h1 className="detail-title">{displayName}</h1>
            <div className="detail-badges">
              <StatusBadge status={row.status} deleted={isDeleted} />
              {row.typeId && <TypeBadge typeId={row.typeId} />}
              <CodeBadge code={row.code} />
            </div>
          </div>
        </div>
        <div className="detail-hero-btns">
          {isDeleted ? (
            <button type="button" className="det-btn det-btn-success" onClick={handleRestore} disabled={restoring}>
              <i className="pi pi-undo" aria-hidden="true" />
              {restoring ? t('offices.detail.restoring') : t('offices.detail.restore')}
            </button>
          ) : (
            <Link href={`/admin/offices/${id}/edit`} className="det-btn det-btn-primary">
              <i className="pi pi-pencil" aria-hidden="true" />
              {t('offices.detail.editLink')}
            </Link>
          )}
          <Link href="/admin/offices" className="det-btn det-btn-secondary">
            <i className="pi pi-arrow-left" aria-hidden="true" />
            {t('offices.detail.backBtn')}
          </Link>
        </div>
      </div>

      {/* ── Parent link ── */}
      {row.officeDependencyId && (
        <div className="detail-parent">
          <i className="pi pi-arrow-up-right" style={{ fontSize: 11 }} aria-hidden="true" />
          <span>{t('offices.detail.parent')}:</span>
          <Link href={`/admin/offices/${row.officeDependencyId}`} className="detail-parent-link">
            {parent?.icon && <span style={{ marginRight: 3 }}>{parent.icon}</span>}
            {parentName ?? row.officeDependencyId}
          </Link>
        </div>
      )}

      {/* ── 2-col: General Info + (Statistics / Sub-offices) ── */}
      <div className="detail-grid-2">
        <DetCard title={t('offices.detail.generalInfo')} icon="pi pi-info-circle">
          <div className="det-fields">
            {infoFields.map((f) => (
              <DetField key={f.label} label={f.label} value={f.value} mono={f.mono} />
            ))}
            {row.address && <DetField label={t('offices.detail.fieldAddress')} value={row.address} wide />}
            {row.notes && <DetField label={t('offices.detail.fieldNotes')} value={row.notes} wide />}
          </div>
        </DetCard>

        <div className="detail-right-col">
          <DetCard title={t('offices.detail.statisticsTitle')} icon="pi pi-chart-bar">
            <OfficeStats officeId={id} />
          </DetCard>

          {children.length > 0 && (
            <DetCard title={`${t('offices.detail.subOffices')} (${children.length})`} icon="pi pi-sitemap">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {children.slice(0, 6).map((child) => (
                  <div key={child.id} className="det-child-row">
                    {child.icon && <span style={{ fontSize: 15, lineHeight: 1 }}>{child.icon}</span>}
                    <span className="det-child-name">{child.name ?? child.code}</span>
                    {child.typeId && <TypeBadge typeId={child.typeId} small />}
                  </div>
                ))}
                {children.length > 6 && (
                  <div className="det-child-more">
                    {t('offices.detail.subOfficesMore', { count: children.length - 6 })}
                  </div>
                )}
              </div>
            </DetCard>
          )}
        </div>
      </div>

      {/* ── Operating Hours ── */}
      {hours.length > 0 && (
        <DetCard title={t('offices.detail.operatingHours')} icon="pi pi-clock" style={{ marginTop: 16 }}>
          <div className="hours-table">
            <div className="hours-table-head">
              <span>{t('offices.detail.hoursDays')}</span>
              <span>{t('offices.detail.hoursOpen')}</span>
              <span>{t('offices.detail.hoursClose')}</span>
            </div>
            {hours.map((h, i) => (
              <div key={`${h.days}-${i}`} className="hours-table-row">
                <span style={{ fontWeight: 500 }}>{h.days}</span>
                <span className="mono">{h.openTime}</span>
                <span className="mono">{h.closeTime}</span>
              </div>
            ))}
          </div>
        </DetCard>
      )}

      {/* ── Audit History ── */}
      <DetCard
        title={t('offices.detail.historyTitle')}
        icon="pi pi-history"
        style={{ marginTop: 16 }}
        headerRight={
          <button type="button" className="det-btn det-btn-ghost" onClick={loadHistory} disabled={historyLoading}>
            <i className={historyLoaded ? 'pi pi-refresh' : 'pi pi-download'} aria-hidden="true" />
            {historyLoading
              ? t('offices.detail.historyLoading')
              : historyLoaded
                ? t('offices.detail.historyRefresh')
                : t('offices.detail.historyLoad')}
          </button>
        }
      >
        {!historyLoaded && !historyLoading && (
          <div className="history-empty">{t('offices.detail.historyEmpty')}</div>
        )}
        {historyLoaded && history.length === 0 && (
          <div className="history-empty">{t('offices.detail.historyNone')}</div>
        )}
        {history.length > 0 && (
          <div className="history-timeline">
            {history.map((entry) => {
              const color = OP_COLOR[entry.operation] ?? '#94a3b8';
              return (
                <div key={entry.id} className="history-entry">
                  <span className="history-dot" style={{ background: color }} />
                  <div className="history-body">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                      <span className="history-op-tag" style={{ background: `${color}1f`, color }}>
                        {entry.operation}
                      </span>
                      <span style={{ fontSize: 11, color: '#94a3b8' }}>
                        {new Date(entry.createdAt).toLocaleString(undefined, {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: '#94a3b8', fontFamily: 'monospace' }}>
                      {entry.userId ? `${entry.userId.slice(0, 8)}…` : 'system'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </DetCard>
    </main>
  );
}

// ── Det Card ──────────────────────────────────────────────────────────────────
function DetCard({
  title,
  icon,
  headerRight,
  children,
  style,
}: {
  title: string;
  icon: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <section className="det-card" style={style}>
      <div className="det-card-hdr">
        <span className="det-card-hdr-title">
          <i className={icon} aria-hidden="true" />
          {title}
        </span>
        {headerRight}
      </div>
      <div className="det-card-body">{children}</div>
    </section>
  );
}

// ── Det Field ───────────────────────────────────────────────────────────────────
function DetField({
  label,
  value,
  mono,
  wide,
}: {
  label: string;
  value: string | null | undefined;
  mono?: boolean;
  wide?: boolean;
}) {
  return (
    <div className={`det-field${wide ? ' wide' : ''}`}>
      <div className="det-field-label">{label}</div>
      <div className={`det-field-value${mono ? ' mono' : ''}${!value ? ' empty' : ''}`}>
        {value || '—'}
      </div>
    </div>
  );
}
