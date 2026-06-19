// Client-side API helpers for the outcome measurement domain.
// Mirrors server DTOs — keep in sync with outcome.service.ts.

export interface IndicatorRow {
  id: string;
  code: string;
  name: string;
  nameTranslations: unknown;
  domain: string | null;
  scaleId: string;
  /** Resolved from the measurement_scale join; prefer scaleName, fall back to scaleCode, then scaleId. */
  scaleCode?: string;
  scaleName?: string;
  status: boolean;
}

export interface ScaleRow {
  id: string;
  code: string;
  name: string;
  nameTranslations: unknown;
  kind: string;
}

export interface ScaleOptionRow {
  id: string;
  scaleId: string;
  code: string;
  label: string;
  labelTranslations: unknown;
  rank: number | null;
  isNA: boolean;
  sortOrder: number;
}

export interface ScaleWithOptions extends ScaleRow {
  options: ScaleOptionRow[];
}

export interface BindingRow {
  id: string;
  formDefinitionId: string;
  fieldName: string;
  indicatorId: string;
  scaleId: string;
  valueMap: Record<string, string> | null;
}

export interface MeasurementDto {
  id: string;
  indicatorId: string;
  indicatorCode: string;
  indicatorName: string;
  scaleId: string;
  scaleCode: string;
  valueNum: number | null;
  valueCode: string | null;
  measuredOn: string;
  sourceFieldName: string;
  sourceFormDefinitionId: string | null;
}

export interface TrendPoint {
  measuredOn: string;
  valueNum: number | null;
  valueCode: string | null;
}

export interface IndicatorTrend {
  indicatorId: string;
  indicatorCode: string;
  indicatorName: string;
  scaleId: string;
  scaleCode: string;
  points: TrendPoint[];
  initial: TrendPoint | null;
  latest: TrendPoint | null;
  delta: number | null;
}

export interface BeneficiarySummaryItem {
  indicatorId: string;
  indicatorCode: string;
  indicatorName: string;
  latestValueCode: string | null;
  latestMeasuredOn: string | null;
  count: number;
}

export interface ScaleOptionCreateBody {
  code: string;
  label: string;
  labelTranslations?: Record<string, string> | null;
  rank?: number | null;
  isNA?: boolean;
  sortOrder: number;
}

export interface ScaleOptionUpdateBody {
  label?: string;
  labelTranslations?: Record<string, string> | null;
  rank?: number | null;
  isNA?: boolean;
  sortOrder?: number;
}

export interface IndicatorCreateBody {
  code: string;
  name: string;
  nameTranslations?: Record<string, string> | null;
  domain?: string | null;
  scaleId: string;
  status?: boolean;
}

export interface BindingCreateBody {
  formDefinitionId: string;
  fieldName: string;
  indicatorId: string;
  scaleId: string;
  valueMap?: Record<string, string> | null;
}

// ── Internal helpers ──────────────────────────────────────────────────────────

function getCsrf(): string {
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === 'ga10_csrf') return decodeURIComponent(rest.join('='));
  }
  return '';
}

async function api<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers: { 'content-type': 'application/json', 'x-csrf-token': getCsrf() },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) {
    let msg = `${method} ${url} failed (${res.status})`;
    try {
      const j = await res.json();
      if (j?.error) msg = typeof j.error === 'string' ? j.error : JSON.stringify(j.error);
    } catch { /* ignore */ }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

// ── Scale options ─────────────────────────────────────────────────────────────

export const createScaleOption = (scaleId: string, body: ScaleOptionCreateBody) =>
  api<ScaleOptionRow>('POST', `/api/admin/measurement-scales/${scaleId}/options`, body);

export const updateScaleOption = (scaleId: string, optionId: string, body: ScaleOptionUpdateBody) =>
  api<ScaleOptionRow>('PUT', `/api/admin/measurement-scales/${scaleId}/options/${optionId}`, body);

export const deleteScaleOption = (scaleId: string, optionId: string) =>
  api<{ ok: true }>('DELETE', `/api/admin/measurement-scales/${scaleId}/options/${optionId}`);

// ── Indicators ────────────────────────────────────────────────────────────────

export const listIndicators = (opts?: {
  cursor?: string;
  limit?: number;
  search?: string;
}) => {
  const params = new URLSearchParams();
  if (opts?.cursor) params.set('cursor', opts.cursor);
  if (opts?.limit != null) params.set('limit', String(opts.limit));
  if (opts?.search) params.set('search', opts.search);
  const qs = params.toString();
  return api<{ rows: IndicatorRow[]; nextCursor?: string; total: number }>(
    'GET',
    `/api/admin/indicators${qs ? `?${qs}` : ''}`,
  );
};

export const getIndicator = (id: string) =>
  api<IndicatorRow>('GET', `/api/admin/indicators/${id}`);

export const createIndicator = (body: IndicatorCreateBody) =>
  api<IndicatorRow>('POST', '/api/admin/indicators', body);

export const updateIndicator = (id: string, body: Partial<IndicatorCreateBody>) =>
  api<IndicatorRow>('PUT', `/api/admin/indicators/${id}`, body);

export const deleteIndicator = (id: string) =>
  api<{ ok: true }>('DELETE', `/api/admin/indicators/${id}`);

// ── Scales ────────────────────────────────────────────────────────────────────

export const listScales = () =>
  api<{ rows: ScaleRow[] }>('GET', '/api/admin/measurement-scales');

export const getScale = (id: string) =>
  api<ScaleWithOptions>('GET', `/api/admin/measurement-scales/${id}`);

// ── Bindings ──────────────────────────────────────────────────────────────────

export const listBindings = (opts?: {
  formDefinitionId?: string;
  cursor?: string;
  limit?: number;
}) => {
  const params = new URLSearchParams();
  if (opts?.formDefinitionId) params.set('formDefinitionId', opts.formDefinitionId);
  if (opts?.cursor) params.set('cursor', opts.cursor);
  if (opts?.limit != null) params.set('limit', String(opts.limit));
  const qs = params.toString();
  return api<{ rows: BindingRow[]; nextCursor?: string; total: number }>(
    'GET',
    `/api/admin/indicator-bindings${qs ? `?${qs}` : ''}`,
  );
};

export const getBinding = (id: string) =>
  api<BindingRow>('GET', `/api/admin/indicator-bindings/${id}`);

export const createBinding = (body: BindingCreateBody) =>
  api<BindingRow>('POST', '/api/admin/indicator-bindings', body);

export const updateBinding = (
  id: string,
  body: Partial<Omit<BindingCreateBody, 'formDefinitionId'>>,
) => api<BindingRow>('PUT', `/api/admin/indicator-bindings/${id}`, body);

export const deleteBinding = (id: string) =>
  api<{ ok: true }>('DELETE', `/api/admin/indicator-bindings/${id}`);

// ── Beneficiary measurements ──────────────────────────────────────────────────

export const listBeneficiaryMeasurements = (
  beneficiaryId: string,
  opts?: { indicatorId?: string },
) => {
  const params = new URLSearchParams();
  if (opts?.indicatorId) params.set('indicatorId', opts.indicatorId);
  const qs = params.toString();
  return api<{ rows: MeasurementDto[] }>(
    'GET',
    `/api/beneficiaries/${beneficiaryId}/measurements${qs ? `?${qs}` : ''}`,
  );
};
