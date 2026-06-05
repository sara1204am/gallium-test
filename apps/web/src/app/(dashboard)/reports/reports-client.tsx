'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@/lib/api/client';
import {
  buildDownloadUrl,
  createTemplate,
  listTemplates,
  pollJobStatus,
  submitExportJob,
  submitRenderJob,
  type JobStatus,
  type ParamDef,
  type ReportTemplate,
} from '@/lib/api/reports';
import { listDefinitions, type ReportDefinition } from '@/lib/api/report-definition';
import { CustomReportRunner } from '@/components/reports/CustomReportRunner';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

type Tab = 'run' | 'history' | 'custom';

type ExecutionItem = {
  id: string;
  templateId: string;
  templateName: string | null;
  userId: string;
  format: string;
  rowCount: number | null;
  durationMs: number | null;
  createdAt: string;
};

async function fetchExecutions(params: {
  templateId?: string;
  cursor?: string;
}): Promise<{ items: ExecutionItem[]; nextCursor: string | null; total: number }> {
  const sp = new URLSearchParams();
  if (params.templateId) sp.set('templateId', params.templateId);
  if (params.cursor) sp.set('cursor', params.cursor);
  const res = await fetch(`/api/reports/executions?${sp}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: { code?: string } };
    throw new Error(body?.error?.code ?? 'fetch_failed');
  }
  return res.json() as Promise<{ items: ExecutionItem[]; nextCursor: string | null; total: number }>;
}

interface ReportsClientProps {
  /** Whether the dynamic query builder feature is enabled. */
  featureQueryBuilder?: boolean;
  /** Pre-selected report definition id to run (from ?runId= search param). */
  initialRunId?: string;
}

export function ReportsClient({ featureQueryBuilder, initialRunId }: ReportsClientProps = {}) {
  const t = useTranslations('dashboardPages');
  const [templates, setTemplates] = useState<ReportTemplate[] | null>(null);
  const [queryKeys, setQueryKeys] = useState<Array<{ key: string; label: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<ReportTemplate | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [tab, setTab] = useState<Tab>(
    featureQueryBuilder && initialRunId ? 'custom' : 'run',
  );

  // Active custom report id for runner
  const [activeCustomId, setActiveCustomId] = useState<string | null>(
    initialRunId ?? null,
  );

  useEffect(() => {
    let cancelled = false;
    listTemplates()
      .then(({ templates: t, queryKeys: qk }) => {
        if (cancelled) return;
        setTemplates(t);
        setQueryKeys(qk);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.code : (e as Error).message);
      });
    return () => { cancelled = true; };
  }, []);

  function onCreated(t: ReportTemplate) {
    setTemplates((prev) => [t, ...(prev ?? [])]);
    setShowCreate(false);
  }

  if (error) return <p style={styles.error}>{error}</p>;
  if (!templates) return <p style={styles.muted}>{t('reports.loading')}</p>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
      <div style={styles.tabs}>
        <button type="button" style={{ ...styles.tab, ...(tab === 'run' ? styles.tabActive : {}) }} onClick={() => setTab('run')}>{t('reports.tabRun')}</button>
        <button type="button" style={{ ...styles.tab, ...(tab === 'history' ? styles.tabActive : {}) }} onClick={() => setTab('history')}>{t('reports.tabHistory')}</button>
        {featureQueryBuilder && (
          <button type="button" style={{ ...styles.tab, ...(tab === 'custom' ? styles.tabActive : {}) }} onClick={() => setTab('custom')}>{t('reports.tabCustomReports')}</button>
        )}
      </div>

      {tab === 'history' && <ExecutionHistory templateId={active?.id} />}

      {tab === 'custom' && featureQueryBuilder && (
        <CustomReportsTab
          activeId={activeCustomId}
          onSelect={(id) => setActiveCustomId(id)}
        />
      )}

      {tab === 'run' && (
        <div style={styles.layout}>
          <aside style={styles.sidebar}>
            <div style={styles.sidebarHeader}>
              <span style={styles.sidebarTitle}>{t('reports.templatesTitle')}</span>
              <button type="button" onClick={() => setShowCreate(true)} style={styles.newBtn} title={t('reports.createTemplateTitle')}>+</button>
            </div>
            {templates.length === 0 && <p style={styles.muted}>{t('reports.noTemplates')}</p>}
            {templates.map((tmpl) => (
              <button
                type="button"
                key={tmpl.id}
                onClick={() => { setActive(tmpl); setShowCreate(false); }}
                style={{ ...styles.templateBtn, ...(active?.id === tmpl.id ? styles.templateBtnActive : {}) }}
              >
                <div style={styles.templateName}>{tmpl.name}</div>
                {tmpl.description && <div style={styles.templateDesc}>{tmpl.description}</div>}
              </button>
            ))}
          </aside>

          <main style={styles.main}>
            {showCreate && (
              <CreateTemplateForm
                queryKeys={queryKeys}
                onCreated={onCreated}
                onCancel={() => setShowCreate(false)}
              />
            )}
            {!showCreate && active && <ReportRunner template={active} />}
            {!showCreate && !active && (
              <div style={styles.empty}>
                <p style={styles.muted}>{t('reports.selectTemplate')}</p>
              </div>
            )}
          </main>
        </div>
      )}
    </div>
  );
}

// ─── Custom Reports Tab ───────────────────────────────────────────────────────

function CustomReportsTab({
  activeId,
  onSelect,
}: {
  activeId: string | null;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations('dashboardPages');
  const [search, setSearch] = useState('');
  const [selectedModel, setSelectedModel] = useState('');

  // Load published canvas-based reports with custom:* queryKey
  const customQuery = useQuery({
    queryKey: ['report-definitions', 'custom', 'published'],
    queryFn: async () => {
      const result = await listDefinitions({ limit: 100, status: 'published', kind: 'report' });
      return result.rows.filter((r) => r.queryKey?.startsWith('custom:'));
    },
  });

  const reports = customQuery.data ?? [];

  // Harvest unique models from all reports
  const allModels = Array.from(
    new Set(
      reports.flatMap((r) => r.tags)
    )
  ).sort();

  // Filter reports by search and model selection
  const filteredReports = reports.filter((r) => {
    const matchesSearch = r.name.toLowerCase().includes(search.toLowerCase()) ||
                          (r.description ?? '').toLowerCase().includes(search.toLowerCase());
    const matchesModel = !selectedModel || r.tags.includes(selectedModel);
    return matchesSearch && matchesModel;
  });

  // Auto-select the first report from the filtered list if none is active
  const firstId = filteredReports[0]?.id;
  const hasAutoSelected = useRef(false);
  useEffect(() => {
    if (!hasAutoSelected.current && !activeId && firstId) {
      hasAutoSelected.current = true;
      onSelect(firstId);
    }
  }, [firstId, activeId, onSelect]);

  if (customQuery.isPending) {
    return <p style={styles.muted}>{t('reports.customReports.loading')}</p>;
  }

  if (customQuery.isError) {
    return <p style={styles.error}>{t('reports.customReports.error')}</p>;
  }

  return (
    <div style={styles.layout}>
      {/* Sidebar list */}
      <aside style={styles.sidebar}>
        <div style={styles.sidebarHeader}>
          <span style={styles.sidebarTitle}>
            {t('reports.tabCustomReports')}
          </span>
          <Link href="/reports-builder" style={{ textDecoration: 'none' }}>
            <span style={styles.newBtn} title={t('reports.customReports.goToDesigner')}>
              <i className="pi pi-plus text-sm" />
            </span>
          </Link>
        </div>

        {/* Search & Model filters */}
        <div style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 8, borderBottom: '1px solid var(--color-border)' }}>
          <input
            type="text"
            placeholder={t('reports.customReports.searchPlaceholder')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={styles.paramInput}
          />
          {allModels.length > 0 && (
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              style={styles.paramInput}
            >
              <option value="">{t('reports.customReports.allModels')}</option>
              {allModels.map((model) => (
                <option key={model} value={model}>
                  {model.charAt(0).toUpperCase() + model.slice(1)}
                </option>
              ))}
            </select>
          )}
        </div>

        {filteredReports.length === 0 ? (
          <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <p style={styles.muted}>{t('reports.customReports.empty')}</p>
            <Link href="/reports-builder" style={styles.linkBtn}>
              {t('reports.customReports.goToDesigner')}
            </Link>
          </div>
        ) : (
          filteredReports.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onSelect(r.id)}
              style={{
                ...styles.templateBtn,
                ...(activeId === r.id ? styles.templateBtnActive : {}),
              }}
            >
              <div style={styles.templateName}>{r.name}</div>
              {r.description && (
                <div style={styles.templateDesc}>{r.description}</div>
              )}
              {r.tags.length > 0 && (
                <div style={{ marginTop: 4, fontSize: 11, color: 'var(--color-primary)', fontWeight: 500 }}>
                  {r.tags.map((m) => m.charAt(0).toUpperCase() + m.slice(1)).join(' + ')}
                </div>
              )}
            </button>
          ))
        )}
      </aside>

      {/* Main content — runner */}
      <main style={styles.main}>
        {activeId ? (
          <CustomReportRunner definitionId={activeId} />
        ) : (
          <div style={styles.empty}>
            <p style={styles.muted}>{t('reports.customReports.noSelection')}</p>
          </div>
        )}
      </main>
    </div>
  );
}

// ─── Execution history ────────────────────────────────────────────────────────

function ExecutionHistory({ templateId }: { templateId?: string }) {
  const t = useTranslations('dashboardPages');
  const [items, setItems] = useState<ExecutionItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchExecutions({ templateId })
      .then((data) => {
        if (cancelled) return;
        setItems(data.items);
        setNextCursor(data.nextCursor);
        setTotal(data.total);
      })
      .catch((e) => { if (!cancelled) setError((e as Error).message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [templateId]);

  function loadMore() {
    if (!nextCursor || loading) return;
    setLoading(true);
    fetchExecutions({ templateId, cursor: nextCursor })
      .then((data) => {
        setItems((prev) => [...prev, ...data.items]);
        setNextCursor(data.nextCursor);
        setTotal(data.total);
      })
      .catch((e) => setError((e as Error).message))
      .finally(() => setLoading(false));
  }

  if (error) return <p style={styles.error}>{error}</p>;

  return (
    <div style={styles.historyContainer}>
      <div style={styles.historyHeader}>
        <span style={styles.sidebarTitle}>{t('reports.tabHistory')}</span>
        <span style={styles.muted}>{t('reports.historyTotal', { count: total })}</span>
      </div>
      {loading && items.length === 0 && <p style={styles.muted}>{t('reports.loading')}</p>}
      {!loading && items.length === 0 && <p style={styles.muted}>{t('reports.noExecutions')}</p>}
      {items.length > 0 && (
        <table style={styles.historyTable}>
          <thead>
            <tr>
              <th style={styles.th}>{t('reports.historyColTemplate')}</th>
              <th style={styles.th}>{t('reports.historyColFormat')}</th>
              <th style={styles.th}>{t('reports.historyColRows')}</th>
              <th style={styles.th}>{t('reports.historyColDuration')}</th>
              <th style={styles.th}>{t('reports.historyColDate')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.id}>
                <td style={styles.td}>{item.templateName ?? item.templateId}</td>
                <td style={styles.td}>{item.format.toUpperCase()}</td>
                <td style={styles.td}>{item.rowCount ?? '—'}</td>
                <td style={styles.td}>{item.durationMs != null ? `${item.durationMs}ms` : '—'}</td>
                <td style={styles.td}>{new Date(item.createdAt).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {nextCursor && (
        <button type="button" onClick={loadMore} disabled={loading} style={styles.cancelBtn}>
          {loading ? t('reports.loading') : t('reports.loadMore')}
        </button>
      )}
    </div>
  );
}

// ─── Runner ──────────────────────────────────────────────────────────────────

type RunState =
  | { phase: 'idle' }
  | { phase: 'submitting' }
  | { phase: 'polling'; jobId: string; progress: number }
  | { phase: 'done'; html: string }
  | { phase: 'error'; message: string };

function ReportRunner({ template }: { template: ReportTemplate }) {
  const t = useTranslations('dashboardPages');
  const [params, setParams] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      template.parameters.map((p) => [p.name, String(p.default ?? '')]),
    ),
  );
  const [runState, setRunState] = useState<RunState>({ phase: 'idle' });
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: stopPolling is stable; cleanup on unmount
  useEffect(() => { return stopPolling; }, []);

  const startPolling = useCallback((jobId: string) => {
    stopPolling();
    pollRef.current = setInterval(async () => {
      try {
        const s: JobStatus = await pollJobStatus(jobId);
        if (s.status === 'pending') return;
        if (s.status === 'running') {
          setRunState({ phase: 'polling', jobId, progress: s.progress });
          return;
        }
        stopPolling();
        if (s.status === 'failed') {
          setRunState({ phase: 'error', message: s.error });
          return;
        }
        if (s.format === 'html') {
          setRunState({ phase: 'done', html: s.html });
        } else {
          window.location.href = buildDownloadUrl(jobId);
          setRunState({ phase: 'idle' });
        }
      } catch (e) {
        stopPolling();
        setRunState({ phase: 'error', message: e instanceof ApiError ? e.code : (e as Error).message });
      }
    }, 2000);
  }, [stopPolling]);

  async function onRun() {
    setRunState({ phase: 'submitting' });
    try {
      const { jobId } = await submitRenderJob(template.id, params);
      setRunState({ phase: 'polling', jobId, progress: 0 });
      startPolling(jobId);
    } catch (e) {
      setRunState({ phase: 'error', message: e instanceof ApiError ? e.code : (e as Error).message });
    }
  }

  async function onExport(format: 'csv' | 'xlsx') {
    setRunState({ phase: 'submitting' });
    try {
      const { jobId } = await submitExportJob(template.id, params, format);
      setRunState({ phase: 'polling', jobId, progress: 0 });
      startPolling(jobId);
    } catch (e) {
      setRunState({ phase: 'error', message: e instanceof ApiError ? e.code : (e as Error).message });
    }
  }

  function onPrint() {
    iframeRef.current?.contentWindow?.print();
  }

  const busy = runState.phase === 'submitting' || runState.phase === 'polling';

  const actions = (
    <div style={styles.runActions}>
      {template.parameters.length === 0 ? (
        <button type="button" onClick={onRun} style={styles.runBtn} disabled={busy}>
          {busy ? t('reports.runner.running') : t('reports.runner.run')}
        </button>
      ) : (
        <button type="submit" style={styles.runBtn} disabled={busy}>
          {busy ? t('reports.runner.running') : t('reports.runner.run')}
        </button>
      )}
      {runState.phase === 'done' && (
        <button type="button" onClick={onPrint} style={styles.printBtn}>{t('reports.runner.print')}</button>
      )}
      <button type="button" onClick={() => onExport('csv')} style={styles.exportBtn} disabled={busy}>CSV</button>
      <button type="button" onClick={() => onExport('xlsx')} style={styles.exportBtn} disabled={busy}>XLSX</button>
    </div>
  );

  const blobUrl = runState.phase === 'done'
    ? URL.createObjectURL(new Blob([runState.html], { type: 'text/html' }))
    : null;

  return (
    <div style={styles.runner}>
      <h2 style={styles.runnerTitle}>{template.name}</h2>
      {template.description && <p style={styles.runnerDesc}>{template.description}</p>}

      {template.parameters.length > 0 ? (
        <form
          onSubmit={(e) => { e.preventDefault(); void onRun(); }}
          style={styles.paramForm}
        >
          {template.parameters.map((p) => (
            <ParamField
              key={p.name}
              def={p}
              value={params[p.name] ?? ''}
              onChange={(v) => setParams((prev) => ({ ...prev, [p.name]: v }))}
            />
          ))}
          {actions}
        </form>
      ) : (
        actions
      )}

      {runState.phase === 'polling' && (
        <p style={styles.muted}>{t('reports.runner.running')} {runState.progress > 0 ? `${runState.progress}%` : ''}</p>
      )}
      {runState.phase === 'error' && (
        <p style={styles.error}>{runState.message}</p>
      )}
      {blobUrl && (
        <iframe
          ref={iframeRef}
          src={blobUrl}
          style={styles.iframe}
          title={`Report: ${template.name}`}
        />
      )}
    </div>
  );
}

function ParamField({
  def,
  value,
  onChange,
}: {
  def: ParamDef;
  value: string;
  onChange: (v: string) => void;
}) {
  const t = useTranslations('dashboardPages');
  return (
    <label style={styles.paramLabel}>
      <span>{def.label}{def.required && ' *'}</span>
      {def.type === 'boolean' ? (
        <select value={value} onChange={(e) => onChange(e.target.value)} style={styles.paramInput}>
          <option value="">—</option>
          <option value="true">{t('reports.boolYes')}</option>
          <option value="false">{t('reports.boolNo')}</option>
        </select>
      ) : (
        <input
          type={def.type === 'number' ? 'number' : 'text'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={def.required}
          style={styles.paramInput}
        />
      )}
    </label>
  );
}

// ─── Create template form ─────────────────────────────────────────────────────

function CreateTemplateForm({
  queryKeys,
  onCreated,
  onCancel,
}: {
  queryKeys: Array<{ key: string; label: string }>;
  onCreated: (tmpl: ReportTemplate) => void;
  onCancel: () => void;
}) {
  const t = useTranslations('dashboardPages');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [queryKey, setQueryKey] = useState(queryKeys[0]?.key ?? '');
  const [templateHtml, setTemplateHtml] = useState(DEFAULT_TEMPLATE);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await createTemplate({
        name,
        description: description || undefined,
        queryKey,
        parameters: [],
        template: templateHtml,
      });
      onCreated(result);
    } catch (e) {
      setError(e instanceof ApiError ? e.code : (e as Error).message);
      setBusy(false);
    }
  }

  const csrf = readCookie('ga10_csrf');

  return (
    <form onSubmit={onSubmit} style={styles.createForm}>
      <h2 style={styles.runnerTitle}>{t('reports.create.title')}</h2>

      <label style={styles.paramLabel}>
        {t('reports.create.nameLabel')}
        <input required value={name} onChange={(e) => setName(e.target.value)} style={styles.paramInput} />
      </label>

      <label style={styles.paramLabel}>
        {t('reports.create.descriptionLabel')}
        <input value={description} onChange={(e) => setDescription(e.target.value)} style={styles.paramInput} />
      </label>

      <label style={styles.paramLabel}>
        {t('reports.create.dataSourceLabel')}
        <select value={queryKey} onChange={(e) => setQueryKey(e.target.value)} style={styles.paramInput}>
          {queryKeys.map((q) => (
            <option key={q.key} value={q.key}>{q.label}</option>
          ))}
        </select>
      </label>

      <label style={styles.paramLabel}>
        {t('reports.create.templateLabel')}
        <textarea
          required
          value={templateHtml}
          onChange={(e) => setTemplateHtml(e.target.value)}
          rows={16}
          style={styles.textarea}
        />
      </label>

      {error && <p style={styles.error}>{error}</p>}

      {/* CSRF is handled by the client lib; shown here for transparency */}
      <input type="hidden" name="_csrf" value={csrf ?? ''} />

      <div style={styles.runActions}>
        <button type="button" onClick={onCancel} style={styles.cancelBtn} disabled={busy}>{t('reports.create.cancel')}</button>
        <button type="submit" style={styles.runBtn} disabled={busy}>
          {busy ? t('reports.create.saving') : t('reports.create.save')}
        </button>
      </div>
    </form>
  );
}

// ─── Default template ─────────────────────────────────────────────────────────

const DEFAULT_TEMPLATE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>{{title}}</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 32px; font-size: 14px; }
    h1 { font-size: 20px; }
    table { width: 100%; border-collapse: collapse; margin-top: 16px; }
    th { text-align: left; padding: 6px 8px; border-bottom: 2px solid #e5e7eb; }
    td { padding: 6px 8px; border-bottom: 1px solid #e5e7eb; }
    .footer { margin-top: 24px; color: #6b7280; font-size: 12px; }
  </style>
</head>
<body>
  <h1>DMS Documents</h1>
  <p>Total: {{total}} | Generated: {{generatedAt}}</p>
  <table>
    <thead>
      <tr>
        <th>Name</th><th>Category</th><th>Size (MB)</th><th>Type</th><th>Created</th>
      </tr>
    </thead>
    <tbody>
      {{#each rows}}
      <tr>
        <td>{{name}}</td>
        <td>{{category}}</td>
        <td>{{sizeMb}}</td>
        <td>{{mime}}</td>
        <td>{{createdAt}}</td>
      </tr>
      {{/each}}
    </tbody>
  </table>
  <p class="footer">Gallium — Tier 1 report</p>
</body>
</html>`;

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles: Record<string, React.CSSProperties> = {
  tabs: { display: 'flex', borderBottom: '1px solid var(--color-border)', background: 'var(--color-bg)' },
  tab: {
    background: 'transparent',
    borderTop: 'none',
    borderLeft: 'none',
    borderRight: 'none',
    borderBottomWidth: '2px',
    borderBottomStyle: 'solid',
    borderBottomColor: 'transparent',
    padding: '10px 18px',
    fontSize: 14,
    cursor: 'pointer',
    color: 'var(--color-muted)',
    fontWeight: 500,
  },
  tabActive: { borderBottomColor: 'var(--color-primary)', color: 'var(--color-fg)' },
  historyContainer: { padding: 24, display: 'flex', flexDirection: 'column', gap: 16 },
  historyHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  historyTable: { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
  th: { textAlign: 'left', padding: '8px 12px', borderBottom: '2px solid var(--color-border)', fontWeight: 600, fontSize: 13, color: 'var(--color-muted)' },
  td: { padding: '8px 12px', borderBottom: '1px solid var(--color-border)', fontSize: 14 },
  layout: { display: 'flex', gap: 0, minHeight: 'calc(100vh - 120px)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', overflow: 'hidden', background: 'var(--color-bg)' },
  sidebar: { width: 260, borderRight: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', flexShrink: 0, overflowY: 'auto' },
  sidebarHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid var(--color-border)' },
  sidebarTitle: { fontWeight: 600, fontSize: 14 },
  newBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', width: 26, height: 26, fontSize: 18, lineHeight: 1, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  templateBtn: { display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 'none', padding: '10px 16px', cursor: 'pointer', borderBottom: '1px solid var(--color-border)' },
  templateBtnActive: { background: 'color-mix(in srgb, var(--color-primary) 10%, transparent)' },
  templateName: { fontWeight: 500, fontSize: 14 },
  templateDesc: { color: 'var(--color-muted)', fontSize: 12, marginTop: 2 },
  main: { flex: 1, overflow: 'auto', padding: 24 },
  empty: { display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' },
  runner: { display: 'flex', flexDirection: 'column', gap: 16 },
  runnerTitle: { margin: 0, fontSize: 18, fontWeight: 600 },
  runnerDesc: { margin: 0, color: 'var(--color-muted)', fontSize: 14 },
  paramForm: { display: 'flex', flexDirection: 'column', gap: 10 },
  paramLabel: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14, color: 'var(--color-muted)' },
  paramInput: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '7px 10px', fontSize: 14, color: 'var(--color-fg)' },
  runActions: { display: 'flex', gap: 10, marginTop: 4 },
  runBtn: { background: 'var(--color-primary)', color: 'var(--color-primary-fg)', border: 'none', borderRadius: 'var(--radius)', padding: '8px 20px', fontSize: 14, fontWeight: 500, cursor: 'pointer' },
  printBtn: { background: 'transparent', color: 'var(--color-fg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 16px', fontSize: 14, cursor: 'pointer' },
  exportBtn: { background: 'transparent', color: 'var(--color-fg)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 16px', fontSize: 14, cursor: 'pointer', fontWeight: 500 },
  cancelBtn: { background: 'transparent', color: 'var(--color-muted)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 16px', fontSize: 14, cursor: 'pointer' },
  iframe: { width: '100%', height: 600, border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', marginTop: 8 },
  createForm: { display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 720 },
  textarea: { border: '1px solid var(--color-border)', borderRadius: 'var(--radius)', padding: '8px 10px', fontSize: 13, fontFamily: 'monospace', resize: 'vertical', color: 'var(--color-fg)' },
  muted: { color: 'var(--color-muted)', fontSize: 14, margin: 0 },
  error: { color: 'var(--color-danger)', fontSize: 13, background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', padding: '8px 10px', margin: 0 },
  linkBtn: { color: 'var(--color-primary)', fontSize: 13, textDecoration: 'underline', display: 'inline-block' },
};
