'use client';

import { useTranslations } from 'next-intl';
import type { AnonymizerLog } from '@/lib/api/anonymizer';
import { StatusBadge } from './StatusBadge';
import { fmtDate } from './format';

interface Props {
  rows: AnonymizerLog[];
  filter: 'all' | 'FAILED';
  onSetFilter: (f: 'all' | 'FAILED') => void;
  onRefresh: () => void;
  refreshing: boolean;
  visible: number;
  onLoadMore: () => void;
  hasMore: boolean;
  state: 'ready' | 'error';
}

export function AuditLog({
  rows,
  filter,
  onSetFilter,
  onRefresh,
  refreshing,
  visible,
  onLoadMore,
  hasMore,
  state,
}: Props): React.JSX.Element {
  const t = useTranslations('adminPages.anonymizer');
  const shown = rows.filter((r) => filter === 'all' || r.status === 'FAILED').slice(0, visible);

  return (
    <div className="card" data-testid="audit-table">
      <div className="card__head">
        <i className="pi pi-history" style={{ color: 'var(--text-muted)', fontSize: 17 }} />
        <div className="grow">
          <h3 className="card__title">{t('audit.title')}</h3>
          <p className="card__subtitle">{t('audit.subtitle')}</p>
        </div>
        {filter !== 'all' && (
          <button
            type="button"
            className="badge st-failed"
            data-testid="audit-filter-failed"
            style={{ border: 'none', cursor: 'pointer' }}
            onClick={() => onSetFilter('all')}
          >
            <i className="pi pi-filter" />
            {t('audit.onlyFailed')}
            <i className="pi pi-times" />
          </button>
        )}
        <button type="button" className="btn btn--outline btn--sm" data-testid="audit-refresh-btn" onClick={onRefresh}>
          {refreshing ? <span className="spinner spinner--dark" /> : <i className="pi pi-refresh" />}
          {t('audit.refresh')}
        </button>
      </div>

      {state === 'error' ? (
        <div className="card__body">
          <div className="banner banner--danger" data-testid="audit-error">
            <i className="pi pi-exclamation-circle" />
            <div className="grow">
              <div className="banner__title">{t('audit.errorTitle')}</div>
              <div style={{ fontSize: 12.5, marginTop: 2 }}>{t('audit.errorBody')}</div>
            </div>
            <button type="button" className="btn btn--outline btn--sm" onClick={onRefresh}>
              <i className="pi pi-refresh" />
              {t('audit.retry')}
            </button>
          </div>
        </div>
      ) : shown.length === 0 ? (
        <div className="empty" data-testid="audit-empty">
          <div className="empty__icon">
            <i className="pi pi-lock" />
          </div>
          <div className="empty__title">{t('audit.emptyTitle')}</div>
          <div className="empty__msg">{t('audit.emptyBody')}</div>
        </div>
      ) : (
        <>
          <div className="table-wrap table-wrap--audit">
            <table className="audit">
              <colgroup>
                <col style={{ width: '11%' }} />
                <col style={{ width: '13%' }} />
                <col style={{ width: '12%' }} />
                <col style={{ width: '21%' }} />
                <col style={{ width: '16%' }} />
                <col style={{ width: '13%' }} />
                <col style={{ width: '14%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th>{t('audit.columns.entityType')}</th>
                  <th>{t('audit.columns.entityId')}</th>
                  <th>{t('audit.columns.status')}</th>
                  <th>{t('audit.columns.fieldsRedacted')}</th>
                  <th>{t('audit.columns.requestedBy')}</th>
                  <th>{t('audit.columns.requested')}</th>
                  <th>{t('audit.columns.completed')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} data-testid={`audit-row-${r.id}`}>
                    <td>
                      <span style={{ fontWeight: 600, textTransform: 'capitalize' }}>{r.entityType}</span>
                    </td>
                    <td>
                      <span className="audit__id">{r.entityId}</span>
                    </td>
                    <td>
                      <StatusBadge status={r.status} />
                    </td>
                    <td>
                      {r.fieldsRedacted.length ? (
                        <span className="audit__fields">{r.fieldsRedacted.join(', ')}</span>
                      ) : r.error ? (
                        <span className="st-failed" style={{ fontSize: 11.5, padding: '2px 7px', borderRadius: 5 }}>{r.error}</span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      <span className="audit__by">
                        <span className="audit__by-avatar">{(r.requestedBy || '?').slice(0, 2).toUpperCase()}</span>
                        <span className="audit__by-email">{r.requestedBy}</span>
                      </span>
                    </td>
                    <td>
                      <span className="audit__date">{fmtDate(r.createdAt)}</span>
                    </td>
                    <td>
                      <span className="audit__date">{fmtDate(r.completedAt)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hasMore && filter === 'all' && (
            <div style={{ display: 'grid', placeItems: 'center', padding: 16 }}>
              <button type="button" className="btn btn--outline btn--sm" data-testid="audit-loadmore-btn" onClick={onLoadMore}>
                <i className="pi pi-chevron-down" />
                {t('audit.loadMore')}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
