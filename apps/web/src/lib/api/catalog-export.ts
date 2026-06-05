import { ApiError } from './auth';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export interface ExportParams {
  catalogIds: string[];
  format: 'csv' | 'xlsx' | 'json';
  includeTranslations: boolean;
  includeHierarchy: boolean;
  includeInactive: boolean;
  includeMetadata: boolean;
  combined: boolean;
}

export async function exportCatalogs(params: ExportParams): Promise<void> {
  const c = readCookie('ga10_csrf');

  const res = await fetch('/api/catalogs/export', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'content-type': 'application/json',
      ...(c ? { 'x-csrf-token': c } : {}),
    },
    body: JSON.stringify(params),
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = (body as { error?: { code?: string } })?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error');
  }

  if (params.format === 'json') {
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = params.combined ? 'catalogs-export.json' : 'catalog-export.json';
    a.click();
    URL.revokeObjectURL(url);
    return;
  }

  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') ?? '';
  const match = disposition.match(/filename="?(.+?)"?$/);
  const fileName = match?.[1] ?? `catalog-export.${params.format}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
