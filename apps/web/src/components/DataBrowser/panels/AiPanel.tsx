'use client';

// DataBrowser AI panel — opt-in Cmd-K bar + quality/anomaly badges + post-
// filter summary card. Mounted by `DataBrowser` only when `aiModule` is set.
//
// Data-leak rule (TIER3_PLAN.md): the /api/ai/databrowser/summary endpoint
// receives ONLY aggregates (count + top-value breakdowns) computed from the
// current visible rows — never the rows themselves. Row payloads stay
// inside the client.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Modal } from '@/components/databrowser-ui';
import type { BrowserColumn, FilterGroup, Row } from '../types';

export interface AiFieldDescriptor {
  name: string;
  type: 'text' | 'number' | 'date' | 'enum';
  hint?: string;
  enumValues?: string[];
}

interface QualityRow {
  column: string;
  totalRows: number;
  nonNullRows: number;
  qualityPct: number;
}

interface AnomalyRow {
  column: string;
  mean: number | null;
  stddevSigma: number | null;
  outliers: number | null;
}

export interface AiPanelProps<R extends Row> {
  /** Maps to the server-side stats whitelist + capability key. */
  aiModule: 'beneficiary';
  /** Field descriptors for NL → filter parsing. */
  aiFields: AiFieldDescriptor[];
  /** All columns; the smart-columns sub-feature picks among these. */
  columns: BrowserColumn<R>[];
  /** Currently visible rows (already filtered client-side). Used to compute summary aggregates. */
  visibleRows: R[];
  /** Apply the parsed filter groups to the underlying browser. */
  onApplyFilters: (groups: FilterGroup[]) => void;
  /** Apply the smart-columns recommendation by setting `hidden` flags. */
  onApplyColumns?: (visibleKeys: string[]) => void;
  /** Apply the smart-sort recommendation. */
  onApplySort?: (sort: { field: string; dir: 'asc' | 'desc' }) => void;
  /** Close the panel. The parent owns visibility (mounted = open). */
  onClose: () => void;
}

function readCsrf(): string {
  if (typeof document === 'undefined') return '';
  for (const p of document.cookie.split(';')) {
    const [k, ...v] = p.trim().split('=');
    if (k === 'zn45_csrf') return decodeURIComponent(v.join('='));
  }
  return '';
}

async function postJson<T>(path: string, body: unknown): Promise<T | null> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': readCsrf() },
    body: JSON.stringify(body),
  });
  if (!res.ok) return null;
  return (await res.json()) as T;
}

// Lightweight aggregate builder — picks the top-N values for up to 2 enum/
// text columns. Keeps row contents inside the client.
function buildBreakdowns<R extends Row>(
  rows: R[],
  fields: AiFieldDescriptor[],
): Array<{ field: string; topValues: Array<{ value: string; count: number }> }> {
  const candidates = fields.filter((f) => f.type === 'enum' || f.type === 'text').slice(0, 2);
  return candidates.map((f) => {
    const counts = new Map<string, number>();
    for (const row of rows) {
      const v = String(row[f.name] ?? '');
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    const top = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([value, count]) => ({ value, count }));
    return { field: f.name, topValues: top };
  });
}

