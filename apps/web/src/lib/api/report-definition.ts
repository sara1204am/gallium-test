import {
  reportCanvasSchema,
  type ReportCanvas,
  type ReportDefinitionKind,
} from '@ga10/shared';
import { ApiError } from './auth';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function call<T>(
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

/**
 * A stored report definition row. The `canvas` JSON column carries the
 * canonical, versioned {@link ReportCanvas} (`@ga10/shared`) — superseding the
 * loose `text|table|chart` `CanvasElement` shape the primitive builder used.
 */
export interface ReportDefinition {
  id: string;
  name: string;
  description: string | null;
  queryKey: string;
  canvas: ReportCanvas;
  /** `report` vs `template` — drives the gallery filter (REPORT_DESIGNER §9). */
  kind: ReportDefinitionKind;
  /** Free-form gallery tags. */
  tags: string[];
  /** Optional MinIO object key for a gallery thumbnail. */
  thumbnail: string | null;
  status: string;
  version: number;
  createdBy: string;
  createdAt: string;
  updatedAt: number;
}

export interface ReportDefinitionListResult {
  rows: ReportDefinition[];
  nextCursor?: string;
  total: number;
}

/**
 * Coerce a raw API row's `canvas` field into a valid {@link ReportCanvas}.
 * The server may still return a legacy/loose canvas for old rows; we parse it
 * through the Zod schema and fall back to a blank canvas when it does not
 * validate, so the designer never crashes on stale data.
 */
export function parseDefinition(raw: unknown): ReportDefinition {
  const row = raw as Record<string, unknown>;
  const canvasResult = reportCanvasSchema.safeParse(row.canvas);
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    description: (row.description as string | null) ?? null,
    queryKey: String(row.queryKey ?? ''),
    canvas: canvasResult.success ? canvasResult.data : blankCanvas(),
    kind: (row.kind as ReportDefinitionKind) ?? 'report',
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    thumbnail: (row.thumbnail as string | null) ?? null,
    status: String(row.status ?? 'draft'),
    version: Number(row.version ?? 1),
    createdBy: String(row.createdBy ?? ''),
    createdAt: String(row.createdAt ?? ''),
    updatedAt: Number(row.updatedAt ?? 0),
  };
}

/** A fresh, empty banded canvas — the "start blank" baseline. */
export function blankCanvas(): ReportCanvas {
  return {
    schemaVersion: 1,
    page: {
      size: 'A4',
      orientation: 'portrait',
      margins: { top: 40, right: 40, bottom: 40, left: 40 },
    },
    dataSources: [],
    variables: [],
    bands: [
      { kind: 'title', height: 96, elements: [] },
      { kind: 'pageHeader', height: 56, elements: [] },
      { kind: 'detail', height: 40, elements: [] },
      { kind: 'summary', height: 120, elements: [] },
      { kind: 'pageFooter', height: 40, elements: [] },
    ],
  };
}

export async function listDefinitions(
  opts: { cursor?: string; limit?: number; status?: string; kind?: ReportDefinitionKind } = {},
): Promise<ReportDefinitionListResult> {
  const p = new URLSearchParams();
  if (opts.cursor) p.set('cursor', opts.cursor);
  if (opts.limit) p.set('limit', String(opts.limit));
  if (opts.status) p.set('status', opts.status);
  if (opts.kind) p.set('kind', opts.kind);
  const res = await call<{ rows: unknown[]; nextCursor?: string; total: number }>(
    `/api/reports/definitions${p.toString() ? `?${p}` : ''}`,
  );
  return {
    rows: res.rows.map(parseDefinition),
    nextCursor: res.nextCursor,
    total: res.total,
  };
}

export async function getDefinition(id: string): Promise<ReportDefinition> {
  return parseDefinition(
    await call<unknown>(`/api/reports/definitions/${encodeURIComponent(id)}`),
  );
}

export interface CreateDefinitionInput {
  name: string;
  description?: string;
  queryKey: string;
  canvas: ReportCanvas;
  kind?: ReportDefinitionKind;
  tags?: string[];
}

export async function createDefinition(
  input: CreateDefinitionInput,
): Promise<ReportDefinition> {
  return parseDefinition(
    await call<unknown>(
      '/api/reports/definitions',
      { method: 'POST', body: JSON.stringify(input) },
      true,
    ),
  );
}

export type UpdateDefinitionInput = Partial<{
  name: string;
  description: string;
  queryKey: string;
  canvas: ReportCanvas;
  tags: string[];
}>;

export async function updateDefinition(
  id: string,
  input: UpdateDefinitionInput,
): Promise<ReportDefinition> {
  return parseDefinition(
    await call<unknown>(
      `/api/reports/definitions/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(input) },
      true,
    ),
  );
}

export async function publishDefinition(id: string): Promise<ReportDefinition> {
  return parseDefinition(
    await call<unknown>(
      `/api/reports/definitions/${encodeURIComponent(id)}/publish`,
      { method: 'POST', body: '{}' },
      true,
    ),
  );
}

export async function deleteDefinition(id: string): Promise<{ ok: boolean }> {
  return call(
    `/api/reports/definitions/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    true,
  );
}

export async function getDefinitionHistory(
  id: string,
): Promise<Array<{ id: string; version: number; name: string; savedBy: string; savedAt: string }>> {
  return call(`/api/reports/definitions/${encodeURIComponent(id)}/history`);
}
