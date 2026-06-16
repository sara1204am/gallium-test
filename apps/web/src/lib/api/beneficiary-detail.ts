// Client API for the beneficiary detail workspace: page-wide notes (N1–N9) and
// per-beneficiary alerts (A2/A3). All calls go through the same credentialed
// fetch + CSRF helper used by the rest of the module.
import { ApiError } from './client';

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
    const err = (body as { error?: { code?: string; details?: unknown } } | null)?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error', err?.details);
  }
  return body as T;
}

// ─── Notes ───────────────────────────────────────────────────────────────────
export type NoteColor = 'yellow' | 'pink' | 'blue' | 'green' | 'purple' | 'orange';

export interface BeneficiaryNote {
  id: string;
  beneficiaryId: string;
  body: string;
  color: NoteColor;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  author: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

const base = (id: string) => `/api/beneficiaries/${encodeURIComponent(id)}`;

export async function listNotes(beneficiaryId: string): Promise<BeneficiaryNote[]> {
  const { rows } = await call<{ rows: BeneficiaryNote[] }>(`${base(beneficiaryId)}/notes`, { method: 'GET' });
  return rows;
}

export interface NoteCreatePayload {
  body?: string;
  color?: NoteColor;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
}

export async function createNote(beneficiaryId: string, payload: NoteCreatePayload): Promise<BeneficiaryNote> {
  return call(`${base(beneficiaryId)}/notes`, { method: 'POST', body: JSON.stringify(payload) }, { csrf: true });
}

export interface NoteUpdatePayload {
  body?: string;
  color?: NoteColor;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  zIndex?: number;
}

export async function updateNote(
  beneficiaryId: string,
  noteId: string,
  payload: NoteUpdatePayload,
): Promise<BeneficiaryNote> {
  return call(
    `${base(beneficiaryId)}/notes/${encodeURIComponent(noteId)}`,
    { method: 'PATCH', body: JSON.stringify(payload) },
    { csrf: true },
  );
}

export async function deleteNote(beneficiaryId: string, noteId: string): Promise<{ ok: boolean }> {
  return call(`${base(beneficiaryId)}/notes/${encodeURIComponent(noteId)}`, { method: 'DELETE' }, { csrf: true });
}

export async function bulkPositionNotes(
  beneficiaryId: string,
  notes: Array<{ id: string; x: number; y: number; w?: number; h?: number }>,
): Promise<BeneficiaryNote[]> {
  const { rows } = await call<{ rows: BeneficiaryNote[] }>(
    `${base(beneficiaryId)}/notes/bulk-position`,
    { method: 'POST', body: JSON.stringify({ notes }) },
    { csrf: true },
  );
  return rows;
}

// ─── Alerts ──────────────────────────────────────────────────────────────────
export interface BeneficiaryAlert {
  id: string;
  title: string;
  content: string;
  priority: number;
  type: number;
  scheduledAt: string | null;
  sent: boolean;
  createdAt: string;
  recipientCount: number;
}

export async function listBeneficiaryAlerts(beneficiaryId: string): Promise<BeneficiaryAlert[]> {
  const { rows } = await call<{ rows: BeneficiaryAlert[] }>(`${base(beneficiaryId)}/alerts`, { method: 'GET' });
  return rows;
}

// ─── Custom forms (assignments) ──────────────────────────────────────────────
export interface FormAssignment {
  id: string;
  formDefinitionId: string;
  formName: string;
  formSlug: string;
  assignedAt: string;
  dueAt: string | null;
  completedAt: string | null;
  status: string;
}

export interface AssignableForm {
  id: string;
  slug: string;
  name: string;
  version: number;
}

export async function listBeneficiaryForms(
  beneficiaryId: string,
): Promise<{ items: FormAssignment[]; assignable: AssignableForm[] }> {
  return call(`${base(beneficiaryId)}/forms`, { method: 'GET' });
}

export async function assignForm(
  beneficiaryId: string,
  payload: { formDefinitionId: string; dueAt: string | null },
): Promise<FormAssignment> {
  return call(`${base(beneficiaryId)}/forms`, { method: 'POST', body: JSON.stringify(payload) }, { csrf: true });
}

export async function completeAssignment(beneficiaryId: string, assignmentId: string): Promise<{ ok: boolean }> {
  return call(
    `${base(beneficiaryId)}/forms/${encodeURIComponent(assignmentId)}`,
    { method: 'PATCH', body: JSON.stringify({ status: 'completed' }) },
    { csrf: true },
  );
}

export async function unassignAssignment(beneficiaryId: string, assignmentId: string): Promise<{ ok: boolean }> {
  return call(
    `${base(beneficiaryId)}/forms/${encodeURIComponent(assignmentId)}`,
    { method: 'DELETE' },
    { csrf: true },
  );
}

export async function mintAssignmentToken(beneficiaryId: string, assignmentId: string): Promise<{ url: string }> {
  return call(
    `${base(beneficiaryId)}/forms/${encodeURIComponent(assignmentId)}/token`,
    { method: 'POST', body: '{}' },
    { csrf: true },
  );
}

// Staff fill/edit: persist the answers as the beneficiary's data.
export async function submitBeneficiaryFormResponse(
  beneficiaryId: string,
  assignmentId: string,
  values: Record<string, unknown>,
): Promise<{ id: string }> {
  return call(
    `${base(beneficiaryId)}/forms/${encodeURIComponent(assignmentId)}/response`,
    { method: 'POST', body: JSON.stringify({ values }) },
    { csrf: true },
  );
}

// ─── History (consolidated audit timeline) ───────────────────────────────────
export interface HistoryActor {
  id: string;
  name: string;
  /** Optional — present for /admin/logs entity rows so the modal can show it. */
  email?: string | null;
}

export interface HistoryEntry {
  id: string;
  model: string;
  entityId: string;
  operation: string;
  userId: string | null;
  actor: HistoryActor | null;
  diffJson: unknown;
  createdAt: string;
}

export interface HistoryPage {
  rows: HistoryEntry[];
  nextCursor: string | null;
}

export async function listHistory(
  beneficiaryId: string,
  opts: { limit?: number; cursor?: string } = {},
): Promise<HistoryPage> {
  const params = new URLSearchParams({ limit: String(opts.limit ?? 30) });
  if (opts.cursor) params.set('cursor', opts.cursor);
  return call<HistoryPage>(`${base(beneficiaryId)}/history?${params.toString()}`, { method: 'GET' });
}