export function AiPanel<R extends Row>(props: AiPanelProps<R>) {
  const { aiModule, aiFields, columns, visibleRows, onApplyFilters, onApplyColumns, onApplySort, onClose } = props;
  const t = useTranslations('dataBrowser');

  const [intent, setIntent] = useState('');
  const [busy, setBusy] = useState<'filter' | 'columns' | 'sort' | 'summary' | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [quality, setQuality] = useState<QualityRow[] | null>(null);
  const [anomaly, setAnomaly] = useState<AnomalyRow[] | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  // Mounted == open (the parent owns visibility); focus the intent input on open.
  useEffect(() => {
    const id = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(id);
  }, []);

  // Stats fetch — fire once when the panel opens for the first time.
  useEffect(() => {
    if (quality !== null) return;
    const candidates = aiFields.slice(0, 6).map((f) => f.name);
    if (candidates.length === 0) return;
    setStatsLoading(true);
    void (async () => {
      const [q, a] = await Promise.all([
        postJson<{ items: QualityRow[] }>('/api/ai/databrowser/quality', { model: aiModule, columns: candidates }),
        postJson<{ items: AnomalyRow[] }>('/api/ai/databrowser/anomaly', { model: aiModule, columns: candidates }),
      ]);
      setQuality(q?.items ?? []);
      setAnomaly(a?.items ?? []);
      setStatsLoading(false);
    })();
  }, [quality, aiFields, aiModule]);

  const allowedColumns = useMemo(
    () => columns.map((c) => ({ key: c.key, header: c.header, type: c.editType })),
    [columns],
  );

  async function runFilter() {
    setBusy('filter');
    setError(null);
    const res = await postJson<{ groups: Array<{ operator: 'AND' | 'OR'; conditions: Array<{ field: string; op: 'eq' | 'neq' | 'contains' | 'not_contains' | 'gt' | 'lt'; value: string }> }> }>(
      '/api/ai/databrowser/nl-filter',
      { module: aiModule, question: intent, allowedFields: aiFields },
    );
    if (!res) {
      setError(t('ai.errorFilter'));
      setBusy(null);
      return;
    }
    const groups: FilterGroup[] = res.groups.map((g, i) => ({
      id: `ai-${Date.now()}-${i}`,
      operator: g.operator,
      conditions: g.conditions.map((c, j) => ({
        id: `ai-${Date.now()}-${i}-${j}`,
        field: c.field,
        op: c.op,
        value: c.value,
      })),
    }));
    onApplyFilters(groups);
    setBusy(null);
  }

  async function runColumns() {
    if (!onApplyColumns) return;
    setBusy('columns');
    setError(null);
    const res = await postJson<{ show: string[]; hide: string[]; reason?: string }>(
      '/api/ai/databrowser/columns',
      { module: aiModule, intent, allowedColumns },
    );
    if (!res) {
      setError(t('ai.errorColumns'));
      setBusy(null);
      return;
    }
    if (res.show.length > 0) onApplyColumns(res.show);
    setBusy(null);
  }

  async function runSort() {
    if (!onApplySort) return;
    setBusy('sort');
    setError(null);
    const sortable = columns
      .filter((c) => c.sortable !== false)
      .map((c) => ({ key: c.key, header: c.header, type: c.editType }));
    const res = await postJson<{ field: string | null; dir: 'asc' | 'desc' | null }>(
      '/api/ai/databrowser/sort',
      { module: aiModule, intent, sortableColumns: sortable },
    );
    if (!res?.field || !res.dir) {
      setBusy(null);
      return;
    }
    onApplySort({ field: res.field, dir: res.dir });
    setBusy(null);
  }

  async function runSummary() {
    setBusy('summary');
    setError(null);
    const breakdowns = buildBreakdowns(visibleRows, aiFields);
    const res = await postJson<{ summary: string }>('/api/ai/databrowser/summary', {
      module: aiModule,
      intent: intent || t('ai.defaultSummaryIntent'),
      totalCount: visibleRows.length,
      breakdowns,
    });
    if (!res) {
      setError(t('ai.errorSummary'));
      setBusy(null);
      return;
    }
    setSummary(res.summary);
    setBusy(null);
  }

  // Find anomaly count for a given column (used as a badge).
  const anomalyByCol = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of anomaly ?? []) if (r.outliers && r.outliers > 0) map[r.column] = r.outliers;
    return map;
  }, [anomaly]);
  const qualityByCol = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of quality ?? []) map[r.column] = r.qualityPct;
    return map;
  }, [quality]);

  // Severity tone for a data-quality coverage percentage (info ≥95, warning ≥85, danger <85).
  const qualityTagClass = (pct: number): string => {
    if (pct >= 95) return 'g-tag g-tag-message';
    if (pct >= 85) return 'g-tag g-tag-warning';
    return 'g-tag g-tag-error';
  };

  const actions: Array<{ key: typeof busy; label: string; icon: string; fn: () => void; show: boolean }> = [
    { key: 'filter', label: t('ai.filterBtn'), icon: '⛁', fn: () => void runFilter(), show: true },
    { key: 'summary', label: t('ai.summaryBtn'), icon: '∑', fn: () => void runSummary(), show: true },
    { key: 'columns', label: t('ai.columnsBtn'), icon: '▦', fn: () => void runColumns(), show: !!onApplyColumns },
    { key: 'sort', label: t('ai.sortBtn'), icon: '⇅', fn: () => void runSort(), show: !!onApplySort },
  ];

  const hasQuality = Object.keys(qualityByCol).length > 0;
  const hasAnomaly = Object.keys(anomalyByCol).length > 0;

  return (
    <Modal open onClose={onClose} title={t('ai.queryHeading')} icon="catalogs" size="md">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          ref={inputRef}
          value={intent}
          onChange={(e) => setIntent(e.target.value)}
          placeholder={t('ai.intentPlaceholder')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && intent.length >= 3) void runFilter();
          }}
          className="g-input"
        />

        <div style={styles.actionsRow}>
          {actions
            .filter((a) => a.show)
            .map((a) => {
              const isBusy = busy === a.key;
              const disabled = busy !== null || (a.key !== 'summary' && intent.length < 3);
              return (
                <button
                  key={a.key}
                  type="button"
                  onClick={a.fn}
                  disabled={disabled}
                  aria-busy={isBusy}
                  className="g-btn g-btn-sm g-btn-secondary"
                >
                  <span aria-hidden="true" className={isBusy ? 'inline-block animate-spin' : undefined}>
                    {isBusy ? '◴' : a.icon}
                  </span>
                  {isBusy ? t('ai.thinking') : a.label}
                </button>
              );
            })}
        </div>

        {error && (
          <div
            role="alert"
            style={{
              background: 'var(--g-danger-bg)',
              border: '1px solid var(--g-danger)',
              color: 'var(--g-danger)',
              borderRadius: 'var(--g-radius)',
              padding: '6px 10px',
              fontSize: 12,
            }}
          >
            {error}
          </div>
        )}

        {summary && (
          <div>
            <div className="g-field-label">{t('ai.summaryHeading')}</div>
            <div
              style={{
                background: 'var(--g-success-bg)',
                border: '1px solid var(--g-success)',
                color: 'var(--g-success)',
                borderRadius: 'var(--g-radius)',
                padding: '10px 14px',
                fontSize: 13,
                lineHeight: 1.6,
              }}
            >
              {summary}
              <button type="button" onClick={() => setSummary(null)} style={styles.dismiss}>
                {t('ai.dismiss')}
              </button>
            </div>
          </div>
        )}

        <div>
          <div className="g-field-label">{t('ai.dataQualityHeading')}</div>
          {statsLoading ? (
            <div style={styles.badges}>
              {[0, 1, 2].map((i) => (
                <span key={i} className="g-skel" style={styles.skeletonTag} />
              ))}
            </div>
          ) : hasQuality || hasAnomaly ? (
            <div style={styles.badges}>
              {Object.entries(qualityByCol).map(([col, pct]) => (
                <span key={`q-${col}`} className={qualityTagClass(pct)} title={t('ai.qualityBadgeTitle', { pct, col })}>
                  {col}: {pct}%
                </span>
              ))}
              {Object.entries(anomalyByCol).map(([col, n]) => (
                <span key={`a-${col}`} className="g-tag g-tag-warning" title={t('ai.anomalyBadgeTitle', { n, col })}>
                  ⚠ {col}: {n}
                </span>
              ))}
            </div>
          ) : (
            <p style={styles.emptyHint}>{t('ai.noQuality')}</p>
          )}
        </div>
      </div>
    </Modal>
  );
}

const styles = {
  actionsRow: { display: 'flex', gap: 6, flexWrap: 'wrap' },
  dismiss: {
    display: 'block',
    marginTop: 6,
    padding: 0,
    background: 'transparent',
    border: 'none',
    color: 'var(--g-success)',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    textDecoration: 'underline',
  },
  badges: { display: 'flex', flexWrap: 'wrap', gap: 6 },
  skeletonTag: {
    display: 'inline-block',
    width: 78,
    height: 18,
    borderRadius: 99,
  },
  emptyHint: { fontSize: 12, color: 'var(--g-muted)', margin: 0 },
} satisfies Record<string, React.CSSProperties>;
