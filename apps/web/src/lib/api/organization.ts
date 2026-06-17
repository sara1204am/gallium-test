import { createListFetcher } from './create-list-fetcher';

export interface OrgRow {
  id: string;
  code: string;
  name: string;
  icon: string | null;
  color: string | null;
  status: boolean;
  createdAt: string | null;
}

export interface OrgLinkRow {
  id: string;
  status: boolean;
  softDelete: boolean;
  sortOrder: number;
  centerId?: string;
  serviceId?: string;
  activityId?: string;
  officeId?: string;
}

export interface ActivityByCenterRow {
  activityId: string;
  activityCode: string;
  activityLabel: string;
  activityIcon: string | null;
  activityColor: string | null;
  serviceId: string;
  serviceCode: string;
  serviceLabel: string;
  sortOrder: number;
}

export interface OrgListOpts {
  cursor?: string;
  limit?: number;
  search?: string;
}

export const listCenters = createListFetcher<OrgRow, OrgListOpts>({ endpoint: '/api/admin/centers', listKey: 'rows' });
export const listServices = createListFetcher<OrgRow, OrgListOpts>({ endpoint: '/api/admin/services', listKey: 'rows' });
export const listActivities = createListFetcher<OrgRow, OrgListOpts>({
  endpoint: '/api/admin/activities',
  listKey: 'rows',
});
export const listPathways = createListFetcher<OrgRow, OrgListOpts>({
  endpoint: '/api/admin/pathways',
  listKey: 'rows',
});
export const listDonationItems = createListFetcher<OrgRow, OrgListOpts>({
  endpoint: '/api/admin/donation-items',
  listKey: 'rows',
});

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

export type OrgEntity = 'centers' | 'services' | 'activities' | 'pathways' | 'donation-items';

export interface OrgCreateBody {
  code: string;
  name: string;
  description?: string | null;
  icon?: string | null;
  color?: string | null;
}

export const createOrg = (entity: OrgEntity, body: OrgCreateBody) => api<OrgRow>('POST', `/api/admin/${entity}`, body);
export const updateOrg = (entity: OrgEntity, id: string, body: Partial<OrgCreateBody> & { status?: boolean }) =>
  api<OrgRow>('PUT', `/api/admin/${entity}/${id}`, body);
export const deleteOrg = (entity: OrgEntity, id: string) => api<{ ok: true }>('DELETE', `/api/admin/${entity}/${id}`);
export const getOrg = (entity: OrgEntity, id: string) => api<OrgRow>('GET', `/api/admin/${entity}/${id}`);

// ── Links ───────────────────────────────────────────────────────────────────
// kind: 'services' (center→service), 'offices' (center→office), 'activities' (service→activity)
export const listLinks = (parent: 'centers' | 'services', parentId: string, kind: string) =>
  api<OrgLinkRow[]>('GET', `/api/admin/${parent}/${parentId}/${kind}`);
export const attachLink = (parent: 'centers' | 'services', parentId: string, kind: string, targetId: string) =>
  api<OrgLinkRow>('POST', `/api/admin/${parent}/${parentId}/${kind}`, { targetId });
export const toggleLink = (
  parent: 'centers' | 'services',
  parentId: string,
  kind: string,
  linkId: string,
  enabled: boolean,
) => api<OrgLinkRow>('PATCH', `/api/admin/${parent}/${parentId}/${kind}/${linkId}`, { enabled });
export const detachLink = (parent: 'centers' | 'services', parentId: string, kind: string, linkId: string) =>
  api<{ ok: true }>('DELETE', `/api/admin/${parent}/${parentId}/${kind}/${linkId}`);

export const listActivitiesByCenter = (centerId: string, lang: string) =>
  api<ActivityByCenterRow[]>('GET', `/api/admin/centers/${centerId}/activities?lang=${encodeURIComponent(lang)}`);
