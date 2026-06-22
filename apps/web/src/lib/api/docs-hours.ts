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
  activityName?: string | null;
  activityIcon?: string | null;
  activityColor?: string | null;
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
export interface LogActivityEventInput {
  activityId: string;
  hours: number;
  hoursKind: 'direct' | 'indirect';
  centerId?: string;
  serviceId?: string;
  specialistIds?: string[];
  eventDate?: string;
  notes?: string;
  deliveryMode?: string;
  locationDetail?: string;
}

export const logActivityEvent = (bid: string, input: LogActivityEventInput) =>
  api<ActivityEventRow>('POST', `${b(bid)}/activity-events`, input);

// ── Slice 3 additions ────────────────────────────────────────────────────────

export interface SimilarEventRow {
  id: string;
  activityId: string;
  centerId: string | null;
  hours: string;
  hoursKind: string;
  eventDate: string;
  notes: string | null;
}

export interface ActivityBriefRow {
  id: string;
  code: string;
  name: string;
  nameTranslations: unknown;
  icon: string | null;
  color: string | null;
  serviceId: string;
  serviceName: string;
}

export interface SpecialistEventRow {
  id: string;
  beneficiaryId: string;
  centerId: string | null;
  activityId: string;
  hours: string;
  hoursKind: string;
  eventDate: string;
  notes: string | null;
  createdBy: string | null;
  beneficiary: { id: string; firstName: string; lastName: string; caseCode: string | null };
  center: { id: string; name: string } | null;
  activity: { id: string; name: string; icon: string | null; color: string | null };
  specialists: Array<{
    userId: string;
    isCreator: boolean;
    user: { firstName: string; lastName: string };
  }>;
}

/** Check for near-duplicate events (same activity ±30 min and ±0.25 h). */
export const findSimilarActivity = (
  bid: string,
  params: { activityId: string; eventDate: string; hours: number },
) => {
  const qs = new URLSearchParams({
    activityId: params.activityId,
    eventDate: params.eventDate,
    hours: String(params.hours),
  });
  return api<{ rows: SimilarEventRow[] }>('GET', `${b(bid)}/activity-events/find-similar?${qs}`).then((r) => r.rows);
};

/** List the de-duped activities available at a center (no enrollment required). */
export const listActivitiesByCenter = (bid: string, centerId: string) => {
  const qs = new URLSearchParams({ centerId });
  return api<{ rows: ActivityBriefRow[] }>('GET', `${b(bid)}/center-activities?${qs}`).then((r) => r.rows);
};

/** List the calling user's own activity events across all beneficiaries. */
export const listMyActivityEvents = (opts?: { limit?: number }) => {
  const qs = new URLSearchParams();
  if (opts?.limit !== undefined) qs.set('limit', String(opts.limit));
  const query = qs.toString() ? `?${qs}` : '';
  return api<{ rows: SpecialistEventRow[] }>('GET', `/api/activity-events${query}`).then((r) => r.rows);
};

export interface LogActivityBatchInput extends LogActivityEventInput {
  beneficiaryIds: string[];
}

/** Log the same activity event for multiple beneficiaries (group session). */
export const logActivityBatch = (input: LogActivityBatchInput) =>
  api<{ ids: string[] }>('POST', '/api/admin/activity-events/batch', input);
