'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { TableSkeleton } from '@/components/TableSkeleton';
import {
  COUNTDOWN_TICK_MS,
  REFRESH_INTERVAL_MS,
  REFRESH_INTERVAL_S,
  cellClassFor,
  computeTotals,
  errorKindFromStatus,
  failedChipColor,
  fmtNum,
  formatTimestamp,
  isQueueIdle,
  isQueueProcessing,
  sortQueuesForDisplay,
  tickCountdown,
  type ErrorKind,
  type QueueData,
  type QueueStat,
  type QueueStatusKey,
} from './queue-board.helpers';
import './queue-board.css';

export interface QueueBoardClientProps {
  skeletonRows?: number;
  skeletonCols?: number;
}

const STATUS_ORDER: ReadonlyArray<QueueStatusKey> = [
  'active',
  'waiting',
  'delayed',
  'paused',
  'completed',
  'failed',
];

const DOT_CLASS: Record<QueueStatusKey, string> = {
  active: 'qb-dot-active',
  waiting: 'qb-dot-waiting',
  delayed: 'qb-dot-delayed',
  paused: 'qb-dot-paused',
  completed: 'qb-dot-completed',
  failed: 'qb-dot-failed',
};

const CELL_CLASS: Record<QueueStatusKey, string> = {
  active: 'qb-cell-active',
  waiting: 'qb-cell-waiting',
  delayed: 'qb-cell-delayed',
  paused: 'qb-cell-paused',
  completed: 'qb-cell-completed',
  failed: 'qb-cell-failed',
};

const VALUE_CLASS = {
  zero: 'qb-cell-zero',
  pos: 'qb-cell-pos',
  failedPos: 'qb-cell-failed-pos',
} as const;

const ERROR_ICON: Record<ErrorKind, string> = {
  denied: 'pi-lock',
  http: 'pi-server',
  network: 'pi-wifi',
};

