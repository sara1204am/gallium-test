// Typed fetch wrappers for the /api/dashboards surface (the Dashboard Builder
// client data layer). Every backend route returns a WRAPPED envelope (never a
// bare array); each wrapper here unwraps it and returns the inner payload.
// Mutations + widget-data attach the `x-csrf-token` header read from the
// `ga10_csrf` cookie, following the call() idiom used across the api modules.

import { ApiError, call, getCsrfToken } from './client';
import type {
  AiWidgetRequestSchemaType,
  AiWidgetSpec,
  ChartData,
  DashboardConfig,
  DashboardDTO,
  DashboardLayout,
  FeedData,
  KpiData,
  ListData,
  WidgetType,
} from '@ga10/shared';

export { ApiError };
export type {
  DashboardDTO,
  DashboardConfig,
  DashboardLayout,
  WidgetInstance,
  WidgetType,
  WidgetSize,
  KpiData,
  ListData,
  ChartData,
  FeedData,
} from '@ga10/shared';

/** Build the CSRF header object for mutating requests. */
function csrfHeaders(): Record<string, string> {
  const token = getCsrfToken();
  return token ? { 'x-csrf-token': token } : {};
}

// ─── Inputs ───────────────────────────────────────────────────────────────────

/** `POST /api/dashboards` body. */
export interface CreateDashboardInput {
  name: string;
  icon?: string;
  template?: 'blank' | 'summary' | 'operations';
}

/** `PATCH /api/dashboards/:id` body — the autosave payload (all optional). */
export interface PatchDashboardInput {
  name?: string;
  icon?: string;
  config?: DashboardConfig;
  layout?: DashboardLayout;
}

/** P2-reserved scoping/filter overrides for widget-data. */
export interface WidgetDataFilters {
  dateRange?: [string, string];
  officeId?: string;
}

/** `POST /api/dashboards/widget-data` body. */
export interface FetchWidgetDataInput {
  source: WidgetType;
  config?: Record<string, unknown>;
  filters?: WidgetDataFilters;
}

/** The discriminated payload returned by the widget-data resolver. */
export type WidgetData = KpiData | ListData | ChartData | FeedData;

// ─── List / detail ─────────────────────────────────────────────────────────────

export async function listDashboards(): Promise<DashboardDTO[]> {
  const { dashboards } = await call<{ dashboards: DashboardDTO[] }>('/api/dashboards');
  return dashboards;
}

export async function getDashboard(id: string): Promise<DashboardDTO> {
  const { dashboard } = await call<{ dashboard: DashboardDTO }>(`/api/dashboards/${id}`);
  return dashboard;
}

// ─── Mutations ──────────────────────────────────────────────────────────────────

export async function createDashboard(input: CreateDashboardInput): Promise<DashboardDTO> {
  const { dashboard } = await call<{ dashboard: DashboardDTO }>('/api/dashboards', {
    method: 'POST',
    body: JSON.stringify(input),
    headers: csrfHeaders(),
  });
  return dashboard;
}

export async function patchDashboard(id: string, patch: PatchDashboardInput): Promise<DashboardDTO> {
  const { dashboard } = await call<{ dashboard: DashboardDTO }>(`/api/dashboards/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
    headers: csrfHeaders(),
  });
  return dashboard;
}

export async function deleteDashboard(id: string): Promise<void> {
  await call<{ ok: true }>(`/api/dashboards/${id}`, {
    method: 'DELETE',
    headers: csrfHeaders(),
  });
}

export async function duplicateDashboard(id: string): Promise<DashboardDTO> {
  const { dashboard } = await call<{ dashboard: DashboardDTO }>(`/api/dashboards/${id}/duplicate`, {
    method: 'POST',
    body: '{}',
    headers: csrfHeaders(),
  });
  return dashboard;
}

export async function reorderDashboards(orderedIds: string[]): Promise<void> {
  await call<{ ok: true }>('/api/dashboards/reorder', {
    method: 'POST',
    body: JSON.stringify({ orderedIds }),
    headers: csrfHeaders(),
  });
}

// ─── Widget data ────────────────────────────────────────────────────────────────

export async function fetchWidgetData(input: FetchWidgetDataInput): Promise<WidgetData> {
  const { data } = await call<{ data: WidgetData }>('/api/dashboards/widget-data', {
    method: 'POST',
    body: JSON.stringify(input),
    headers: csrfHeaders(),
  });
  return data;
}

// ─── AI widget generation (server fallback) ──────────────────────────────────────

/**
 * Server-side AI widget generation (the heuristic fallback). The modal's PRIMARY
 * path is the client `generateWidgetSpec` (which tries `window.claude` first);
 * this route exists for parity / future real-model generation. Returns the
 * `aiSpecSchema`-validated spec.
 */
export async function generateAiWidget(input: AiWidgetRequestSchemaType): Promise<AiWidgetSpec> {
  const { spec } = await call<{ spec: AiWidgetSpec }>('/api/dashboards/ai-widget', {
    method: 'POST',
    body: JSON.stringify(input),
    headers: csrfHeaders(),
  });
  return spec;
}
