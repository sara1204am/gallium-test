// Typed fetch wrappers for the /api/admin/alerts surface, plus the recipient
// picker's data sources (users / roles / offices search). Mutations attach the
// `x-csrf-token` header read from the `zn45_csrf` cookie, following the call()
// idiom used across the api modules.

import { ApiError, call, getCsrfToken } from './client';
import type {
  AlertRecipientInput,
  AlertRow,
  AlertTemplateRow,
} from '@ga10/shared';

export { ApiError };
export type {
  AlertRecipientInput,
  AlertRecipientType,
  AlertRow,
  AlertUserRow,
  AlertTemplateRow,
  AlertStatus,
} from '@ga10/shared';
export { alertStatus, ALERT_TYPE_KEYS, ALERT_PRIORITY_KEYS } from '@ga10/shared';

// Re-export the recipient data-source helpers + their row types so the
// RecipientPicker imports everything alert-related from one module.
export {
  listAdminUsers,
  listRoles,
  type AdminUserRow,
  type RoleRow,
} from './admin-user';
export { listOffices, type OfficeRow } from './office';

/** Build the CSRF header object for mutating requests. */
function csrfHeaders(): Record<string, string> {
  const token = getCsrfToken();
  return token ? { 'x-csrf-token': token } : {};
}

// ─── Inputs ─────────────────────────────────────────────────────────────────

export interface AlertCreateInput {
  title: string;
  content: string;
  type: number;
  priority: number;
  scheduledAt?: string | null;
  recipients: AlertRecipientInput[];
}

export type AlertEditInput = Partial<AlertCreateInput>;

export interface AlertListParams {
  cursor?: string;
  limit?: number;
  type?: number;
  priority?: number;
  /** Filters by sent flag; omitted = all statuses. */
  sent?: boolean;
  search?: string;
}

export interface AlertListResult {
  rows: AlertRow[];
  nextCursor: string | null;
}

// ─── List / detail ────────────────────────────────────────────────────────────

export async function listAlerts(params: AlertListParams = {}): Promise<AlertListResult> {
  const q = new URLSearchParams();
  if (params.cursor) q.set('cursor', params.cursor);
  if (params.limit !== undefined) q.set('limit', String(params.limit));
  if (params.type !== undefined) q.set('type', String(params.type));
  if (params.priority !== undefined) q.set('priority', String(params.priority));
  if (params.sent !== undefined) q.set('sent', String(params.sent));
  if (params.search) q.set('search', params.search);
  return call(`/api/admin/alerts?${q.toString()}`);
}

export async function getAlert(id: string): Promise<AlertRow> {
  return call(`/api/admin/alerts/${id}`);
}

// ─── Mutations ──────────────────────────────────────────────────────────────

export async function createAlert(data: AlertCreateInput): Promise<AlertRow> {
  return call(`/api/admin/alerts`, {
    method: 'POST',
    body: JSON.stringify(data),
    headers: csrfHeaders(),
  });
}

export async function editAlert(id: string, data: AlertEditInput): Promise<AlertRow> {
  return call(`/api/admin/alerts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
    headers: csrfHeaders(),
  });
}

export async function deleteAlert(id: string): Promise<void> {
  await call(`/api/admin/alerts/${id}`, { method: 'DELETE', headers: csrfHeaders() });
}

export async function sendAlert(id: string): Promise<AlertRow> {
  return call(`/api/admin/alerts/${id}/send`, {
    method: 'POST',
    body: '{}',
    headers: csrfHeaders(),
  });
}

export async function markAlertRead(id: string): Promise<{ ok: true }> {
  return call(`/api/admin/alerts/${id}/read`, {
    method: 'POST',
    body: '{}',
    headers: csrfHeaders(),
  });
}

export async function bulkDeleteAlerts(ids: string[]): Promise<{ ok: true; deleted: number }> {
  return call(`/api/admin/alerts/bulk-delete`, {
    method: 'POST',
    body: JSON.stringify({ ids }),
    headers: csrfHeaders(),
  });
}

export async function bulkMarkAlertsRead(ids: string[]): Promise<{ ok: true }> {
  return call(`/api/admin/alerts/bulk-read`, {
    method: 'POST',
    body: JSON.stringify({ ids }),
    headers: csrfHeaders(),
  });
}

export async function listAlertTemplates(): Promise<AlertTemplateRow[]> {
  return call(`/api/admin/alert-templates`);
}
