import { ApiError } from './auth';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  const c = readCookie('zn45_csrf');
  if (c) headers['x-csrf-token'] = c;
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

export interface ImportResult {
  success: boolean;
  totalRows: number;
  imported: number;
  skipped: number;
  errors: Array<{ row: number; message: string }>;
  warnings: Array<{ row: number; message: string }>;
  detectedColumns?: string[];
}

export async function detectColumns(csvContent: string): Promise<{
  detectedColumns: string[];
  suggestedMapping: Record<string, string>;
}> {
  return call('/api/catalogs/import?action=detect&csv=' + encodeURIComponent(csvContent.slice(0, 2000)));
}

export async function getImportTemplateFile(): Promise<void> {
  const a = document.createElement('a');
  a.href = '/api/catalogs/import?action=template';
  a.download = 'catalog-import-template.csv';
  a.click();
}

export async function executeImport(params: {
  catalogId: string;
  csvContent?: string;
  rows?: Array<Record<string, unknown>>;
  columnMapping: Record<string, string>;
  updateExisting: boolean;
  aiTranslate: boolean;
  sourceLang?: string;
  dryRun: boolean;
}): Promise<ImportResult> {
  return call('/api/catalogs/import', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}
