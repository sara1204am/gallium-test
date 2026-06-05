// Report Designer — client API surface for the cross-area endpoints.
//
// These functions call the live report endpoints (`/api/reports/data-sources`,
// `/api/reports/templates`, `/api/reports/definitions/[id]/preview`,
// `/api/reports/ai/suggest-layout`). Each one degrades gracefully: if the
// endpoint fails, it falls back to a `ReportCanvas`-contract-valid mock so the
// designer stays usable (offline, transient errors, tests).

import {
  reportCanvasSchema,
  type ColumnMeta,
  type ReportCanvas,
} from '@ga10/shared';
import { ApiError } from './auth';
import { blankCanvas } from './report-definition';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function tryCall<T>(
  path: string,
  init: RequestInit = {},
  csrf = false,
): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(init.headers as Record<string, string>),
  };
  if (csrf) {
    const c = readCookie('ga10_csrf');
    if (c) headers['x-csrf-token'] = c;
  }
  const res = await fetch(path, { ...init, credentials: 'include', headers });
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

// ─── Data sources ────────────────────────────────────────────────────────────

/** A bindable data source the designer can attach to a canvas. */
export interface DataSourceMeta {
  /** `runner.ts` whitelist query key. */
  queryKey: string;
  /** i18n-or-literal human label. */
  label: string;
  /** Bindable column descriptors (REPORT_DESIGNER §6). */
  columns: ColumnMeta[];
}

// Offline fallback — mirrors the `runner.ts` whitelist (beneficiary-list,
// office-list, dms-stats). Served only when `/api/reports/data-sources` fails.
const MOCK_DATA_SOURCES: DataSourceMeta[] = [
  {
    queryKey: 'beneficiary-list',
    label: 'Beneficiaries',
    columns: [
      { key: 'fullName', label: 'Full name', dataType: 'string' },
      { key: 'office', label: 'Office', dataType: 'string' },
      { key: 'status', label: 'Status', dataType: 'string' },
      { key: 'gradeLevel', label: 'Grade level', dataType: 'number', aggregatable: true },
      { key: 'enrolledAt', label: 'Enrolled at', dataType: 'date' },
    ],
  },
  {
    queryKey: 'office-list',
    label: 'Offices',
    columns: [
      { key: 'name', label: 'Name', dataType: 'string' },
      { key: 'code', label: 'Code', dataType: 'string' },
      { key: 'beneficiaryCount', label: 'Beneficiaries', dataType: 'number', aggregatable: true },
      { key: 'region', label: 'Region', dataType: 'string' },
    ],
  },
  {
    queryKey: 'dms-stats',
    label: 'Document statistics',
    columns: [
      { key: 'category', label: 'Category', dataType: 'string' },
      { key: 'documentCount', label: 'Documents', dataType: 'number', aggregatable: true },
      { key: 'totalSize', label: 'Total size', dataType: 'number', aggregatable: true },
    ],
  },
  // REQ-19: Form Engine response datasource. The backend resolver maps these
  // columns onto `form_response` joined to `form_field_value` for fast
  // option/numeric aggregations.
  {
    queryKey: 'form-responses',
    label: 'Form responses',
    columns: [
      { key: 'formSlug', label: 'Form', dataType: 'string' },
      { key: 'status', label: 'Status', dataType: 'string' },
      { key: 'recordModel', label: 'Record model', dataType: 'string' },
      { key: 'submittedAt', label: 'Submitted at', dataType: 'date' },
      { key: 'responseCount', label: 'Responses', dataType: 'number', aggregatable: true },
    ],
  },
];

/** List the bindable data sources (`runner.ts` whitelist + `ColumnMeta`). */
export async function listDataSources(): Promise<DataSourceMeta[]> {
  try {
    return await tryCall<DataSourceMeta[]>('/api/reports/data-sources');
  } catch {
    return MOCK_DATA_SOURCES;
  }
}

// ─── Templates ───────────────────────────────────────────────────────────────

/** A predefined report template the gallery can clone. */
export interface ReportTemplateMeta {
  id: string;
  name: string;
  description: string;
  queryKey: string;
  canvas: ReportCanvas;
}

function mockTemplate(
  id: string,
  name: string,
  description: string,
  queryKey: string,
): ReportTemplateMeta {
  const canvas = blankCanvas();
  canvas.dataSources = [{ id: 'main', queryKey }];
  const detail = canvas.bands.find((b) => b.kind === 'detail');
  if (detail) detail.repeatsOver = 'main';
  return { id, name, description, queryKey, canvas };
}

// Offline fallback — one template per data source. Served only when
// `/api/reports/templates` fails.
const MOCK_TEMPLATES: ReportTemplateMeta[] = [
  mockTemplate(
    'tpl-beneficiary-roster',
    'Beneficiary roster',
    'A table of beneficiaries grouped by office.',
    'beneficiary-list',
  ),
  mockTemplate(
    'tpl-office-directory',
    'Office directory',
    'A directory of offices with beneficiary counts.',
    'office-list',
  ),
  mockTemplate(
    'tpl-dms-summary',
    'DMS activity summary',
    'KPIs and a chart over document statistics.',
    'dms-stats',
  ),
];

