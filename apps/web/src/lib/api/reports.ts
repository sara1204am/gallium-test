import { ApiError } from './auth';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function call<T>(path: string, init: RequestInit = {}, opts: { csrf?: boolean } = {}): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (opts.csrf) {
    const c = readCookie('ga10_csrf');
    if (c) headers['x-csrf-token'] = c;
  }
  const res = await fetch(path, { ...init, credentials: 'include', headers });
  let body: unknown = null;
  const text = await res.text();
  if (text) {
    try { body = JSON.parse(text); } catch { body = text; }
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error');
  }
  return body as T;
}

export interface ParamDef {
  name: string;
  label: string;
  type: 'string' | 'number' | 'boolean';
  required: boolean;
  default?: string | number | boolean;
}

export interface ReportTemplate {
  id: string;
  name: string;
  description: string | null;
  queryKey: string;
  parameters: ParamDef[];
  active: boolean;
  createdAt: string;
}

export interface CreateTemplateInput {
  name: string;
  description?: string;
  queryKey: string;
  parameters: ParamDef[];
  template: string;
}

export type JobStatus =
  | { status: 'pending' }
  | { status: 'running'; progress: number }
  | { status: 'failed'; error: string }
  | { status: 'done'; format: 'html'; html: string }
  | { status: 'done'; format: 'csv' | 'xlsx'; filename: string };

export async function listTemplates(): Promise<{ templates: ReportTemplate[]; queryKeys: Array<{ key: string; label: string }> }> {
  return call('/api/reports');
}

export async function createTemplate(input: CreateTemplateInput): Promise<ReportTemplate> {
  return call('/api/reports', { method: 'POST', body: JSON.stringify(input) }, { csrf: true });
}

export async function submitRenderJob(
  id: string,
  params: Record<string, string>,
): Promise<{ jobId: string }> {
  return call(`/api/reports/${encodeURIComponent(id)}/render`, {
    method: 'POST',
    body: JSON.stringify(params),
  }, { csrf: true });
}

export async function submitExportJob(
  id: string,
  params: Record<string, string>,
  format: 'csv' | 'xlsx',
): Promise<{ jobId: string; filename: string }> {
  return call(`/api/reports/${encodeURIComponent(id)}/export`, {
    method: 'POST',
    body: JSON.stringify({ ...params, format }),
  }, { csrf: true });
}

export async function pollJobStatus(jobId: string): Promise<JobStatus> {
  return call(`/api/reports/jobs/${encodeURIComponent(jobId)}`);
}

export function buildDownloadUrl(jobId: string): string {
  return `/api/reports/jobs/${encodeURIComponent(jobId)}/download`;
}
