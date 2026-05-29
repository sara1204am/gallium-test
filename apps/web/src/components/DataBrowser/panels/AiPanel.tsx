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
  const { aiModule, aiFields, columns, visibleRows, onApplyFilters, onApplyColumns, onApplySort } = props;
  const t = useTranslations('dataBrowser');

  const [open, setOpen] = useState(false);
  const [intent, setIntent] = useState('');
  const [busy, setBusy] = useState<'filter' | 'columns' | 'sort' | 'summary' | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [quality, setQuality] = useState<QualityRow[] | null>(null);
  const [anomaly, setAnomaly] = useState<AnomalyRow[] | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  // Cmd-K toggle.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
        setTimeout(() => inputRef.current?.focus(), 0);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Stats fetch — fire once when the panel opens for the first time.
  useEffect(() => {
    if (!open || quality !== null) return;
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
  }, [open, quality, aiFields, aiModule]);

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

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => { setOpen(true); setTimeout(() => inputRef.current?.focus(), 0); }}
        style={styles.openBtn}
        title={t('ai.openBtnTitle')}
      >
        {t('ai.openBtnLabel')}
      </button>
    );
  }

  // Severity tint for a data-quality coverage percentage (info ≥95, warning ≥85, danger <85).
  const qualityTagStyle = (pct: number): React.CSSProperties => {
    if (pct >= 95) return styles.tagInfo;
    if (pct >= 85) return styles.tagWarning;
    return styles.tagDanger;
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
    <div style={styles.panel} role="dialog" aria-label={t('ai.panelAriaLabel')}>
      <div style={styles.header}>
        <div style={styles.sectionTitle}>{t('ai.queryHeading')}</div>
        <button type="button" onClick={() => setOpen(false)} style={styles.close} aria-label={t('ai.closeAriaLabel')}>×</button>
      </div>

      <input
        ref={inputRef}
        value={intent}
        onChange={(e) => setIntent(e.target.value)}
        placeholder={t('ai.intentPlaceholder')}
        onKeyDown={(e) => { if (e.key === 'Enter' && intent.length >= 3) void runFilter(); }}
        style={styles.input}
      />

      <div style={styles.actionsRow}>
        {actions.filter((a) => a.show).map((a) => {
          const isBusy = busy === a.key;
          const disabled = busy !== null || (a.key !== 'summary' && intent.length < 3);
          return (
            <button
              key={a.key}
              type="button"
              onClick={a.fn}
              disabled={disabled}
              aria-busy={isBusy}
              style={{ ...styles.action, ...(disabled ? styles.actionDisabled : null) }}
            >
              <span aria-hidden="true" className={isBusy ? 'inline-block animate-spin' : undefined}>{isBusy ? '◴' : a.icon}</span>
              {isBusy ? t('ai.thinking') : a.label}
            </button>
          );
        })}
      </div>

      {error && <div role="alert" style={styles.error}>{error}</div>}

      {summary && (
        <div>
          <div style={styles.sectionTitle}>{t('ai.summaryHeading')}</div>
          <div style={styles.summary}>
            {summary}
            <button type="button" onClick={() => setSummary(null)} style={styles.dismiss}>
              {t('ai.dismiss')}
            </button>
          </div>
        </div>
      )}

      <div>
        <div style={styles.sectionTitle}>{t('ai.dataQualityHeading')}</div>
        {statsLoading ? (
          <div style={styles.badges}>
            {[0, 1, 2].map((i) => <span key={i} className="animate-pulse" style={styles.skeletonTag} />)}
          </div>
        ) : hasQuality || hasAnomaly ? (
          <div style={styles.badges}>
            {Object.entries(qualityByCol).map(([col, pct]) => (
              <span key={`q-${col}`} style={{ ...styles.tagBase, ...qualityTagStyle(pct) }} title={t('ai.qualityBadgeTitle', { pct, col })}>
                {col}: {pct}%
              </span>
            ))}
            {Object.entries(anomalyByCol).map(([col, n]) => (
              <span key={`a-${col}`} style={{ ...styles.tagBase, ...styles.tagWarning }} title={t('ai.anomalyBadgeTitle', { n, col })}>
                ⚠ {col}: {n}
              </span>
            ))}
          </div>
        ) : (
          <p style={styles.emptyHint}>{t('ai.noQuality')}</p>
        )}
      </div>
    </div>
  );
}

const styles = {
  openBtn: {
    background: 'var(--color-bg)',
    color: 'var(--color-fg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '4px 10px',
    fontSize: 12,
    cursor: 'pointer',
  },
  panel: {
    background: 'var(--color-bg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: 12,
    marginBottom: 10,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  },
  header: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: {
    fontSize: 11,
    fontWeight: 700,
    color: 'var(--color-muted)',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    marginBottom: 6,
  },
  input: {
    width: '100%',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '7px 10px',
    fontSize: 13,
    background: 'var(--color-bg)',
    color: 'var(--color-fg)',
    boxSizing: 'border-box',
  },
  actionsRow: { display: 'flex', gap: 6, flexWrap: 'wrap' },
  action: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 5,
    background: 'var(--color-bg)',
    color: 'var(--color-fg)',
    border: '1px solid var(--color-border)',
    borderRadius: 'var(--radius)',
    padding: '5px 10px',
    fontSize: 12,
    cursor: 'pointer',
  },
  actionDisabled: { opacity: 0.5, cursor: 'not-allowed' },
  close: {
    background: 'transparent',
    color: 'var(--color-muted)',
    border: 'none',
    fontSize: 18,
    cursor: 'pointer',
    padding: '0 4px',
    lineHeight: 1,
  },
  summary: {
    background: '#ecfdf5',
    border: '1px solid #a7f3d0',
    color: '#065f46',
    borderRadius: 'var(--radius)',
    padding: '10px 14px',
    fontSize: 13,
    lineHeight: 1.6,
  },
  dismiss: {
    display: 'block',
    marginTop: 6,
    padding: 0,
    background: 'transparent',
    border: 'none',
    color: '#065f46',
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    textDecoration: 'underline',
  },
  error: {
    background: '#fef2f2',
    border: '1px solid #fecaca',
    color: 'var(--color-danger)',
    borderRadius: 'var(--radius)',
    padding: '6px 10px',
    fontSize: 12,
  },
  badges: { display: 'flex', flexWrap: 'wrap', gap: 6 },
  tagBase: {
    borderRadius: 99,
    padding: '2px 8px',
    fontSize: 11,
    border: '1px solid transparent',
    whiteSpace: 'nowrap',
  },
  tagInfo: { background: '#eff6ff', color: '#1e3a8a', borderColor: '#bfdbfe' },
  tagWarning: { background: '#fef3c7', color: '#92400e', borderColor: '#fde68a' },
  tagDanger: { background: '#fef2f2', color: '#991b1b', borderColor: '#fecaca' },
  skeletonTag: {
    display: 'inline-block',
    width: 78,
    height: 18,
    borderRadius: 99,
    background: 'var(--color-surface-raised)',
  },
  emptyHint: { fontSize: 12, color: 'var(--color-muted)', margin: 0 },
} satisfies Record<string, React.CSSProperties>;