/** List the predefined report templates (`GET /api/reports/templates`). */
export async function listReportTemplates(): Promise<ReportTemplateMeta[]> {
  try {
    return await tryCall<ReportTemplateMeta[]>('/api/reports/templates');
  } catch {
    return MOCK_TEMPLATES;
  }
}

// ─── Live preview ────────────────────────────────────────────────────────────

/**
 * Render the in-editor canvas to preview HTML via
 * `POST /api/reports/definitions/[id]/preview` (server `definition.renderer.ts`).
 * On failure, returns a structural HTML stand-in so the preview pane stays
 * meaningful.
 */
export async function renderPreview(
  definitionId: string,
  canvas: ReportCanvas,
): Promise<string> {
  try {
    const res = await tryCall<{ html: string }>(
      `/api/reports/definitions/${encodeURIComponent(definitionId)}/preview`,
      { method: 'POST', body: JSON.stringify({ canvas }) },
      true,
    );
    return res.html;
  } catch {
    return mockPreviewHtml(canvas);
  }
}

function mockPreviewHtml(canvas: ReportCanvas): string {
  const bands = canvas.bands
    .map((b) => {
      const els = b.elements
        .map(
          (el) =>
            `<div style="position:absolute;left:${el.x}px;top:${el.y}px;` +
            `width:${el.w}px;height:${el.h}px;border:1px dashed #94a3b8;` +
            `font:11px sans-serif;color:#475569;padding:2px;box-sizing:border-box">` +
            `${el.type}</div>`,
        )
        .join('');
      return (
        `<section style="position:relative;height:${b.height}px;` +
        `border-bottom:1px solid #e2e8f0">` +
        `<span style="position:absolute;right:4px;top:2px;font:9px sans-serif;` +
        `color:#cbd5e1;text-transform:uppercase">${b.kind}</span>${els}</section>`
      );
    })
    .join('');
  return (
    `<!doctype html><html><body style="margin:0;font-family:sans-serif">` +
    `<div style="max-width:${canvas.page.orientation === 'portrait' ? 794 : 1123}px;` +
    `margin:16px auto;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.1)">` +
    `${bands}</div></body></html>`
  );
}

// ─── AI suggest-layout ───────────────────────────────────────────────────────

/**
 * Ask the AI agent to propose a canvas for a data source via
 * `POST /api/reports/ai/suggest-layout` (prompt P-RD-1). The endpoint needs the
 * data source's `ColumnMeta`, so this resolves it from {@link listDataSources}
 * first. Output is always validated against `reportCanvasSchema`; an invalid or
 * failed response falls back to a deterministic suggested canvas.
 */
export async function suggestLayout(queryKey: string): Promise<ReportCanvas> {
  let raw: unknown;
  try {
    const sources = await listDataSources();
    const columns = sources.find((s) => s.queryKey === queryKey)?.columns ?? [];
    raw = await tryCall<{ canvas: unknown }>(
      '/api/reports/ai/suggest-layout',
      { method: 'POST', body: JSON.stringify({ queryKey, columns }) },
      true,
    ).then((r) => r.canvas);
  } catch {
    raw = mockSuggestedCanvas(queryKey);
  }
  const parsed = reportCanvasSchema.safeParse(raw);
  return parsed.success ? parsed.data : blankCanvas();
}

function mockSuggestedCanvas(queryKey: string): ReportCanvas {
  const canvas = blankCanvas();
  canvas.dataSources = [{ id: 'main', queryKey }];
  const ds = MOCK_DATA_SOURCES.find((d) => d.queryKey === queryKey);
  const cols = ds?.columns ?? [];
  const firstCol = cols[0]?.key ?? 'name';
  const aggCol = cols.find((c) => c.aggregatable)?.key;

  const title = canvas.bands.find((b) => b.kind === 'title');
  if (title) {
    title.elements = [
      {
        id: crypto.randomUUID(),
        type: 'label',
        x: 24,
        y: 24,
        w: 360,
        h: 32,
        text: ds?.label ?? queryKey,
        style: { fontSize: 22, fontWeight: 'bold' },
      },
    ];
  }
  const summary = canvas.bands.find((b) => b.kind === 'summary');
  if (summary && aggCol) {
    canvas.variables = [
      {
        name: 'total',
        expr: { kind: 'aggregate', fn: 'count', dataSourceId: 'main' },
        scope: 'report',
      },
    ];
    summary.elements = [
      {
        id: crypto.randomUUID(),
        type: 'kpi',
        x: 24,
        y: 16,
        w: 180,
        h: 80,
        binding: { variable: 'total' },
        label: 'Total',
      },
      {
        id: crypto.randomUUID(),
        type: 'chart',
        x: 224,
        y: 16,
        w: 360,
        h: 200,
        chartType: 'bar',
        dataSourceId: 'main',
        categoryColumn: firstCol,
        valueColumns: [aggCol],
      },
    ];
  }
  const detail = canvas.bands.find((b) => b.kind === 'detail');
  if (detail) {
    detail.repeatsOver = 'main';
    detail.elements = [
      {
        id: crypto.randomUUID(),
        type: 'table',
        x: 24,
        y: 8,
        w: 540,
        h: 28,
        dataSourceId: 'main',
        columns: cols.slice(0, 4).map((c) => ({
          column: c.key,
          header: c.label,
        })),
      },
    ];
  }
  return canvas;
}