export function QueueBoardClient({
  skeletonRows = 9,
  skeletonCols = 7,
}: QueueBoardClientProps = {}) {
  const t = useTranslations('adminPages');
  const [data, setData] = useState<QueueData | null>(null);
  const [errorKind, setErrorKind] = useState<ErrorKind | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [countdown, setCountdown] = useState(REFRESH_INTERVAL_S);
  const [spinning, setSpinning] = useState(false);
  const [srAnnounce, setSrAnnounce] = useState('');
  const visibleRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const res = await fetch('/api/admin/queues', {
        credentials: 'include',
        signal: ac.signal,
      });
      if (res.status === 403) {
        setErrorKind('denied');
        setErrorStatus(403);
        setData(null);
        return;
      }
      if (!res.ok) {
        setErrorKind(errorKindFromStatus(res.status));
        setErrorStatus(res.status);
        setData(null);
        return;
      }
      const json = (await res.json()) as QueueData;
      setData(json);
      setErrorKind(null);
      setErrorStatus(null);
      setSrAnnounce(t('queues.srUpdated'));
    } catch {
      if (ac.signal.aborted) return;
      setErrorKind('network');
      setErrorStatus(null);
      setData(null);
    } finally {
      setLoading(false);
      setCountdown(REFRESH_INTERVAL_S);
    }
  }, [t]);

  useEffect(() => {
    load();
    pollRef.current = setInterval(() => {
      if (visibleRef.current) load();
    }, REFRESH_INTERVAL_MS);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
      abortRef.current?.abort();
    };
  }, [load]);

  useEffect(() => {
    const tick = setInterval(() => {
      setCountdown((n) => tickCountdown(n));
    }, COUNTDOWN_TICK_MS);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    const onVis = () => {
      visibleRef.current = document.visibilityState === 'visible';
      if (visibleRef.current) {
        setCountdown(REFRESH_INTERVAL_S);
        load();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [load]);

  const onRefreshClick = useCallback(() => {
    setSpinning(true);
    setCountdown(REFRESH_INTERVAL_S);
    load().finally(() => {
      window.setTimeout(() => setSpinning(false), 600);
    });
  }, [load]);

  const totals = useMemo(() => {
    if (!data) return { totalActive: 0, totalFailed: 0 };
    return computeTotals(data.queues);
  }, [data]);

  // Problems (failed / paused) bubble to the top; the rest keep registry order.
  const sortedQueues = useMemo(
    () => (data ? sortQueuesForDisplay(data.queues) : []),
    [data],
  );

  if (loading) {
    return (
      <div data-testid="queue-board-skeleton" aria-busy="true">
        <div className="qb-chips">
          <div className="qb-skel-chip" aria-hidden="true">
            <span className="qb-skel" />
            <span className="qb-skel" />
          </div>
          <div className="qb-skel-chip" aria-hidden="true">
            <span className="qb-skel" />
            <span className="qb-skel" />
          </div>
        </div>
        <div style={{ marginTop: 16 }}>
          <TableSkeleton rows={skeletonRows} cols={skeletonCols} />
        </div>
        <p className="qb-sr">{t('queues.loading')}</p>
      </div>
    );
  }

  if (errorKind) {
    return (
      <ErrorBanner
        kind={errorKind}
        status={errorStatus}
        onRetry={() => {
          setLoading(true);
          load();
        }}
      />
    );
  }

  if (!data) return null;

  const failedToken = failedChipColor(totals.totalFailed);

  return (
    <div data-testid="queue-board" className="qb-board">
      <span role="status" aria-live="polite" aria-atomic="true" className="qb-sr">
        {srAnnounce}
      </span>
      <div className="qb-summary">
        <div className="qb-chips">
          <StatusChip
            testid="chip-active"
            label={t('queues.status.active')}
            value={totals.totalActive}
            token="--queue-active"
          />
          <StatusChip
            testid="chip-failed"
            label={t('queues.status.failed')}
            value={totals.totalFailed}
            token={failedToken}
          />
        </div>
        <div className="qb-updated">
          <span data-testid="queue-updated">
            {t('queues.updated', { time: formatTimestamp(data.ts) })}
          </span>
          <span aria-hidden="true">·</span>
          <span data-testid="queue-countdown" className="qb-countdown">
            {t('queues.refreshIn', { seconds: countdown })}
          </span>
          <button
            type="button"
            data-testid="queue-refresh-now"
            className={`qb-refresh ${spinning ? 'qb-spinning' : ''}`}
            onClick={onRefreshClick}
          >
            <i className="pi pi-refresh qb-refresh-icon" aria-hidden="true" />
            <span>{t('queues.refreshNow')}</span>
          </button>
        </div>
      </div>

      <div className="qb-table-wrap">
        <div className="qb-caption-row">
          <span className="qb-caption-text">
            {t('queues.caption', { count: data.queues.length })}
          </span>
          <span className="qb-auto-pill">
            <span className="qb-auto-pill-dot" aria-hidden="true" />
            {t('queues.autoRefreshing')}
          </span>
        </div>
        <div className="qb-table-scroll">
          <table className="qb-table">
            <caption className="qb-sr">{t('queues.captionAutoRefresh', { count: data.queues.length })}</caption>
            <thead>
              <tr>
                <th className="qb-th-queue">{t('queues.tableHeaders.queue')}</th>
                {STATUS_ORDER.map((key) => (
                  <th key={key} className="qb-th-status">
                    <span className={`qb-th-dot ${DOT_CLASS[key]}`} aria-hidden="true" />
                    {t(`queues.status.${key}` as 'queues.status.active')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedQueues.map((q) => {
                const idle = isQueueIdle(q);
                return (
                  <tr
                    key={q.name}
                    data-testid={`queue-row-${q.name}`}
                    className={idle ? 'qb-row-idle' : undefined}
                  >
                    <td className="qb-td-queue">
                      <code className="qb-queue-code">{q.name}</code>
                      {q.isPaused && (
                        <span
                          className="qb-badge qb-badge-paused"
                          data-testid={`queue-paused-${q.name}`}
                          title={t('queues.pausedBadgeTitle')}
                        >
                          {t('queues.pausedBadge')}
                        </span>
                      )}
                      {idle && !q.isPaused && (
                        <span
                          className="qb-badge qb-badge-idle"
                          data-testid={`queue-idle-${q.name}`}
                          title={t('queues.idleBadgeTitle')}
                        >
                          {t('queues.idleBadge')}
                        </span>
                      )}
                      {isQueueProcessing(q) && (
                        <span
                          className="qb-active-dot"
                          data-testid={`queue-active-dot-${q.name}`}
                          role="img"
                          aria-label={t('queues.processing')}
                        />
                      )}
                    </td>
                    {STATUS_ORDER.map((key) => {
                      const v = q[key];
                      const cls = cellClassFor(key, v);
                      const valueCls =
                        cls === 'cellZero'
                          ? VALUE_CLASS.zero
                          : cls === 'cellFailedPos'
                            ? VALUE_CLASS.failedPos
                            : VALUE_CLASS.pos;
                      const failedFlag = key === 'failed' && v > 0;
                      return (
                        <td
                          key={key}
                          data-testid={`queue-cell-${q.name}-${key}`}
                          className={`${valueCls} ${CELL_CLASS[key]}${failedFlag ? ' qb-td-failed' : ''}`}
                        >
                          {failedFlag && (
                            <i
                              className="pi pi-exclamation-triangle qb-failed-icon"
                              role="img"
                              aria-label={t('queues.failedWarningAria')}
                            />
                          )}
                          {fmtNum(v)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="qb-cards">
        {sortedQueues.map((q) => (
          <QueueCard
            key={q.name}
            q={q}
            processingLabel={t('queues.processing')}
            isProcessing={isQueueProcessing(q)}
            isIdle={isQueueIdle(q)}
            pausedLabel={t('queues.pausedBadge')}
            pausedTitle={t('queues.pausedBadgeTitle')}
            idleLabel={t('queues.idleBadge')}
            idleTitle={t('queues.idleBadgeTitle')}
          />
        ))}
      </div>
    </div>
  );
}

function StatusChip({
  testid,
  label,
  value,
  token,
}: {
  testid: string;
  label: string;
  value: number;
  token: `--queue-${string}`;
}) {
  return (
    <div
      data-testid={testid}
      className="qb-chip"
      style={{ ['--chip-color' as string]: `var(${token})` }}
    >
      <span className="qb-chip-value">{fmtNum(value)}</span>
      <span className="qb-chip-label">{label}</span>
    </div>
  );
}

function QueueCard({
  q,
  isProcessing,
  isIdle,
  processingLabel,
  pausedLabel,
  pausedTitle,
  idleLabel,
  idleTitle,
}: {
  q: QueueStat;
  isProcessing: boolean;
  isIdle: boolean;
  processingLabel: string;
  pausedLabel: string;
  pausedTitle: string;
  idleLabel: string;
  idleTitle: string;
}) {
  return (
    <div
      data-testid={`queue-card-${q.name}`}
      className={`qb-card${isIdle ? ' qb-row-idle' : ''}`}
    >
      <div className="qb-card-header">
        <code className="qb-queue-code">{q.name}</code>
        {q.isPaused && (
          <span
            className="qb-badge qb-badge-paused"
            data-testid={`queue-paused-${q.name}`}
            title={pausedTitle}
          >
            {pausedLabel}
          </span>
        )}
        {isIdle && !q.isPaused && (
          <span
            className="qb-badge qb-badge-idle"
            data-testid={`queue-idle-${q.name}`}
            title={idleTitle}
          >
            {idleLabel}
          </span>
        )}
        {isProcessing && (
          <span
            className="qb-active-dot"
            data-testid={`queue-active-dot-${q.name}`}
            role="img"
            aria-label={processingLabel}
          />
        )}
      </div>
      <div className="qb-card-grid">
        {STATUS_ORDER.map((key) => {
          const v = q[key];
          const cls = cellClassFor(key, v);
          const valueCls =
            v > 0
              ? cls === 'cellFailedPos'
                ? `qb-card-value qb-failed-pos`
                : `qb-card-value ${CELL_CLASS[key]}`
              : `qb-card-value qb-zero`;
          return (
            <div
              key={key}
              data-testid={`queue-card-${q.name}-${key}`}
              className="qb-card-cell"
            >
              <span className="qb-card-label">{key}</span>
              <span className={valueCls}>{fmtNum(v)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ErrorBanner({
  kind,
  status,
  onRetry,
}: {
  kind: ErrorKind;
  status: number | null;
  onRetry: () => void;
}) {
  const t = useTranslations('adminPages');
  const titleKey = `queues.error.${kind}.title` as 'queues.error.denied.title';
  const bodyKey = `queues.error.${kind}.body` as 'queues.error.denied.body';
  const title = t(titleKey);
  const body = kind === 'http' ? t(bodyKey, { status: status ?? '?' }) : t(bodyKey);
  return (
    <div
      data-testid="queue-error"
      data-kind={kind}
      role="alert"
      className="qb-error"
    >
      <i className={`pi ${ERROR_ICON[kind]} qb-error-icon`} aria-hidden="true" />
      <div className="qb-error-body">
        <span className="qb-error-title">{title}</span>
        <span className="qb-error-text">{body}</span>
      </div>
      <button
        type="button"
        data-testid="queue-error-retry"
        className="qb-retry"
        onClick={onRetry}
      >
        {t('queues.error.retryNow')}
      </button>
    </div>
  );
}
