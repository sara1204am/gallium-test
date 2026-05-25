// Form Engine — client-side API module.
//
// Thin typed wrappers over the `/api/form-engine/*` Route Handlers (built by
// FE-2 / FE-7). Auth is the Gallium session cookie — `credentials: 'include'`
// attaches the HttpOnly `zn45_token`; mutating calls also send the CSRF token.
//
// Every path/method here was reconciled by FE-INT against the live FE-2
// 40-endpoint route table + FE-7's `ai/*` routes.

import type {
  FormEngineCatalog,
  FormEngineComponent,
  FormEngineProject,
  FormEngineService,
  PackageWarnings,
  WorkbenchForm,
} from '@ga10/shared';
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
  const headers: Record<string, string> = {
    ...(init.body && !(init.body instanceof FormData)
      ? { 'content-type': 'application/json' }
      : {}),
    ...(init.headers as Record<string, string> | undefined),
  };
  if (opts.csrf) {
    const c = readCookie('zn45_csrf');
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

// ─── Project (singleton) ─────────────────────────────────────────────────────

/** The singleton Form Engine project, with its components inlined. */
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

export interface ComponentInput {
  name: string;
  description?: string;
  icon?: string;
  color?: string;
}

/** POST /api/form-engine/components */
export async function createComponent(
  input: ComponentInput,
): Promise<FormEngineComponent> {
  return call<FormEngineComponent>(
    '/api/form-engine/components',
    { method: 'POST', body: JSON.stringify(input) },
    { csrf: true },
  );
}

// ─── Catalogs ────────────────────────────────────────────────────────────────
// NOTE: the Services + Catalogs blocks below were authored by FE-6 (catalogs /
// services area) into this shared module. FE-4 consumes `listServices` and
// `listCatalogs` from here — there is exactly one definition of each.

/** GET /api/form-engine/catalogs */
export async function listCatalogs(componentId?: string): Promise<FormEngineCatalog[]> {
  const qs = componentId ? `?componentId=${encodeURIComponent(componentId)}` : '';
  return call<FormEngineCatalog[]>(`/api/form-engine/catalogs${qs}`);
}

/**
 * POST /api/form-engine/catalogs
 *
 * Server-controlled fields (`id`, `uid`, `projectId`, `editable`, timestamps)
 * are NOT sent — the route mints the uid, resolves the project, and defaults
 * `editable`. The route schema is `.strict()`, so sending those extra keys
 * yields a 400.
 */
export interface CreateCatalogInput {
  name: string;
  title?: string | null;
  description?: string;
  note?: string | null;
  options?: FormEngineCatalog['options'];
  aliases?: string[];
  componentId?: string | null;
}

export async function createCatalog(
  body: CreateCatalogInput,
): Promise<FormEngineCatalog> {
  return call<FormEngineCatalog>(
    '/api/form-engine/catalogs',
    { method: 'POST', body: JSON.stringify(body) },
    { csrf: true },
  );
}

/** PUT /api/form-engine/catalogs/:id — FE-2 exposes PUT (not PATCH). */
export async function updateCatalog(
  catalogId: string,
  body: Partial<Pick<FormEngineCatalog, 'name' | 'description' | 'title' | 'note' | 'options' | 'editable'>>,
): Promise<FormEngineCatalog> {
  return call<FormEngineCatalog>(
    `/api/form-engine/catalogs/${encodeURIComponent(catalogId)}`,
    { method: 'PUT', body: JSON.stringify(body) },
    { csrf: true },
  );
}

/** DELETE /api/form-engine/catalogs/:id */
export async function deleteCatalog(catalogId: string): Promise<void> {
  return call<void>(
    `/api/form-engine/catalogs/${encodeURIComponent(catalogId)}`,
    { method: 'DELETE' },
    { csrf: true },
  );
}

/**
 * POST /api/form-engine/catalogs/dedup-exact — exact-duplicate catalog merge.
 * The route currently runs a verified no-op (PLAN §2.2 P2 housekeeping) and
 * responds `{ ok, notImplemented: true, merged, removed }`.
 */
export async function dedupCatalogs(): Promise<{
  ok: boolean;
  notImplemented?: boolean;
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
 * POST /api/form-engine/ai/catalog-review — AI review of a catalog.
 * (Casper's `/catalogs/:id/ai-review-editable` is folded into the FE-7
 * `ai/catalog-review` surface; the catalog id travels in the body.)
 */
export async function aiReviewCatalog(
  catalogId: string,
): Promise<{
  recommendedEditable?: boolean;
  reason?: string;
  duplicateSuggestions?: unknown[];
  missingOptions?: unknown[];
}> {
  return call(
    '/api/form-engine/ai/catalog-review',
    { method: 'POST', body: JSON.stringify({ catalogId }) },
    { csrf: true },
  );
}

/**
 * POST /api/form-engine/ai/translate-text — single-string translate (P-FE-3).
 * The route returns the translations map directly (`{ "<lang>": "<text>" }`);
 * this wrapper re-wraps it as `{ translations }` for the catalog editor.
 */
export async function translateCatalogOptions(body: {
  text: string;
  sourceLang: string;
  targetLangs: string[];
  context: string;
}): Promise<{ translations: Record<string, string> }> {
  const translations = await call<Record<string, string>>(
    '/api/form-engine/ai/translate-text',
    {
      method: 'POST',
      body: JSON.stringify({
        text: body.text,
        sourceLanguage: body.sourceLang,
        targetLanguages: body.targetLangs,
        context: body.context,
      }),
    },
    { csrf: true },
  );
  return { translations };
}

// ─── Editor-side AI (REQ-7) — per-field + toolbar affordances ─────────────────

/** A minimal field reference passed to the editor AI endpoints. */
export interface AiFieldRef {
  key: string;
  label: string;
  type: string;
}

/**
 * POST /api/form-engine/ai/generate-expression — AI-author an XLSForm
 * `constraint` / `relevant` / `calculation` expression from a natural-language
 * description. Drives the "Suggest with AI" button in `ExpressionInput`.
 */
export async function generateExpression(body: {
  description: string;
  expressionType: 'constraint' | 'relevant' | 'calculation';
  targetField: AiFieldRef;
  otherFields: AiFieldRef[];
}): Promise<{ expression: string; explanation: string; confidence: number }> {
  return call(
    '/api/form-engine/ai/generate-expression',
    { method: 'POST', body: JSON.stringify(body) },
    { csrf: true },
  );
}

/**
 * POST /api/form-engine/ai/generate-constraint-message — write localized
 * validation messages for a constraint. Returns an i18n map (`{ <lang>: msg }`).
 */
export async function generateConstraintMessage(body: {
  constraint: string;
  field: AiFieldRef;
  languages: string[];
}): Promise<Record<string, string>> {
  return call(
    '/api/form-engine/ai/generate-constraint-message',
    { method: 'POST', body: JSON.stringify(body) },
    { csrf: true },
  );
}

/**
 * POST /api/form-engine/ai/field-conversation — single-shot "improve this
 * field" turn. Returns an assistant message + an optional partial-field patch.
 */
export async function improveField(body: {
  field: AiFieldRef & {
    relevant?: string;
    constraint?: string;
    calculation?: string;
  };
  formFields: AiFieldRef[];
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  languages: string[];
}): Promise<{ message: string; patch?: Record<string, unknown> }> {
  return call(
    '/api/form-engine/ai/field-conversation',
    { method: 'POST', body: JSON.stringify(body) },
    { csrf: true },
  );
}

/** One AI-suggested common field (analyze-common-fields output row). */
export interface SuggestedCommonField {
  key: string;
  label: string;
  type: string;
  appearsIn: string[];
  sourceKeys: Record<string, string>;
  confidence: number;
}

/**
 * POST /api/form-engine/ai/analyze-common-fields — scan a component's forms and
 * suggest fields to promote to the shared/common form. Toolbar "Suggest fields".
 */
export async function suggestCommonFields(
  componentId: string,
): Promise<{ suggestedCommonFields: SuggestedCommonField[] }> {
  return call(
    '/api/form-engine/ai/analyze-common-fields',
    { method: 'POST', body: JSON.stringify({ componentId }) },
    { csrf: true },
  );
}

/**
 * POST /api/form-engine/ai/generate-schema — author a list of fields from a
 * free-text description. Toolbar "Generate from prompt".
 */
export async function generateSchemaFromPrompt(body: {
  description: string;
  languages: string[];
}): Promise<{ fields: unknown[] }> {
  return call(
    '/api/form-engine/ai/generate-schema',
    { method: 'POST', body: JSON.stringify(body) },
    { csrf: true },
  );
}

// ─── Services ────────────────────────────────────────────────────────────────

/** GET /api/form-engine/services */
export async function listServices(componentId?: string): Promise<FormEngineService[]> {
  const qs = componentId ? `?componentId=${encodeURIComponent(componentId)}` : '';
  return call<FormEngineService[]>(`/api/form-engine/services${qs}`);
}

/** GET /api/form-engine/services/:id */
export async function getService(serviceId: string): Promise<FormEngineService> {
  return call<FormEngineService>(`/api/form-engine/services/${encodeURIComponent(serviceId)}`);
}

/** POST /api/form-engine/services */
export async function createService(
  body: Omit<FormEngineService, 'id' | 'createdAt' | 'updatedAt' | 'formIds' | 'isDefault' | 'sharedFields' | 'descriptionI18n'>,
): Promise<FormEngineService> {
  return call<FormEngineService>(
    '/api/form-engine/services',
    { method: 'POST', body: JSON.stringify(body) },
    { csrf: true },
  );
}

/** PUT /api/form-engine/services/:id — FE-2 exposes PUT (not PATCH). */
export async function updateService(
  serviceId: string,
  body: Partial<FormEngineService>,
): Promise<FormEngineService> {
  return call<FormEngineService>(
    `/api/form-engine/services/${encodeURIComponent(serviceId)}`,
    { method: 'PUT', body: JSON.stringify(body) },
    { csrf: true },
  );
}

/** DELETE /api/form-engine/services/:id */
export async function deleteService(serviceId: string): Promise<void> {
  return call<void>(
    `/api/form-engine/services/${encodeURIComponent(serviceId)}`,
    { method: 'DELETE' },
    { csrf: true },
  );
}

/** GET /api/form-engine/services/:id/forms */
export async function getServiceFormIds(serviceId: string): Promise<string[]> {
  return call<string[]>(`/api/form-engine/services/${encodeURIComponent(serviceId)}/forms`);
}

/** PUT /api/form-engine/services/:id/forms — full-replace the assignment list. */
export async function setServiceForms(serviceId: string, formIds: string[]): Promise<void> {
  return call<void>(
    `/api/form-engine/services/${encodeURIComponent(serviceId)}/forms`,
    { method: 'PUT', body: JSON.stringify({ formIds }) },
    { csrf: true },
  );
}

/**
 * Unassign a single form from a service. FE-2 exposes only the full-replace
 * `PUT .../forms` — this helper reads the current list, drops `formId`, and
 * re-PUTs the remainder.
 */
export async function unassignFormFromService(
  serviceId: string,
  formId: string,
): Promise<void> {
  const current = await getServiceFormIds(serviceId);
  await setServiceForms(
    serviceId,
    current.filter((id) => id !== formId),
  );
}

// ─── Workbench form mutations (for reviewer + xlsform) ───────────────────────

/**
 * PUT /api/form-engine/workbench-forms/:id — autosave update. FE-2 exposes PUT
 * (not PATCH); the handler responds `{ ok: true }`, so callers should not rely
 * on a returned form body.
 */
export async function updateWorkbenchForm(
  formId: string,
  body: Partial<WorkbenchForm>,
): Promise<{ ok: boolean }> {
  return call<{ ok: boolean }>(
    `/api/form-engine/workbench-forms/${encodeURIComponent(formId)}`,
    { method: 'PUT', body: JSON.stringify(body) },
    { csrf: true },
  );
}

/** POST /api/form-engine/workbench-forms/:id/approve */
export async function approveWorkbenchForm(formId: string): Promise<void> {
  return call<void>(
    `/api/form-engine/workbench-forms/${encodeURIComponent(formId)}/approve`,
    { method: 'POST', body: '{}' },
    { csrf: true },
  );
}

// ─── Workbench forms ─────────────────────────────────────────────────────────

export interface WorkbenchFormQuery {
  componentId?: string;
  serviceId?: string;
}

/** GET /api/form-engine/workbench-forms */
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

/** GET /api/form-engine/workbench-forms/:id */
export async function getWorkbenchForm(id: string): Promise<WorkbenchForm> {
  return call<WorkbenchForm>(
    `/api/form-engine/workbench-forms/${encodeURIComponent(id)}`,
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

/** Raw MinIO upload result from `POST /api/form-engine/files`. */
interface MinioUploadResult {
  key: string;
  name: string;
  size: number;
  mime: string;
  etag: string;
}

/** Metadata of an uploaded source document + the workbench form it created. */
export interface UploadedFileResult {
  /** The newly created workbench-form id. */
  formId: string;
  /** The workbench-form uid (8-char hex). */
  uid: string;
  fileName: string;
  fileSize: number;
  fileType: string;
  /** MinIO object key. */
  fileKey: string;
}

/**
 * Upload a source document and create the workbench form that owns it.
 *
 * FE-2's `POST /api/form-engine/files` only streams the file to MinIO; the
 * workbench form is a separate entity. This two-step wrapper gives callers a
 * single upload-and-create primitive: (1) `POST /files` → MinIO key, then
 * (2) `POST /workbench-forms` with that key, status `uploaded`.
 */
export async function uploadSourceFile(
  file: File,
  opts: { componentId?: string; serviceId?: string } = {},
): Promise<UploadedFileResult> {
  const fd = new FormData();
  fd.append('file', file);
  const uploaded = await call<MinioUploadResult>(
    '/api/form-engine/files',
    { method: 'POST', body: fd },
    { csrf: true },
  );

  const created = await call<{ id: string; uid: string }>(
    '/api/form-engine/workbench-forms',
    {
      method: 'POST',
      body: JSON.stringify({
        title: uploaded.name,
        fileName: uploaded.name,
        fileSize: uploaded.size,
        fileType: uploaded.mime,
        fileKey: uploaded.key,
        status: 'uploaded',
        ...(opts.componentId ? { componentId: opts.componentId } : {}),
        ...(opts.serviceId ? { serviceId: opts.serviceId } : {}),
      }),
    },
    { csrf: true },
  );

  return {
    formId: created.id,
    uid: created.uid,
    fileName: uploaded.name,
    fileSize: uploaded.size,
    fileType: uploaded.mime,
    fileKey: uploaded.key,
  };
}

/** Result of triggering the AI document-ingest worker job. */
export interface AnalyzeTriggerResult {
  /** BullMQ job id for the `form-engine-analyze` job. */
  jobId: string;
  workbenchFormId: string;
}

/**
 * POST /api/form-engine/ai/analyze — enqueue the FE-7 `form-engine-analyze`
 * worker job. The workbench form id travels in the body.
 */
export async function analyzeWorkbenchForm(
  formId: string,
): Promise<AnalyzeTriggerResult> {
  return call<AnalyzeTriggerResult>(
    '/api/form-engine/ai/analyze',
    { method: 'POST', body: JSON.stringify({ workbenchFormId: formId }) },
    { csrf: true },
  );
}

// ─── Publish ─────────────────────────────────────────────────────────────────
// The publish path applies the active component's package into the runtime
// tables in-process (PLAN §5). The types below mirror the FE-3 server-side
// `PublishResult` (`server/services/form-engine/publish.service.ts`) — a
// client module may not import from `src/server`, so the shape is restated
// here. Keep the two in sync if the publish service result changes.

/** One detected field-key rename, applied to runtime instance data. */
export interface PublishedRename {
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
  /** True for a hard error, false for a soft warning. */
  isError: boolean;
  message: string;
}

/** Summary returned by `POST /api/form-engine/publish`. */
export interface PublishResult {
  /** The package format version that was applied. */
  packageVersion: string;
  formsApplied: number;
  servicesApplied: number;
  catalogsApplied: number;
  /** Field-key renames migrated on runtime instance data. */
  renames: PublishedRename[];
  /** i18n (module, key, lang) triples written to the `translation` table. */
  translationsWritten: number;
  /** Advisory expression issues from the builder (fail-safe — non-blocking). */
  expressionIssues: PublishExpressionIssue[];
  /** Warnings carried on the package (e.g. duplicate formIds). */
  warnings?: PackageWarnings;
}

/**
 * POST /api/form-engine/publish — build the active component's package and
 * apply it, in-process and in one transaction, to the runtime tables
 * (`form_definition`, catalogs, `translation`). Casbin: `form-engine`/`publish`.
 */
export async function publishPackage(): Promise<PublishResult> {
  return call<PublishResult>(
    '/api/form-engine/publish',
    { method: 'POST', body: JSON.stringify({ mode: 'apply' }) },
    { csrf: true },
  );
}
