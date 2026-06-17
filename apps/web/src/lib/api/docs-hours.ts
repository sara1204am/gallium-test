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
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

// ── Document types (admin) ───────────────────────────────────────────────────
export interface DocType {
  id: string;
  name: string;
  description: string | null;
}
export const listDocTypes = () => api<{ rows: DocType[] }>('GET', '/api/admin/doc-types').then((r) => r.rows);
export const createDocType = (name: string, description?: string) =>
  api<DocType>('POST', '/api/admin/doc-types', { name, description });
export const deleteDocType = (id: string) => api<{ ok: true }>('DELETE', `/api/admin/doc-types/${id}`);

// ── Required docs management (center | service) ──────────────────────────────
export interface RequiredDocLink {
  id: string;
  dmsDefId: string;
  status: boolean;
  sortOrder: number;
  docDef: { id: string; name: string };
}
export const listRequiredDocs = (parent: 'centers' | 'services', parentId: string) =>
  api<{ rows: RequiredDocLink[] }>('GET', `/api/admin/${parent}/${parentId}/required-docs`).then((r) => r.rows);
export const attachRequiredDoc = (parent: 'centers' | 'services', parentId: string, dmsDefId: string) =>
  api<RequiredDocLink>('POST', `/api/admin/${parent}/${parentId}/required-docs`, { dmsDefId });
export const toggleRequiredDoc = (parent: 'centers' | 'services', parentId: string, linkId: string, enabled: boolean) =>
  api<RequiredDocLink>('PATCH', `/api/admin/${parent}/${parentId}/required-docs/${linkId}`, { enabled });
export const detachRequiredDoc = (parent: 'centers' | 'services', parentId: string, linkId: string) =>
  api<{ ok: true }>('DELETE', `/api/admin/${parent}/${parentId}/required-docs/${linkId}`);

// ── Beneficiary docs + hours ─────────────────────────────────────────────────
export interface RequiredDocStatus {
  dmsDefId: string;
  name: string;
  uploaded: boolean;
  sources: string[];
}
export interface ActivityEventRow {
  id: string;
  activityId: string;
  centerId: string | null;
  hours: string;
  hoursKind: string;
  eventDate: string;
  notes: string | null;
}
export interface HoursSummary {
  direct: number;
  indirect: number;
  total: number;
}

const b = (id: string) => `/api/beneficiaries/${encodeURIComponent(id)}`;
export const requiredDocsByBeneficiary = (bid: string) =>
  api<{ rows: RequiredDocStatus[] }>('GET', `${b(bid)}/required-docs`).then((r) => r.rows);
export const listActivityEvents = (bid: string) =>
  api<{ rows: ActivityEventRow[] }>('GET', `${b(bid)}/activity-events`).then((r) => r.rows);
export const hoursSummary = (bid: string) => api<HoursSummary>('GET', `${b(bid)}/activity-events/summary`);
export const logActivityEvent = (
  bid: string,
  input: { activityId: string; hours: number; hoursKind: 'direct' | 'indirect'; centerId?: string; notes?: string },
) => api<ActivityEventRow>('POST', `${b(bid)}/activity-events`, input);
