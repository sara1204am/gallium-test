// Form Engine — client-side API module (Phase 2d rebuild).
//
// Thin, typed wrappers over the `/api/form-engine/*` Route Handlers built in
// Phase 2c. Auth is the Gallium session cookie — `credentials: 'include'`
// attaches the HttpOnly `ga10_token`; mutating calls also send the CSRF token
// (`x-csrf-token` read from the `ga10_csrf` cookie), matching `lib/api/catalog.ts`.
//
// CLIENT FILE: imports nothing from `src/server/*`. Domain types come from
// `@ga10/shared`. A handful of result shapes that live only on the server
// (catalog DTO, version/undo/analytics/resolve summaries, publish result) are
// mirrored here as plain interfaces — the canonical definitions remain in
// `src/server/*` and must be kept in lockstep.
//
// AI client helpers (synchronous surfaces) live at the bottom of this file —
// added in Phase 8a. The async analyze/translate jobs are Phase 8b.

import type {
  FieldElement,
  FormElement,
  FormEngineComponent,
  FormEngineFormUndoLogEntry,
  FormEngineProject,
  FormEngineService,
  FormField,
  PackageWarnings,
  WorkbenchForm,
} from '@ga10/shared';
import { repoGetMany } from '@/lib/data/repo-helpers';
import { selectBackend } from '@/lib/data/selector';
import { getCachedFormDefinition } from '@/lib/db/offline-db';
import { ApiError } from './client';

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

