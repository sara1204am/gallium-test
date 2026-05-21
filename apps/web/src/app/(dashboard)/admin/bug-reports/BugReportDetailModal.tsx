'use client';

// GA10 Task 3 — bug report detail modal (Client Component).
//
// Sections:
//   - Header: ID + createdAt + severity badge.
//   - Description (full text).
//   - Q&A answers.
//   - Recent-actions timeline (from Task 1 event-buffer.store).
//   - Screenshot preview + screen-recording player (presigned URLs).
//   - Status dropdown with client-side enforced transitions.
//
// Presigned URLs come from `GET /api/admin/bug-reports/[id]/media` (15-min TTL).
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Dropdown } from 'primereact/dropdown';
import { ProgressSpinner } from 'primereact/progressspinner';
import { ApiError, getCsrfToken } from '@/lib/api/client';
import type { BugReportRow } from './bug-reports-client';

type Status = 'open' | 'in_progress' | 'resolved' | 'closed';
type Severity = 'low' | 'medium' | 'high';
type Priority = 'low' | 'medium' | 'high' | 'critical';

interface DetailModalProps {
  id: string;
  onClose: () => void;
}

interface RecentAction {
  eventType?: string;
  name?: string;
  path?: string;
  timestamp?: number;
}

type ConsoleErrorType = 'js-error' | 'unhandled-promise' | 'console-error';

interface ConsoleErrorEntry {
  type: ConsoleErrorType;
  message: string;
  stack: string;
  timestamp: number;
}

// Mirror of the server-side `ALLOWED_TRANSITIONS` constant; the dropdown
// hides options outside this set, but the server re-checks (defense in depth).
const ALLOWED_TRANSITIONS: Record<Status, readonly Status[]> = {
  open: ['in_progress', 'closed'],
  in_progress: ['resolved', 'closed'],
  resolved: ['closed', 'open'],
  closed: ['open'],
};

async function callJson<T>(path: string, init?: RequestInit): Promise<T> {
  const csrf = getCsrfToken();
  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(csrf && init?.method && init.method !== 'GET' ? { 'x-csrf-token': csrf } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error');
  }
  return body as T;
}

