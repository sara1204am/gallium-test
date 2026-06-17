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

export interface EnrollmentRow {
  id: string;
  centerId: string;
  status: string;
  recommendedBy: string | null;
  notes: string | null;
  enrolledAt: string;
}

export interface EngagementRow {
  id: string;
  pathwayId: string;
  engagementStatus: string;
  notes: string | null;
  subscribedAt: string;
}

export interface ClosePreconditions {
  activeEnrollments: number;
  draftForms: number;
  missingRequiredDocs: number;
  canClose: boolean;
}

const base = (id: string) => `/api/beneficiaries/${encodeURIComponent(id)}`;

// Enrollments
export const listEnrollments = (bid: string) =>
  api<{ rows: EnrollmentRow[] }>('GET', `${base(bid)}/enrollments`).then((r) => r.rows);
export const enroll = (bid: string, centerId: string) =>
  api<EnrollmentRow>('POST', `${base(bid)}/enrollments`, { centerId });
export const closeEnrollment = (bid: string, eid: string, reason?: string) =>
  api<EnrollmentRow>('PATCH', `${base(bid)}/enrollments/${eid}`, { action: 'close', reason });
export const reenroll = (bid: string, eid: string) =>
  api<EnrollmentRow>('PATCH', `${base(bid)}/enrollments/${eid}`, { action: 'reenroll' });

// Engagements
export const listEngagements = (bid: string) =>
  api<{ rows: EngagementRow[] }>('GET', `${base(bid)}/engagements`).then((r) => r.rows);
export const subscribePathway = (bid: string, pathwayId: string) =>
  api<EngagementRow>('POST', `${base(bid)}/engagements`, { pathwayId });
export const closeEngagement = (bid: string, gid: string) =>
  api<EngagementRow>('PATCH', `${base(bid)}/engagements/${gid}`, { action: 'close' });

// Case lifecycle
export const getClosePreconditions = (bid: string) => api<ClosePreconditions>('GET', `${base(bid)}/case`);
export const caseAction = (bid: string, action: 'close' | 'reopen' | 'archive' | 'unarchive', reason?: string) =>
  api<{ id: string; caseStatus: string }>('POST', `${base(bid)}/case`, { action, reason });