async function call<T>(
  path: string,
  init: RequestInit = {},
  opts: { csrf?: boolean } = {},
): Promise<T> {
  // FormData bodies must NOT carry a JSON content-type (the browser sets the
  // multipart boundary itself).
  const headers: Record<string, string> = {
    ...(init.body && !(init.body instanceof FormData)
      ? { 'content-type': 'application/json' }
      : {}),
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
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  if (!res.ok) {
    const err = (body as { error?: { code?: string; details?: unknown } } | null)
      ?.error;
    throw new ApiError(res.status, err?.code ?? 'http_error', err?.details);
  }
  return body as T;
}

// ─── Project ─────────────────────────────────────────────────────────────────

/** The singleton Form Engine project together with its components. */
export interface ProjectOverview {
  project: FormEngineProject;
  components: FormEngineComponent[];
}

/** GET /api/form-engine/project — singleton project + count-decorated components. */
export async function getProjectOverview(): Promise<ProjectOverview> {
  return call<ProjectOverview>('/api/form-engine/project');
}

// ─── Components ──────────────────────────────────────────────────────────────

/** GET /api/form-engine/components */
export async function listComponents(): Promise<FormEngineComponent[]> {
  return call<FormEngineComponent[]>('/api/form-engine/components');
}

/** GET /api/form-engine/components/:id */
export async function getComponent(id: string): Promise<FormEngineComponent> {
  return call<FormEngineComponent>(
    `/api/form-engine/components/${encodeURIComponent(id)}`,
  );
}

/** Body for `createComponent` — server defaults description/icon/color to ''. */
export interface ComponentCreateInput {
  name: string;
  description?: string;
  icon?: string;
  color?: string;
}

/** POST /api/form-engine/components */
export async function createComponent(
  input: ComponentCreateInput,
): Promise<FormEngineComponent> {
  return call<FormEngineComponent>(
    '/api/form-engine/components',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/** Body for `updateComponent` — present-in-body keys only; carrying
 * `commonFields` triggers a server-side General-Information form resync. */
export interface ComponentUpdateInput {
  name?: string;
  description?: string;
  icon?: string;
  color?: string;
  active?: boolean;
  commonFields?: FieldElement[];
}

/** PUT /api/form-engine/components/:id */
export async function updateComponent(
  id: string,
  input: ComponentUpdateInput,
): Promise<FormEngineComponent> {
  return call<FormEngineComponent>(
    `/api/form-engine/components/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/** DELETE /api/form-engine/components/:id — responds `{ ok: true }`. */
export async function deleteComponent(id: string): Promise<{ ok: boolean }> {
  return call<{ ok: boolean }>(
    `/api/form-engine/components/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    { csrf: true },
  );
}

/** Result of the General-Information form sync (idempotent). */
export interface SyncGeneralInfoFormResult {
  ok: boolean;
  formId: string;
  created: boolean;
}

/**
 * POST /api/form-engine/components/:id/general-info-form/sync — create/refresh
 * the `common-fields` workbench form whose schema tracks `commonFields`.
 */
export async function syncGeneralInfoForm(
  componentId: string,
): Promise<SyncGeneralInfoFormResult> {
  return call<SyncGeneralInfoFormResult>(
    `/api/form-engine/components/${encodeURIComponent(componentId)}/general-info-form/sync`,
    { method: 'POST', body: '{}' },
    { csrf: true },
  );
}

// ─── Services ────────────────────────────────────────────────────────────────

/** GET /api/form-engine/services — optional ?componentId filter. */
export async function listServices(
  componentId?: string,
): Promise<FormEngineService[]> {
  const qs = componentId ? `?componentId=${encodeURIComponent(componentId)}` : '';
  return call<FormEngineService[]>(`/api/form-engine/services${qs}`);
}

/** GET /api/form-engine/services/:id */
export async function getService(serviceId: string): Promise<FormEngineService> {
  return call<FormEngineService>(
    `/api/form-engine/services/${encodeURIComponent(serviceId)}`,
  );
}

/** Body for `createService`. */
export interface ServiceCreateInput {
  name: string;
  description?: string;
  componentId?: string | null;
  isDefault?: boolean;
  color?: string | null;
  icon?: string | null;
  tabLabel?: string | null;
}

/** POST /api/form-engine/services */
export async function createService(
  input: ServiceCreateInput,
): Promise<FormEngineService> {
  return call<FormEngineService>(
    '/api/form-engine/services',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/**
 * Body for `updateService`. Present-in-body semantics: a key present (even as
 * null) is updated; an absent key is left unchanged.
 */
export interface ServiceUpdateInput {
  name?: string | null;
  description?: string | null;
  isDefault?: boolean;
  color?: string | null;
  icon?: string | null;
  tabLabel?: string | null;
  nameI18n?: Record<string, string> | null;
  tabLabelI18n?: Record<string, string> | null;
  descriptionI18n?: Record<string, string> | null;
}

/** PUT /api/form-engine/services/:id */
export async function updateService(
  serviceId: string,
  input: ServiceUpdateInput,
): Promise<FormEngineService> {
  return call<FormEngineService>(
    `/api/form-engine/services/${encodeURIComponent(serviceId)}`,
    { method: 'PUT', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/** DELETE /api/form-engine/services/:id — responds `{ ok: true }`. */
export async function deleteService(serviceId: string): Promise<{ ok: boolean }> {
  return call<{ ok: boolean }>(
    `/api/form-engine/services/${encodeURIComponent(serviceId)}`,
    { method: 'DELETE' },
    { csrf: true },
  );
}

/** GET /api/form-engine/services/:id/forms — assigned workbench-form ids. */
export async function getServiceForms(serviceId: string): Promise<string[]> {
  return call<string[]>(
    `/api/form-engine/services/${encodeURIComponent(serviceId)}/forms`,
  );
}

/** PUT /api/form-engine/services/:id/forms — full-replace the assignment list. */
export async function setServiceForms(
  serviceId: string,
  formIds: string[],
): Promise<{ ok: boolean }> {
  return call<{ ok: boolean }>(
    `/api/form-engine/services/${encodeURIComponent(serviceId)}/forms`,
    { method: 'PUT', body: JSON.stringify({ formIds }) },
    { csrf: true },
  );
}

// ─── Workbench forms ──────────────────────────────────────────────────────────

export interface WorkbenchFormQuery {
  componentId?: string;
  serviceId?: string;
}

/** Body for `createWorkbenchForm` — every field optional; server mints the uid. */
export interface WorkbenchFormCreateInput {
  componentId?: string | null;
  formId?: string;
  title?: string;
  titleI18n?: Record<string, string>;
  fileName?: string;
  fileSize?: number;
  fileType?: string;
  fileKey?: string | null;
  status?: WorkbenchForm['status'];
  serviceGroup?: string | null;
  /** Authoring schema (leaves, sections, and recursive layout containers). */
  schema?: FormElement[];
  choiceLists?: Record<string, unknown>;
  choiceListMeta?: Record<string, unknown>;
  columns?: WorkbenchForm['columns'];
  role?: WorkbenchForm['role'];
  pdfSettings?: WorkbenchForm['pdfSettings'];
  note?: string | null;
}

/** GET /api/form-engine/workbench-forms — optional ?componentId / ?serviceId. */
export async function listWorkbenchForms(
  query: WorkbenchFormQuery = {},
): Promise<WorkbenchForm[]> {
  const params = new URLSearchParams();
  if (query.componentId) params.set('componentId', query.componentId);
  if (query.serviceId) params.set('serviceId', query.serviceId);
  const qs = params.toString();
  return call<WorkbenchForm[]>(
    `/api/form-engine/workbench-forms${qs ? `?${qs}` : ''}`,
  );
}

/** POST /api/form-engine/workbench-forms */
export async function createWorkbenchForm(
  input: WorkbenchFormCreateInput = {},
): Promise<WorkbenchForm> {
  return call<WorkbenchForm>(
    '/api/form-engine/workbench-forms',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/**
 * DELETE /api/form-engine/workbench-forms — bulk-delete every non-common-fields
 * form ("Reset workbench"). Responds `{ ok, deleted }`.
 */
export async function bulkDeleteWorkbenchForms(): Promise<{
  ok: boolean;
  deleted: number;
}> {
  return call<{ ok: boolean; deleted: number }>(
    '/api/form-engine/workbench-forms',
    { method: 'DELETE' },
    { csrf: true },
  );
}

/** GET /api/form-engine/workbench-forms/:id */
export async function getWorkbenchForm(id: string): Promise<WorkbenchForm> {
  return call<WorkbenchForm>(
    `/api/form-engine/workbench-forms/${encodeURIComponent(id)}`,
  );
}

/**
 * PUT /api/form-engine/workbench-forms/:id — autosave (partial). Only fields
 * present in the body are persisted; the handler responds `{ ok: true }`.
 */
export async function autosaveWorkbenchForm(
  formId: string,
  input: Partial<WorkbenchFormCreateInput> & {
    detectedType?: string | null;
    detectedLanguages?: string[];
    confidence?: number | null;
    analyzeError?: string | null;
  },
): Promise<{ ok: boolean }> {
  return call<{ ok: boolean }>(
    `/api/form-engine/workbench-forms/${encodeURIComponent(formId)}`,
    { method: 'PUT', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/** DELETE /api/form-engine/workbench-forms/:id — responds `{ ok: true }`. */
export async function deleteWorkbenchForm(
  id: string,
): Promise<{ ok: boolean }> {
  return call<{ ok: boolean }>(
    `/api/form-engine/workbench-forms/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    { csrf: true },
  );
}

/** POST /api/form-engine/workbench-forms/:id/approve — Reviewer Mode stamp. */
export async function approveWorkbenchForm(
  formId: string,
): Promise<{ ok: boolean; formId: string }> {
  return call<{ ok: boolean; formId: string }>(
    `/api/form-engine/workbench-forms/${encodeURIComponent(formId)}/approve`,
    { method: 'POST', body: '{}' },
    { csrf: true },
  );
}

// ─── Workbench form versions ──────────────────────────────────────────────────

/** Version metadata (no full payload) — mirrors server `FormVersionMeta`. */
export interface FormVersionMeta {
  version: number;
  createdAt: string;
  notes: string;
  label: string | null;
  fieldCount: number;
  changeSummary: Record<string, unknown> | null;
}

/** GET /api/form-engine/workbench-forms/:id/versions — newest first. */
export async function listFormVersions(
  formId: string,
): Promise<FormVersionMeta[]> {
  return call<FormVersionMeta[]>(
    `/api/form-engine/workbench-forms/${encodeURIComponent(formId)}/versions`,
  );
}

/** POST /api/form-engine/workbench-forms/:id/versions — snapshot current state. */
export async function snapshotForm(
  formId: string,
  input: { notes?: string; label?: string | null } = {},
): Promise<{ version: number; formId: string }> {
  return call<{ version: number; formId: string }>(
    `/api/form-engine/workbench-forms/${encodeURIComponent(formId)}/versions`,
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/** POST /api/form-engine/workbench-forms/:id/versions/:version/restore */
export async function restoreFormVersion(
  formId: string,
  version: number,
): Promise<{ version: number; restoredFrom: number; formId: string }> {
  return call<{ version: number; restoredFrom: number; formId: string }>(
    `/api/form-engine/workbench-forms/${encodeURIComponent(formId)}/versions/${version}/restore`,
    { method: 'POST', body: '{}' },
    { csrf: true },
  );
}

// ─── Workbench form undo / redo ───────────────────────────────────────────────

/** Undo/redo availability for the editor toolbar — mirrors server `UndoStatus`. */
export interface UndoStatus {
  canUndo: boolean;
  canRedo: boolean;
  lastDescription: string;
  nextUndoDescription: string;
  nextRedoDescription: string;
}

/** GET /api/form-engine/workbench-forms/:id/undo-status */
export async function getUndoStatus(formId: string): Promise<UndoStatus> {
  return call<UndoStatus>(
    `/api/form-engine/workbench-forms/${encodeURIComponent(formId)}/undo-status`,
  );
}

/** POST /api/form-engine/workbench-forms/:id/undo */
export async function undoFormEdit(formId: string): Promise<{
  ok: boolean;
  undone: boolean;
  entry: FormEngineFormUndoLogEntry | null;
}> {
  return call(
    `/api/form-engine/workbench-forms/${encodeURIComponent(formId)}/undo`,
    { method: 'POST', body: '{}' },
    { csrf: true },
  );
}

/** POST /api/form-engine/workbench-forms/:id/redo */
export async function redoFormEdit(formId: string): Promise<{
  ok: boolean;
  redone: boolean;
  entry: FormEngineFormUndoLogEntry | null;
}> {
  return call(
    `/api/form-engine/workbench-forms/${encodeURIComponent(formId)}/redo`,
    { method: 'POST', body: '{}' },
    { csrf: true },
  );
}

// ─── FE Catalogs ──────────────────────────────────────────────────────────────
// The authoring catalog DTO lives in `src/server/repositories/form-engine/
// catalog.repository.ts` (`FormEngineCatalog`) — a client file may not import
// from `src/server`, so the shape is mirrored here. Keep the two in lockstep.

/** A single authoring choice option carried on a catalog. */
export interface FormEngineCatalogOption {
  value: string;
  label: Record<string, string> | string;
  uid?: string;
  score?: number;
  [extra: string]: unknown;
}

/** An authoring catalog (project-scoped). */
export interface FormEngineCatalog {
  id: string;
  projectId: string;
  componentId: string | null;
  name: string;
  description: string;
  uid: string | null;
  options: FormEngineCatalogOption[];
  aliases: string[];
  editable: boolean;
  title: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: number;
}

/** GET /api/form-engine/catalogs — optional ?componentId filter. */
export async function listCatalogs(
  componentId?: string,
): Promise<FormEngineCatalog[]> {
  const qs = componentId ? `?componentId=${encodeURIComponent(componentId)}` : '';
  return call<FormEngineCatalog[]>(`/api/form-engine/catalogs${qs}`);
}

/** GET /api/form-engine/catalogs/:id */
export async function getCatalog(catalogId: string): Promise<FormEngineCatalog> {
  return call<FormEngineCatalog>(
    `/api/form-engine/catalogs/${encodeURIComponent(catalogId)}`,
  );
}

/** Body for `createCatalog`. */
export interface CreateCatalogInput {
  name: string;
  description?: string;
  options?: FormEngineCatalogOption[];
  componentId?: string | null;
  aliases?: string[];
  title?: string | null;
  note?: string | null;
}

/** POST /api/form-engine/catalogs */
export async function createCatalog(
  input: CreateCatalogInput,
): Promise<FormEngineCatalog> {
  return call<FormEngineCatalog>(
    '/api/form-engine/catalogs',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/** Body for `updateCatalog` — present-in-body semantics for `title`/`note`. */
export interface UpdateCatalogInput {
  name?: string | null;
  description?: string | null;
  options?: FormEngineCatalogOption[];
  aliases?: string[];
  editable?: boolean;
  title?: string | null;
  note?: string | null;
}

/** PUT /api/form-engine/catalogs/:id */
export async function updateCatalog(
  catalogId: string,
  input: UpdateCatalogInput,
): Promise<FormEngineCatalog> {
  return call<FormEngineCatalog>(
    `/api/form-engine/catalogs/${encodeURIComponent(catalogId)}`,
    { method: 'PUT', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/** DELETE /api/form-engine/catalogs/:id — responds `{ ok: true }`. */
export async function deleteCatalog(
  catalogId: string,
): Promise<{ ok: boolean }> {
  return call<{ ok: boolean }>(
    `/api/form-engine/catalogs/${encodeURIComponent(catalogId)}`,
    { method: 'DELETE' },
    { csrf: true },
  );
}

/**
 * POST /api/form-engine/catalogs/dedup-exact — exact-duplicate catalog merge.
 * Currently a verified no-op; the route stays live and returns
 * `{ ok, notImplemented: true, merged, removed }`.
 */
export async function dedupCatalogs(): Promise<{
  ok: boolean;
  notImplemented: boolean;
  merged: number;
  removed: number;
}> {
  return call(
    '/api/form-engine/catalogs/dedup-exact',
    { method: 'POST', body: '{}' },
    { csrf: true },
  );
}

/**
 * POST /api/form-engine/catalogs/promote-inline-lists — promote inline choice
 * lists to shared catalogs. Currently a verified no-op; returns
 * `{ ok, notImplemented: true, promoted }`.
 */
export async function promoteInlineLists(): Promise<{
  ok: boolean;
  notImplemented: boolean;
  promoted: number;
}> {
  return call(
    '/api/form-engine/catalogs/promote-inline-lists',
    { method: 'POST', body: '{}' },
    { csrf: true },
  );
}

// ─── Templates ────────────────────────────────────────────────────────────────

/** A template-library row — mirrors server `TemplateRow`. */
export interface TemplateRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category: { id: string; name: string; slug: string } | null;
  fieldCount: number;
}

/** GET /api/form-engine/templates */
export async function listTemplates(): Promise<TemplateRow[]> {
  const res = await call<{ items: TemplateRow[] }>('/api/form-engine/templates');
  return res.items;
}

/** Body for `createTemplate`. */
export interface CreateTemplateInput {
  name: string;
  slug: string;
  description?: string | null;
  categoryId?: string | null;
  fields?: FieldElement[];
  catalogs?: Record<string, unknown>;
  columns?: WorkbenchForm['columns'];
}

/** POST /api/form-engine/templates — create a library template. */
export async function createTemplate(
  input: CreateTemplateInput,
): Promise<{ id: string; slug: string }> {
  return call<{ id: string; slug: string }>(
    '/api/form-engine/templates',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/**
 * POST /api/form-engine/templates?seed=1&templateId=… — clone a template into a
 * new workbench form on the singleton project.
 */
export async function seedFromTemplate(
  templateId: string,
  opts: { componentId?: string | null } = {},
): Promise<{ workbenchFormId: string }> {
  const qs = new URLSearchParams({ seed: '1', templateId }).toString();
  return call<{ workbenchFormId: string }>(
    `/api/form-engine/templates?${qs}`,
    {
      method: 'POST',
      body: JSON.stringify({ componentId: opts.componentId ?? null }),
    },
    { csrf: true },
  );
}

// ─── Package & publish ─────────────────────────────────────────────────────────
// `PublishResult` / `AppliedRename` / `PublishExpressionIssue` live in
// `src/server/services/form-engine/publish.service.ts`; mirrored here because a
// client module may not import from `src/server`. Keep in lockstep.

/** One detected field-key rename, applied to runtime instance data. */
export interface AppliedRename {
  formUid: string;
  fieldUid: string;
  oldKey: string;
  newKey: string;
  /** Number of `form_response` rows whose JSONB was rewritten. */
  rowsMigrated: number;
}

/** An advisory expression issue surfaced by the package builder. */
export interface PublishExpressionIssue {
  formUid: string;
  fieldKey: string;
  kind: string;
  isError: boolean;
  message: string;
}

/** Summary returned by `POST /api/form-engine/publish`. */
export interface PublishResult {
  packageVersion: string;
  formsApplied: number;
  servicesApplied: number;
  catalogsApplied: number;
  renames: AppliedRename[];
  translationsWritten: number;
  expressionIssues: PublishExpressionIssue[];
  warnings?: PackageWarnings;
}

/**
 * GET /api/form-engine/package — build the active component's package without
 * applying it. Returns the JSON artifact plus advisory expression issues. The
 * `package` payload is the full publish artifact (`FormEnginePackage` shape).
 */
export async function getPackage(): Promise<{
  package: unknown;
  expressionIssues: PublishExpressionIssue[];
}> {
  return call('/api/form-engine/package');
}

/**
 * POST /api/form-engine/publish — build the active component's package and apply
 * it to the runtime tables in one transaction.
 */
export async function publishPackage(): Promise<PublishResult> {
  return call<PublishResult>(
    '/api/form-engine/publish',
    { method: 'POST', body: JSON.stringify({ mode: 'apply' }) },
    { csrf: true },
  );
}

// ─── Analytics ─────────────────────────────────────────────────────────────────

/** Aggregate stats for the response browser — mirrors server `AnalyticsPayload`. */
export interface FormAnalytics {
  formId: string;
  totals: { all: number; submitted: number; drafts: number };
  perField: Array<{
    fieldKey: string;
    distinct: number;
    topValues: Array<{ value: string; count: number }>;
  }>;
  numerics: Array<{
    fieldKey: string;
    count: number;
    avg: number | null;
    min: number | null;
    max: number | null;
    median: number | null;
  }>;
}

/** GET /api/form-engine/analytics/:formId */
export async function getFormAnalytics(formId: string): Promise<FormAnalytics> {
  return call<FormAnalytics>(
    `/api/form-engine/analytics/${encodeURIComponent(formId)}`,
  );
}

// ─── Resolve (renderer single round-trip) ──────────────────────────────────────

/** A resolved catalog option for renderer cascading filters. */
export interface ResolvedCatalogOption {
  uid?: string;
  code?: string;
  value?: string;
  label: string;
  parentCode?: string;
}

/** Payload returned by `resolveForm` — mirrors server `ResolverPayload`. */
export interface ResolverPayload {
  formId: string;
  slug: string;
  version: number;
  schema: FormField[];
  catalogs: Record<string, ResolvedCatalogOption[]>;
  columns: unknown[];
  i18n: Record<string, Record<string, string>>;
  initialValues: Record<string, unknown> | null;
}

// ─── Form-engine i18n cache (DATA-009) ──────────────────────────────────────
// `formEngineTranslation` is a USEFUL read-only-cache entity with no standalone
// collection endpoint: online its strings arrive embedded in the resolver
// payload (`ResolverPayload.i18n`); offline they are read from the
// `formEngineTranslation` syncSnapshot. Each cached row mirrors the server row:
// `{ formId, locale, key, value }`.
interface FormEngineTranslationRow {
  id: string;
  formId: string;
  locale: string;
  key: string;
  value: string;
}

/** Read cached engine translations for a form, shaped as the resolver `i18n`
 *  map (`locale → key → value`). Offline-only source (DATA-009). */
export async function getCachedFormEngineI18n(
  formId: string,
): Promise<Record<string, Record<string, string>>> {
  const rows = await repoGetMany<FormEngineTranslationRow>('formEngineTranslation', {
    where: { formId },
  });
  const i18n: Record<string, Record<string, string>> = {};
  for (const r of rows) {
    let bucket = i18n[r.locale];
    if (!bucket) {
      bucket = {};
      i18n[r.locale] = bucket;
    }
    bucket[r.key] = r.value;
  }
  return i18n;
}

/** GET /api/form-engine/resolve/:formId — schema + catalogs + i18n + values.
 *
 *  DATA-010: when offline, the renderer is served from the local cache instead
 *  of the network: the schema/version come from the dedicated `formDefinition`
 *  cache and the i18n strings from the `formEngineTranslation` syncSnapshot.
 *  Catalogs/columns/initialValues are unavailable offline and degrade to empty. */
export async function resolveForm(
  formId: string,
  opts: { recordId?: string | null; recordModel?: string | null } = {},
): Promise<ResolverPayload> {
  if (selectBackend() === 'offline') {
    const cached = await getCachedFormDefinition(formId);
    if (!cached) throw new ApiError(404, 'not_found');
    const def = cached.definition;
    const i18n = await getCachedFormEngineI18n(formId);
    return {
      formId: def.formId,
      slug: def.schema.code,
      version: def.version,
      schema: def.schema.fields,
      catalogs: {},
      columns: [],
      i18n,
      initialValues: null,
    };
  }
  const params = new URLSearchParams();
  if (opts.recordId) params.set('recordId', opts.recordId);
  if (opts.recordModel) params.set('recordModel', opts.recordModel);
  const qs = params.toString();
  return call<ResolverPayload>(
    `/api/form-engine/resolve/${encodeURIComponent(formId)}${qs ? `?${qs}` : ''}`,
  );
}

// ─── Draft (renderer autosave / resume) ─────────────────────────────────────────

/** A saved draft, or the empty sentinel when none exists. */
export interface DraftPayload {
  id: string | null;
  values: Record<string, unknown> | null;
  savedAt: string | null;
}

/** GET /api/form-engine/draft/:formId — latest draft for the acting user. */
export async function getDraft(
  formId: string,
  opts: { recordId?: string | null; recordModel?: string | null } = {},
): Promise<DraftPayload> {
  const params = new URLSearchParams();
  if (opts.recordId) params.set('recordId', opts.recordId);
  if (opts.recordModel) params.set('recordModel', opts.recordModel);
  const qs = params.toString();
  return call<DraftPayload>(
    `/api/form-engine/draft/${encodeURIComponent(formId)}${qs ? `?${qs}` : ''}`,
  );
}

/** PATCH /api/form-engine/draft/:formId — autosave the partial form state. */
export async function saveDraft(
  formId: string,
  input: {
    values: Record<string, unknown>;
    recordId?: string | null;
    recordModel?: string | null;
  },
): Promise<{ id: string; savedAt: string }> {
  return call<{ id: string; savedAt: string }>(
    `/api/form-engine/draft/${encodeURIComponent(formId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        values: input.values,
        recordId: input.recordId ?? null,
        recordModel: input.recordModel ?? null,
      }),
    },
    { csrf: true },
  );
}

// ─── Submit ─────────────────────────────────────────────────────────────────────

/** Result of a successful submit — mirrors server `SubmitResult`. */
export interface SubmitResult {
  id: string;
  submittedAt: string;
  schemaVersion: number;
}

/** POST /api/form-engine/submit — final form submission. */
export async function submitForm(input: {
  formId: string;
  values: Record<string, unknown>;
  recordId?: string | null;
  recordModel?: string | null;
  turnstileToken?: string | null;
}): Promise<SubmitResult> {
  return call<SubmitResult>(
    '/api/form-engine/submit',
    {
      method: 'POST',
      body: JSON.stringify({
        formId: input.formId,
        values: input.values,
        recordId: input.recordId ?? null,
        recordModel: input.recordModel ?? null,
        turnstileToken: input.turnstileToken ?? null,
      }),
    },
    { csrf: true },
  );
}

// ─── Files (MinIO-backed source documents) ──────────────────────────────────────

/** Result of `POST /api/form-engine/files` — MinIO metadata + created form. */
export interface UploadFileResult {
  key: string;
  name: string;
  size: number;
  mime: string;
  etag: string;
  workbenchForm: WorkbenchForm;
}

/**
 * POST /api/form-engine/files — upload a source document (multipart). Streams
 * the file to MinIO and creates the owning workbench form in one round-trip.
 */
export async function uploadFile(file: File): Promise<UploadFileResult> {
  const fd = new FormData();
  fd.append('file', file);
  return call<UploadFileResult>(
    '/api/form-engine/files',
    { method: 'POST', body: fd },
    { csrf: true },
  );
}

/** File metadata returned by `getFileMeta`. */
export interface FileMeta {
  key: string;
  name: string;
  size: number | null;
  mime: string | null;
}

/** GET /api/form-engine/files/:fileId/meta — metadata without streaming bytes. */
export async function getFileMeta(fileKey: string): Promise<FileMeta> {
  return call<FileMeta>(
    `/api/form-engine/files/${encodeURIComponent(fileKey)}/meta`,
  );
}

/**
 * GET /api/form-engine/files/:fileId — the short-TTL presigned download URL.
 * The route 302-redirects to MinIO; `fetch` follows the redirect, so the final
 * resolved URL is the presigned object URL.
 */
export function fileDownloadUrl(fileKey: string): string {
  return `/api/form-engine/files/${encodeURIComponent(fileKey)}`;
}

/** DELETE /api/form-engine/files/:fileId — remove the object from MinIO. */
export async function deleteFile(fileKey: string): Promise<{ ok: boolean }> {
  return call<{ ok: boolean }>(
    `/api/form-engine/files/${encodeURIComponent(fileKey)}`,
    { method: 'DELETE' },
    { csrf: true },
  );
}

// ─── AI (Phase 8a — synchronous capabilities) ───────────────────────────────────
// Thin POST wrappers over `/api/form-engine/ai/*`. Each is gated server-side by
// the `ai.form-builder-nl` capability + the `form-engine`/`author` Casbin action;
// a disabled capability or denied role surfaces as an `ApiError` (403).

/** A single field reference passed to the AI for cross-field context. */
export interface AiFieldRef {
  key: string;
  label: string;
  type: string;
}

/** POST /api/form-engine/ai/generate-schema — NL description → field additions. */
export async function aiGenerateSchema(input: {
  description: string;
  languages: string[];
}): Promise<{ fields: FieldElement[] }> {
  return call<{ fields: FieldElement[] }>(
    '/api/form-engine/ai/generate-schema',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/** One suggested common field — mirrors the P-FE-4 prompt output entry. */
export interface AiSuggestedField {
  key: string;
  label: string;
  type: string;
  appearsIn: string[];
  sourceKeys: Record<string, string>;
  confidence: number;
}

/** POST /api/form-engine/ai/suggest-fields — suggest common fields w/ confidence. */
export async function aiSuggestFields(input: {
  formFields: AiFieldRef[];
  title?: string;
  languages: string[];
}): Promise<{ suggestedCommonFields: AiSuggestedField[] }> {
  return call<{ suggestedCommonFields: AiSuggestedField[] }>(
    '/api/form-engine/ai/suggest-fields',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/** POST /api/form-engine/ai/improve-field — refine one field; message + patch. */
export async function aiImproveField(input: {
  field: AiFieldRef & {
    validators?: Record<string, unknown>;
    relevant?: string;
    constraint?: string;
    calculation?: string;
  };
  formFields: AiFieldRef[];
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  languages: string[];
}): Promise<{ message: string; patch?: Record<string, unknown> }> {
  return call<{ message: string; patch?: Record<string, unknown> }>(
    '/api/form-engine/ai/improve-field',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/** POST /api/form-engine/ai/generate-expression — NL → XLSForm `${ref}` expression. */
export async function aiGenerateExpression(input: {
  description: string;
  expressionType: 'constraint' | 'relevant' | 'calculation';
  targetField: AiFieldRef;
  otherFields: AiFieldRef[];
}): Promise<{ expression: string; explanation: string; confidence: number }> {
  return call<{ expression: string; explanation: string; confidence: number }>(
    '/api/form-engine/ai/generate-expression',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/** POST /api/form-engine/ai/generate-constraint-message — constraint → i18n message. */
export async function aiGenerateConstraintMessage(input: {
  constraint: string;
  field: AiFieldRef;
  languages: string[];
}): Promise<Record<string, string>> {
  return call<Record<string, string>>(
    '/api/form-engine/ai/generate-constraint-message',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/** POST /api/form-engine/ai/translate-text — translate one string into N langs. */
export async function aiTranslateText(input: {
  text: string;
  sourceLanguage: string;
  targetLanguages: string[];
  context?: string;
}): Promise<Record<string, string>> {
  return call<Record<string, string>>(
    '/api/form-engine/ai/translate-text',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/** Result of `POST /api/form-engine/ai/catalog-review`. */
export interface AiCatalogReview {
  editableRecommendation: boolean;
  editableRationale: string;
  duplicateSuggestions: Array<{ valueA: string; valueB: string; reason: string }>;
  missingSuggestions: Array<{ value: string; label: string; reason: string }>;
}

/** POST /api/form-engine/ai/catalog-review — review a catalog (editable + dups). */
export async function aiCatalogReview(catalogId: string): Promise<AiCatalogReview> {
  return call<AiCatalogReview>(
    '/api/form-engine/ai/catalog-review',
    { method: 'POST', body: JSON.stringify({ catalogId }) },
    { csrf: true },
  );
}

/**
 * POST /api/form-engine/ai/analyze — (re-)enqueue the async document→schema
 * analyze job for a workbench form. Returns the BullMQ job id; progress arrives
 * over the `form-engine:analyze:*` WS events. The route responds 202 Accepted.
 */
export async function aiAnalyze(
  workbenchFormId: string,
): Promise<{ jobId: string | null; workbenchFormId: string }> {
  return call<{ jobId: string | null; workbenchFormId: string }>(
    '/api/form-engine/ai/analyze',
    { method: 'POST', body: JSON.stringify({ workbenchFormId }) },
    { csrf: true },
  );
}

/**
 * POST /api/form-engine/ai/translate — enqueue the async schema-translation job.
 * Returns the BullMQ job id + resolved target languages; the result arrives
 * over the `form-engine:translate:*` WS events. The route responds 202 Accepted.
 */
export async function aiTranslateSchema(input: {
  workbenchFormId: string;
  targetLanguages?: string[];
  sourceLanguage?: string;
  formContext?: string;
}): Promise<{ jobId: string | null; workbenchFormId: string; targetLanguages: string[] }> {
  return call<{ jobId: string | null; workbenchFormId: string; targetLanguages: string[] }>(
    '/api/form-engine/ai/translate',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

// ─── AI capability flags (client-side gating) ────────────────────────────────────

/** GET /api/ai/capabilities — the per-key enabled/visibility map. */
export async function getAICapabilities(): Promise<{
  capabilities: Record<string, { enabled: boolean; visibility: string }>;
}> {
  return call('/api/ai/capabilities');
}

// ─── Responses (admin response browser) ──────────────────────────────────────────
// The response/amendment/export result shapes live in `src/server/services/*`
// (`ResponseRow`, the amendment row, `AmendResult`, the export result union). A
// client module may not import from `src/server`, so they are mirrored here.
// Keep in lockstep with the services.

/** One row in the admin response browser — mirrors server `ResponseRow`. */
export interface FormResponseRow {
  id: string;
  userEmail: string | null;
  userName: string | null;
  submittedAt: string;
  status: string;
  values: Record<string, unknown>;
}

/** GET /api/form-engine/workbench-forms/:formId/responses — paged response list. */
export async function listFormResponses(
  formId: string,
  opts: { limit?: number; offset?: number } = {},
): Promise<{ items: FormResponseRow[]; total: number }> {
  const params = new URLSearchParams();
  if (opts.limit != null) params.set('limit', String(opts.limit));
  if (opts.offset != null) params.set('offset', String(opts.offset));
  const qs = params.toString();
  return call<{ items: FormResponseRow[]; total: number }>(
    `/api/form-engine/workbench-forms/${encodeURIComponent(formId)}/responses${qs ? `?${qs}` : ''}`,
  );
}

/** A single amendment audit row — mirrors the server `form_response_amendment`. */
export interface ResponseAmendment {
  id: string;
  version: number;
  previousValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
  changedFields: string[];
  amendedBy: string;
  reason: string | null;
  amendedAt: string;
}

/** GET /api/form-engine/responses/:responseId/amendments — version-ordered (ASC). */
export async function listResponseAmendments(
  responseId: string,
): Promise<{ amendments: ResponseAmendment[] }> {
  return call<{ amendments: ResponseAmendment[] }>(
    `/api/form-engine/responses/${encodeURIComponent(responseId)}/amendments`,
  );
}

/** Result of a successful amendment — mirrors server `AmendResult`. */
export interface AmendResult {
  amendmentId: string;
  version: number;
  changedFields: string[];
}

/** POST /api/form-engine/responses/:responseId/amendments — create an amendment. */
export async function createResponseAmendment(
  responseId: string,
  input: { newValues: Record<string, unknown>; reason?: string },
): Promise<AmendResult> {
  return call<AmendResult>(
    `/api/form-engine/responses/${encodeURIComponent(responseId)}/amendments`,
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/** Result of `exportFormResponses` — sync (immediate count) or async (job id). */
export type ExportResponsesResult =
  | { sync: true; rowCount: number }
  | { sync: false; jobId: string };

/** Filters accepted by the response export. */
export interface ExportResponsesFilters {
  from?: string;
  to?: string;
  status?: 'submitted' | 'draft';
}

/** POST /api/form-engine/workbench-forms/:formId/responses/export — CSV/XLSX export. */
export async function exportFormResponses(
  formId: string,
  input: { format: 'csv' | 'xlsx'; filters?: ExportResponsesFilters },
): Promise<ExportResponsesResult> {
  return call<ExportResponsesResult>(
    `/api/form-engine/workbench-forms/${encodeURIComponent(formId)}/responses/export`,
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

/**
 * GET /api/form-engine/export-jobs/:jobId/download — poll a queued export. While
 * the job is still running the route does not yield a `downloadUrl`; the caller
 * retries until one appears.
 */
export async function getExportJobDownload(
  jobId: string,
): Promise<{ downloadUrl: string | null }> {
  return call<{ downloadUrl: string | null }>(
    `/api/form-engine/export-jobs/${encodeURIComponent(jobId)}/download`,
  );
}

// ─── Developer Kit export ───────────────────────────────────────────────────────

/**
 * GET /api/form-engine/export-dev-kit/:workbenchFormId — the URL of the dev-kit
 * ZIP download. The route streams `application/zip`; navigate or anchor to this
 * URL to trigger the browser download (cookies attach automatically).
 */
export function exportDevKitUrl(workbenchFormId: string): string {
  return `/api/form-engine/export-dev-kit/${encodeURIComponent(workbenchFormId)}`;
}