export function BugReportDetailModal({ id, onClose }: DetailModalProps) {
  const t = useTranslations('adminBugReports');
  const [row, setRow] = useState<BugReportRow | null>(null);
  const [media, setMedia] = useState<{ screenshotUrl: string | null; recordingUrl: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      callJson<BugReportRow>(`/api/admin/bug-reports/${id}`),
      callJson<{ screenshotUrl: string | null; recordingUrl: string | null }>(
        `/api/admin/bug-reports/${id}/media`,
      ),
    ])
      .then(([detail, mediaResp]) => {
        if (cancelled) return;
        setRow(detail);
        setMedia(mediaResp);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'load_failed');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const updateStatus = async (next: Status) => {
    if (!row || updating || row.status === next) return;
    setUpdating(true);
    try {
      const updated = await callJson<BugReportRow>(`/api/admin/bug-reports/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      setRow(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'update_failed');
    } finally {
      setUpdating(false);
    }
  };

  const currentStatus = (row?.status ?? 'open') as Status;
  const statusOptions = [currentStatus, ...(ALLOWED_TRANSITIONS[currentStatus] ?? [])].map((s) => ({
    label: t(`status.${s}`),
    value: s,
  }));

  const answers = parseAnswers(row?.answers);
  const recentActions = parseRecentActions(row?.recentActions);
  const consoleErrors = parseConsoleErrors(row?.consoleErrors);
  const severity = (row?.severity ?? 'low') as Severity;
  const priority = (row?.priority ?? 'medium') as Priority;

  return (
    <Dialog
      visible
      onHide={onClose}
      header={row ? `Bug ${row.id.slice(0, 8)}` : '…'}
      style={{ width: '720px', maxWidth: '90vw' }}
      modal
      dismissableMask
    >
      {loading ? (
        <div style={styles.center}>
          <ProgressSpinner style={{ width: 40, height: 40 }} />
        </div>
      ) : error || !row ? (
        <p style={{ color: 'var(--color-danger, #b91c1c)' }}>{error ?? 'not_found'}</p>
      ) : (
        <div style={styles.body}>
          {/* Duplicate-of banner */}
          {row.duplicateOf && (
            <div
              style={{
                padding: '8px 12px',
                background: '#ede9fe',
                color: '#5b21b6',
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {t('duplicateOf', { id: row.duplicateOf.slice(0, 8) })}
              <span style={{ marginLeft: 6, fontFamily: 'monospace', opacity: 0.7 }}>
                ({row.duplicateOf})
              </span>
            </div>
          )}

          {/* Header info */}
          <div style={styles.row}>
            <div>
              <p style={styles.muted}>{t('columns.createdAt')}</p>
              <p>{new Date(row.createdAt).toLocaleString()}</p>
            </div>
            <div>
              <p style={styles.muted}>{t('columns.userId')}</p>
              <p style={{ fontFamily: 'monospace', fontSize: 12 }}>{row.userId}</p>
            </div>
            <div>
              <p style={styles.muted}>{t('columns.severity')}</p>
              <SeverityBadge severity={severity} label={t(`severity.${severity}`)} />
            </div>
            <div>
              <p style={styles.muted}>{t('columns.priority')}</p>
              <PriorityBadge priority={priority} label={t(`priority.${priority}`)} />
            </div>
          </div>

          {/* Status dropdown */}
          <div>
            <p style={styles.muted}>{t('actions.changeStatus')}</p>
            <Dropdown
              value={currentStatus}
              options={statusOptions}
              onChange={(e) => void updateStatus(e.value as Status)}
              disabled={updating}
              style={{ width: 220 }}
            />
          </div>

          {/* Description */}
          <section>
            <h3 style={styles.h3}>{t('detail.description')}</h3>
            <p style={{ whiteSpace: 'pre-wrap' }}>{row.description}</p>
          </section>

          {/* Page URL + User-Agent */}
          {(row.pageUrl || row.userAgent) && (
            <section style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 8, fontSize: 12 }}>
              {row.pageUrl && (
                <div>
                  <span style={styles.muted}>{t('detail.pageUrl')}:</span>{' '}
                  <span style={{ fontFamily: 'monospace' }}>{row.pageUrl}</span>
                </div>
              )}
              {row.userAgent && (
                <div>
                  <span style={styles.muted}>{t('detail.userAgent')}:</span>{' '}
                  <span style={{ fontFamily: 'monospace' }}>{row.userAgent}</span>
                </div>
              )}
            </section>
          )}

          {/* Q&A answers */}
          {answers.length > 0 && (
            <section>
              <h3 style={styles.h3}>{t('detail.answers')}</h3>
              <dl style={styles.dl}>
                {answers.map((qa, i) => (
                  <div key={i}>
                    <dt style={styles.dt}>{qa.question}</dt>
                    <dd style={styles.dd}>{qa.answer}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {/* Recent actions timeline */}
          {recentActions.length > 0 && (
            <section>
              <h3 style={styles.h3}>{t('detail.recentActions')}</h3>
              <ol style={styles.timeline}>
                {recentActions.map((a, i) => (
                  <li key={i} style={styles.timelineItem}>
                    <span style={{ fontFamily: 'monospace', fontSize: 11 }}>
                      {a.timestamp ? new Date(a.timestamp).toLocaleTimeString() : '?'}
                    </span>
                    <span style={{ marginLeft: 8, fontWeight: 500 }}>{a.eventType ?? '?'}</span>
                    <span style={{ marginLeft: 8 }}>{a.name ?? ''}</span>
                    {a.path && (
                      <span style={{ marginLeft: 8, color: 'var(--color-muted)', fontSize: 11 }}>
                        ({a.path})
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Console errors */}
          {consoleErrors.length > 0 && (
            <section>
              <h3 style={styles.h3}>{t('detail.consoleErrors')}</h3>
              <ol style={styles.timeline}>
                {consoleErrors.map((e, i) => (
                  <li key={i} style={styles.consoleErrorItem}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <ConsoleErrorTypeBadge type={e.type} label={t(`consoleError.${consoleErrorKey(e.type)}` as 'consoleError.js_error')} />
                      <span style={{ fontFamily: 'monospace', fontSize: 11, color: 'var(--color-muted, #6b7280)' }}>
                        {new Date(e.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                    <div style={{ fontFamily: 'monospace', fontSize: 12, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                      {e.message}
                    </div>
                    {e.stack && (
                      <pre style={{
                        margin: '6px 0 0',
                        padding: 6,
                        fontSize: 11,
                        color: 'var(--color-muted, #6b7280)',
                        background: 'var(--color-bg, #fff)',
                        borderRadius: 4,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                      }}>
                        {e.stack}
                      </pre>
                    )}
                  </li>
                ))}
              </ol>
            </section>
          )}

          {/* Screenshot */}
          {row.screenshotKey && media?.screenshotUrl && (
            <section>
              <h3 style={styles.h3}>{t('detail.screenshot')}</h3>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={media.screenshotUrl}
                alt="bug screenshot"
                style={{ maxWidth: 600, width: '100%', borderRadius: 8, border: '1px solid var(--color-border)' }}
              />
            </section>
          )}

          {/* Recording */}
          {row.recordingKey && media?.recordingUrl && (
            <section>
              <h3 style={styles.h3}>{t('detail.recording')}</h3>
              <video controls src={media.recordingUrl} style={{ maxWidth: 600, width: '100%', borderRadius: 8 }} />
            </section>
          )}
        </div>
      )}
    </Dialog>
  );
}

function SeverityBadge({ severity, label }: { severity: Severity; label: string }) {
  const colors: Record<Severity, { bg: string; fg: string }> = {
    low: { bg: '#e5e7eb', fg: '#374151' },
    medium: { bg: '#fef3c7', fg: '#92400e' },
    high: { bg: '#fee2e2', fg: '#991b1b' },
  };
  const c = colors[severity];
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 10px',
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 600,
        background: c.bg,
        color: c.fg,
      }}
    >
      {label}
    </span>
  );
}

function PriorityBadge({ priority, label }: { priority: Priority; label: string }) {
  const colors: Record<Priority, { bg: string; fg: string }> = {
    low: { bg: '#e0f2fe', fg: '#075985' },
    medium: { bg: '#fef3c7', fg: '#92400e' },
    high: { bg: '#fed7aa', fg: '#9a3412' },
    critical: { bg: '#fee2e2', fg: '#991b1b' },
  };
  const c = colors[priority];
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 10px',
        borderRadius: 999,
        fontSize: 12,
        fontWeight: 600,
        background: c.bg,
        color: c.fg,
      }}
    >
      {label}
    </span>
  );
}

function parseAnswers(raw: unknown): Array<{ question: string; answer: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
    .map((x) => ({
      question: typeof x.question === 'string' ? x.question : '',
      answer: typeof x.answer === 'string' ? x.answer : '',
    }))
    .filter((qa) => qa.question || qa.answer);
}

function parseRecentActions(raw: unknown): RecentAction[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
    .map((x) => ({
      eventType: typeof x.eventType === 'string' ? x.eventType : undefined,
      name: typeof x.name === 'string' ? x.name : undefined,
      path: typeof x.path === 'string' ? x.path : undefined,
      timestamp: typeof x.timestamp === 'number' ? x.timestamp : undefined,
    }));
}

const CONSOLE_ERROR_TYPES: ReadonlySet<ConsoleErrorType> = new Set([
  'js-error',
  'unhandled-promise',
  'console-error',
]);

function parseConsoleErrors(raw: unknown): ConsoleErrorEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
    .map((x) => {
      const type = typeof x.type === 'string' && CONSOLE_ERROR_TYPES.has(x.type as ConsoleErrorType)
        ? (x.type as ConsoleErrorType)
        : 'console-error';
      return {
        type,
        message: typeof x.message === 'string' ? x.message : '',
        stack: typeof x.stack === 'string' ? x.stack : '',
        timestamp: typeof x.timestamp === 'number' ? x.timestamp : 0,
      };
    });
}

function consoleErrorKey(type: ConsoleErrorType): string {
  switch (type) {
    case 'js-error':
      return 'js_error';
    case 'unhandled-promise':
      return 'unhandled_promise';
    case 'console-error':
    default:
      return 'console_error';
  }
}

function ConsoleErrorTypeBadge({ type, label }: { type: ConsoleErrorType; label: string }) {
  const colors: Record<ConsoleErrorType, { bg: string; fg: string }> = {
    'js-error': { bg: '#fee2e2', fg: '#991b1b' },
    'unhandled-promise': { bg: '#fef3c7', fg: '#92400e' },
    'console-error': { bg: '#e0e7ff', fg: '#3730a3' },
  };
  const c = colors[type];
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '2px 8px',
        borderRadius: 4,
        fontSize: 11,
        fontWeight: 600,
        background: c.bg,
        color: c.fg,
      }}
    >
      {label}
    </span>
  );
}

const styles: Record<string, React.CSSProperties> = {
  body: { display: 'flex', flexDirection: 'column', gap: 16, fontSize: 13 },
  center: { display: 'flex', justifyContent: 'center', padding: 32 },
  row: { display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 },
  muted: { margin: 0, color: 'var(--color-muted, #6b7280)', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5 },
  h3: { margin: '0 0 8px', fontSize: 13, fontWeight: 600, color: 'var(--color-fg)' },
  dl: { margin: 0, display: 'flex', flexDirection: 'column', gap: 8 },
  dt: { fontStyle: 'italic', color: 'var(--color-muted, #6b7280)', fontSize: 12, margin: 0 },
  dd: { margin: '2px 0 0', whiteSpace: 'pre-wrap' },
  timeline: { listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 },
  timelineItem: { padding: '4px 8px', background: 'var(--color-bg-subtle, #f9fafb)', borderRadius: 4 },
  consoleErrorItem: { padding: '8px 10px', background: 'var(--color-bg-subtle, #f9fafb)', borderRadius: 4 },
};
