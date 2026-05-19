// Form Engine — package builder service.
//
// Produced by FE-3 (Form Engine → Gallium integration).
//
// Builds a `FormEnginePackage` (the canonical publish artifact — PLAN §5,
// integration-guide §4) from the authoring tables: workbench forms + catalogs
// + services + i18n, scoped to a project's active component.
//
// Ported from casper-zn45/backend/src/routes/form-engine-author/build-package.ts.
// DELIBERATELY DROPPED in this port (PLAN §5 — apply is in-process now):
//   - the HTTP `/version` + `/package` + `If-Modified-Since` machinery;
//   - `buildVersionInfo()` (a preflight for the dropped pull-sync endpoint);
//   - the `lastModified` timestamp plumbing that fed `Last-Modified` headers.
// `publish.service.ts` builds the package and applies it in the same process.
//
// IDENTITY RULE: `uid` (8-char hex) is the stable key everywhere — forms,
// fields, catalogs, catalog items. `formId` / `serviceKey` / `code` are
// display slugs and may change. The builder emits `fieldUidMap`
// (`{ fieldUid: currentKey }`) and `commonFieldRefsUid`
// (`{ formFieldUid: generalInfoFieldUid }`) so the consumer's apply step can
// do rename-safe migration (integration-guide §6.3).
//
// The emitted package is validated against `formEnginePackageSchema` from
// `@ga10/shared` before it is returned — there is exactly ONE canonical
// package schema in the repo (see the reconciliation note in
// `packages/shared/src/schemas/form-engine.ts`).

import type { Prisma, PrismaClient } from '@prisma/client';
import {
  formEnginePackageSchema,
  type FieldElement,
  type FieldOption,
  type FormEnginePackage,
  type FormEngineFormRole,
  type PackageCatalog,
  type PackageCatalogItem,
  type PackageForm,
  type PackageService,
} from '@ga10/shared';
import type { RequestContext } from '../../http/context';
import { ConflictError, NotFoundError, ValidationError } from '../../http/errors';
import { validateSchemaExpressions, type ExpressionIssue } from './expression-eval';
// FE-1 data-layer — authoring-table repositories.
import { findProjectById } from '../../repositories/form-engine/project.repository';
import { findWorkbenchFormsByProject } from '../../repositories/form-engine/workbench-form.repository';
import { findServicesByProject } from '../../repositories/form-engine/service.repository';
import { findCatalogsByProject } from '../../repositories/form-engine/catalog.repository';

type Tx = PrismaClient | Prisma.TransactionClient;

// ─── Constants — mirror build-package.ts / package_v02.py ────────────────────

/** Producer app version — informational only on the package envelope. */
export const FORM_ENGINE_VERSION = '0.4.1';
/** Package format version. Consumers pin against this. */
export const PACKAGE_FORMAT = '0.4.1';
const DEFAULT_LANG = 'en';

/** XLSForm type → Gallium renderer type. Mirrors `TYPE_MAP`. */
const TYPE_MAP: Record<string, string> = {
  text: 'text',
  textarea: 'textarea',
  integer: 'number',
  decimal: 'number',
  number: 'number',
  select_one: 'select',
  select: 'select',
  dropdown: 'select',
  select_multiple: 'multiselect',
  multiselect: 'multiselect',
  checkbox: 'checkbox',
  acknowledge: 'checkbox',
  date: 'datetime',
  datetime: 'datetime',
  time: 'datetime',
  dateTime: 'datetime',
  note: 'message',
  radio: 'radio',
  rating: 'rating',
  rich_text: 'editor',
  editor: 'editor',
  image: 'upload',
  audio: 'upload',
  video: 'upload',
  file: 'upload',
  upload: 'upload',
  signature: 'upload',
  photo: 'upload',
  calculate: 'calculate',
  hidden: 'hidden',
};

const SECTION_START_TYPES = new Set(['begin_section', 'begin_group']);
const SECTION_END_TYPES = new Set(['end_section', 'end_group']);
const REPEAT_START_TYPES = new Set(['begin_repeat']);
const REPEAT_END_TYPES = new Set(['end_repeat']);
const UID_RE = /^[0-9a-f]{8}$/;

// ─── Result types ────────────────────────────────────────────────────────────

/** The output of `buildPackage` — the package plus collected diagnostics. */
export interface BuildPackageResult {
  /** The canonical, Zod-validated publish artifact. */
  pkg: FormEnginePackage;
  /**
   * Expression issues across all forms. Per the fail-safe policy
   * (integration-guide §4.3.1) these are advisory — they do NOT block a
   * publish; `publish.service.ts` records them in its result.
   */
  expressionIssues: ExpressionIssue[];
}

// ─── Helpers (mirror build-package.ts) ───────────────────────────────────────

/** Resolve a multilingual label dict to a single-language string. */
function labelInLang(labelObj: unknown, lang: string): string {
  if (labelObj && typeof labelObj === 'object' && !Array.isArray(labelObj)) {
    const dict = labelObj as Record<string, unknown>;
    const v = dict[lang];
    if (v) return String(v);
    const fallback = dict[DEFAULT_LANG];
    if (fallback) return String(fallback);
    for (const any of Object.values(dict)) {
      if (any) return String(any);
    }
    return '';
  }
  return labelObj == null ? '' : String(labelObj);
}

/** Lower-snake slug; identical semantics to the Python `_slugify`. */
export function slugify(s: string): string {
  const cleaned = (s || '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase();
  return cleaned ? cleaned.slice(0, 60) : 'x';
}

/**
 * Build a stable slug for a service's `serviceKey`. Picks the best non-`"x"`
 * slug across native name → English i18n → default-lang i18n → service id —
 * so all-Cyrillic service names don't collide on `"x"`.
 */
export function serviceKey(
  svc: { name?: string | null; nameI18n?: unknown; id?: string },
  defaultLang: string = DEFAULT_LANG,
): string {
  const primary = slugify(svc.name ?? '');
  if (primary && primary !== 'x') return primary;
  const i18n = (svc.nameI18n ?? {}) as Record<string, string>;
  for (const lang of ['en', defaultLang]) {
    const alt = i18n[lang];
    if (alt) {
      const s = slugify(alt);
      if (s && s !== 'x') return s;
    }
  }
  return svc.id || 'svc';
}

const I18N_NAMESPACE = 'casper';
const labelToKey = (name: string): string =>
  `${I18N_NAMESPACE}.formFields.${name}`;
const sectionToKey = (name: string): string =>
  `${I18N_NAMESPACE}.formSections.${name}`;
const optionToKey = (fieldName: string, value: string): string =>
  `${I18N_NAMESPACE}.formFields.${fieldName}.options.${value}`;

// ─── Field-walker context ────────────────────────────────────────────────────

interface FieldI18nScope {
  formFields: Record<string, string>;
  formSections: Record<string, string>;
  forms: Record<string, Record<string, string>>;
  [scope: string]: Record<string, unknown>;
}

/**
 * Accumulator threaded through the field walker. One instance per package
 * build; `resetForm()` clears the per-form maps between forms.
 */
class FieldContext {
  languages: string[];
  /** catalog_id → catalog `code` (slug). */
  catalogSlugMap: Record<string, string>;
  i18n: Record<string, FieldI18nScope>;
  commonRefs: Record<string, string> = {};
  commonRefsUid: Record<string, string> = {};
  fieldUidMap: Record<string, string> = {};
  choiceListMeta: Record<string, { uid?: string; backfilled?: boolean }> = {};
  giNameToUid: Record<string, string> = {};
  giUidToName: Record<string, string> = {};

  constructor(languages: string[], catalogSlugMap: Record<string, string>) {
    this.languages = languages;
    this.catalogSlugMap = catalogSlugMap;
    this.i18n = {};
    for (const lang of languages) {
      this.i18n[lang] = { formFields: {}, formSections: {}, forms: {} };
    }
  }

  resetForm(): void {
    this.commonRefs = {};
    this.commonRefsUid = {};
    this.fieldUidMap = {};
    this.choiceListMeta = {};
  }
}

/**
 * Store a multilingual label in the per-language i18n accumulator. `key` is
 * the fully-qualified translation key (`casper.formFields.foo`); the leading
 * `casper.<scope>.` prefix is stripped before storing.
 */
function recordLabel(
  ctx: FieldContext,
  scope: string,
  key: string,
  labelObj: unknown,
): void {
  const prefix = `${I18N_NAMESPACE}.${scope}.`;
  const shortKey = key.startsWith(prefix) ? key.slice(prefix.length) : key;
  for (const lang of ctx.languages) {
    const txt = labelInLang(labelObj, lang);
    if (txt) {
      const langScope = ctx.i18n[lang];
      if (!langScope) continue;
      langScope[scope] ??= {};
      const bucket = langScope[scope] as Record<string, string>;
      bucket[shortKey] = txt;
    }
  }
}

// ─── Choice / option transformers ────────────────────────────────────────────

interface OptionsResult {
  catalogCode: string | null;
  options: FieldOption[] | null;
}

function transformOptions(
  fld: Record<string, unknown>,
  choiceLists: Record<string, unknown>,
  ctx: FieldContext,
): OptionsResult {
  // Preferred: catalog reference.
  const catRef = fld.catalogRef;
  if (typeof catRef === 'string' && catRef) {
    const catCode = ctx.catalogSlugMap[catRef];
    if (catCode) return { catalogCode: catCode, options: null };
    // Unknown catalog ref — fall through to inline options if any.
  }

  // Inline: look up the choice list name on the form.
  const clName = fld.choiceList;
  if (
    typeof clName === 'string' &&
    clName &&
    choiceLists &&
    typeof choiceLists === 'object'
  ) {
    const cl = (choiceLists as Record<string, unknown>)[clName];
    if (Array.isArray(cl)) {
      const options: FieldOption[] = [];
      const fieldName = typeof fld.name === 'string' ? fld.name : '';
      for (const optRaw of cl) {
        if (!optRaw || typeof optRaw !== 'object') continue;
        const opt = optRaw as Record<string, unknown>;
        const val = String(opt.value ?? opt.name ?? '');
        if (!val) continue;
        const optKey = optionToKey(fieldName, val);
        recordLabel(ctx, 'formFields', optKey, opt.label);
        const entry: FieldOption = { value: val, label: optKey };
        if (typeof opt.uid === 'string' && opt.uid) entry.uid = opt.uid;
        options.push(entry);
      }
      if (options.length) return { catalogCode: null, options };
    }
  }

  return { catalogCode: null, options: null };
}

// ─── Validators / overrides / type resolver ──────────────────────────────────

function buildValidators(
  fld: Record<string, unknown>,
): NonNullable<(FieldElement & { validators?: unknown })['validators']> {
  const v: Record<string, unknown> = {};
  if (fld.required) v.required = true;
  const constraint = fld.constraint;
  if (typeof constraint === 'string' && constraint.trim()) {
    v.constraint = constraint.trim();
    const cm = fld.constraintMessage;
    if (cm && typeof cm === 'object') v.constraintMessage = cm;
  }
  const relevant = fld.relevant;
  if (typeof relevant === 'string' && relevant.trim()) {
    v.relevant = relevant.trim();
  }
  return v as never;
}

/** Apply per-form `commonFieldOverrides` — full-replacement semantics. */
function applyCommonFieldOverrides(
  fld: Record<string, unknown>,
): Record<string, unknown> {
  const overrides = fld.commonFieldOverrides;
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
    return fld;
  }
  const o = overrides as Record<string, unknown>;
  const merged: Record<string, unknown> = { ...fld };
  if ('label' in o && o.label != null) merged.label = o.label;
  if ('hint' in o && o.hint != null) merged.hint = o.hint;
  if ('required' in o) merged.required = o.required;
  return merged;
}

function resolveChoiceZnType(xtype: string, appearance?: unknown): string {
  if (xtype === 'dropdown') return 'select';
  if (xtype === 'select_one') {
    return appearance === 'minimal' ? 'select' : 'radio';
  }
  if (xtype === 'select_multiple') return 'multiselect';
  return TYPE_MAP[xtype] ?? 'text';
}

/** Transform one raw authoring field into a package leaf field. */
function transformLeaf(
  fldRaw: Record<string, unknown>,
  choiceLists: Record<string, unknown>,
  ctx: FieldContext,
): FieldElement | null {
  const fld = applyCommonFieldOverrides(fldRaw);
  const xtype = typeof fld.type === 'string' ? fld.type : 'text';
  const name = typeof fld.name === 'string' ? fld.name : '';
  if (!name) return null;

  const znType =
    xtype === 'select_one' || xtype === 'select_multiple' || xtype === 'dropdown'
      ? resolveChoiceZnType(xtype, fld.appearance)
      : (TYPE_MAP[xtype] ?? 'text');

  const labelKey = labelToKey(name);
  recordLabel(ctx, 'formFields', labelKey, fld.label);

  const fuid = typeof fld.uid === 'string' ? fld.uid : '';
  if (fuid) ctx.fieldUidMap[fuid] = name;

  // commonFieldRef dual-shape — emit BOTH legacy name-keyed and new
  // uid-keyed variants. `cfr` may already be a UID (post-v0.3 migration) or
  // still a name on never-migrated forms.
  const cfr = fld.commonFieldRef;
  if (typeof cfr === 'string' && cfr) {
    if (UID_RE.test(cfr)) {
      const cfrName = ctx.giUidToName[cfr] ?? cfr;
      ctx.commonRefs[name] = cfrName;
      if (fuid) ctx.commonRefsUid[fuid] = cfr;
    } else {
      ctx.commonRefs[name] = cfr;
      if (fuid) {
        const resolvedUid = ctx.giNameToUid[cfr];
        if (resolvedUid) ctx.commonRefsUid[fuid] = resolvedUid;
      }
    }
  }

  // Message (XLSForm `note`) — display-only element, `text` not `label`.
  if (znType === 'message') {
    const msg: Record<string, unknown> = {
      type: 'message',
      key: name,
      text: labelKey,
      severity: 'info',
    };
    if (fuid) msg.uid = fuid;
    return msg as unknown as FieldElement;
  }

  const out: Record<string, unknown> = {
    type: znType,
    key: name,
    label: labelKey,
  };
  if (fuid) out.uid = fuid;

  const validators = buildValidators(fld);
  if (Object.keys(validators).length) out.validators = validators;

  if (znType === 'select' || znType === 'multiselect' || znType === 'radio') {
    const opt = transformOptions(fld, choiceLists, ctx);
    if (opt.catalogCode) {
      out.catalogCode = opt.catalogCode;
    } else if (opt.options) {
      out.options = opt.options;
    }
  }

  if (znType === 'number') {
    if (xtype === 'integer') {
      out.step = 1;
      out.maxFractionDigits = 0;
    } else if (xtype === 'decimal') {
      out.maxFractionDigits = 4;
    }
  }

  if (znType === 'datetime') {
    if (xtype === 'datetime' || xtype === 'dateTime' || xtype === 'time') {
      out.showTime = true;
    }
  }

  if (znType === 'upload' && xtype === 'signature') {
    out.maxSize = 2 * 1024 * 1024;
    out.formats = ['image/png', 'image/jpeg'];
  }

  const calc = fld.calculation;
  if (typeof calc === 'string' && calc.trim()) out.calculation = calc.trim();
  const dflt = fld.default;
  if (dflt !== null && dflt !== undefined && dflt !== '') out.default = dflt;
  if (xtype === 'hidden' || znType === 'hidden') out.hidden = true;
  if ((xtype === 'calculate' || znType === 'calculate') && out.hidden === undefined) {
    out.hidden = true;
  }
  if (fld.hidden === true) out.hidden = true;

  return out as unknown as FieldElement;
}

/** Walk a raw `fields[]` array, emitting leaf fields + section sentinels. */
function transformFieldsArray(
  rawFields: unknown[],
  choiceLists: Record<string, unknown>,
  ctx: FieldContext,
): FieldElement[] {
  const out: FieldElement[] = [];

  for (const fldRaw of rawFields) {
    if (!fldRaw || typeof fldRaw !== 'object') continue;
    const fld = fldRaw as Record<string, unknown>;
    const xtype = typeof fld.type === 'string' ? fld.type : '';

    if (SECTION_START_TYPES.has(xtype) || REPEAT_START_TYPES.has(xtype)) {
      const sectionName = typeof fld.name === 'string' ? fld.name : 'section';
      const sectionKey = sectionToKey(sectionName);
      recordLabel(ctx, 'formSections', sectionKey, fld.label);
      out.push({ type: 'title', text: sectionKey, style: 'section' });
      continue;
    }

    // Section/repeat END markers are dropped — sections are flat sentinels.
    if (SECTION_END_TYPES.has(xtype) || REPEAT_END_TYPES.has(xtype)) {
      continue;
    }

    const leaf = transformLeaf(fld, choiceLists, ctx);
    if (leaf) out.push(leaf);
  }

  return out;
}

// ─── Catalog transformer ─────────────────────────────────────────────────────

function buildCatalogEntry(
  cat: CatalogRow,
  languages: string[],
): { entry: PackageCatalog; i18n: Record<string, Record<string, string>> } {
  const slug = slugify(cat.name ?? '');
  const items: PackageCatalogItem[] = [];
  const catI18n: Record<string, Record<string, string>> = {};
  for (const lang of languages) {
    const localized = labelInLang(cat.name, lang) || cat.name || '';
    catI18n[lang] = { [slug]: localized };
  }

  const opts = Array.isArray(cat.options) ? cat.options : [];
  for (let order = 0; order < opts.length; order++) {
    const optRaw = opts[order];
    if (!optRaw || typeof optRaw !== 'object') continue;
    const opt = optRaw as Record<string, unknown>;
    const optUid = typeof opt.uid === 'string' ? opt.uid : '';
    const value = String(opt.value ?? '');
    if (!value || !UID_RE.test(optUid)) continue;
    const labelObj = opt.label ?? {};
    for (const lang of languages) {
      items.push({
        uid: optUid,
        value,
        label: labelInLang(labelObj, lang) || value,
        lang,
        order,
      });
    }
  }

  const entry: PackageCatalog = {
    uid: cat.uid ?? '',
    code: slug,
    name: cat.name ?? '',
    editable: cat.editable == null ? true : !!cat.editable,
    items,
  };
  if (typeof cat.title === 'string' && cat.title.trim()) {
    entry.title = cat.title.trim();
  }
  if (typeof cat.note === 'string' && cat.note.trim()) {
    entry.note = cat.note.trim();
  }

  return { entry, i18n: catI18n };
}

// ─── Authoring-table reads — wired to FE-1 repositories ──────────────────────
//
// FE-1 owns `apps/web/src/server/repositories/form-engine/*`. The builder
// reads through those repositories — they each accept a `Tx` first arg and a
// component-scope filter, so the build can run inside `publish`'s transaction.
//
// `CatalogRow` is the local read shape the catalog transformer expects; it is
// adapted from FE-1's `FormEngineCatalog` DTO.

interface CatalogRow {
  id: string;
  name: string;
  uid: string | null;
  options: unknown[];
  editable: boolean;
  title: string | null;
  note: string | null;
}

// ─── Public entry point ──────────────────────────────────────────────────────

/**
 * Build the full Form Engine package for `projectId`, scoped to its active
 * component. Pure read — no writes. Throws:
 *   - `NotFoundError` if the project does not exist;
 *   - `ConflictError` (409 — integration-guide §5.5) if the project has no
 *     active component set;
 *   - `ValidationError` if the emitted package fails `formEnginePackageSchema`
 *     (a builder bug — should never happen for valid authoring data).
 *
 * Pass an explicit `tx` to build inside an existing transaction (used by
 * `publish.service.ts` so build + apply share one snapshot).
 */
export async function buildPackage(
  ctx: RequestContext,
  projectId: string,
  tx: Tx = ctx.prisma,
): Promise<BuildPackageResult> {
  const proj = await findProjectById(tx, projectId);
  if (!proj) throw new NotFoundError('form_engine_project_not_found');

  // Resolve the project language list (defaultLanguage always included).
  let languages: string[] = proj.languages.length
    ? proj.languages.slice()
    : [DEFAULT_LANG];
  const defaultLang = proj.defaultLanguage || DEFAULT_LANG;
  if (defaultLang && !languages.includes(defaultLang)) {
    languages = [defaultLang, ...languages];
  }

  const activeCid = proj.activeComponentId;
  if (!activeCid) {
    throw new ConflictError('form_engine_no_active_component', {
      projectName: proj.name,
      hint: 'Pick an active component before publishing.',
    });
  }

  const [formDtos, serviceDtos, catalogDtos] = await Promise.all([
    findWorkbenchFormsByProject(tx, projectId, { componentId: activeCid }),
    findServicesByProject(tx, projectId, activeCid),
    findCatalogsByProject(tx, projectId, activeCid),
  ]);

  // Adapt the FE-1 DTOs to the builder's internal read shapes.
  const forms = formDtos.map((f) => ({
    id: f.id,
    formId: f.formId,
    title: f.title,
    titleI18n: (f.titleI18n ?? {}) as Record<string, string>,
    uid: f.uid ?? '',
    fields: f.fields as unknown[],
    choiceLists: f.choiceLists as Record<string, unknown>,
    choiceListMeta: f.choiceListMeta as Record<
      string,
      { uid?: string; backfilled?: boolean }
    >,
    componentId: f.componentId,
    role: f.role,
    serviceIds: f.serviceIds,
  }));
  const services = serviceDtos;
  const catalogs: CatalogRow[] = catalogDtos.map((c) => ({
    id: c.id,
    name: c.name,
    uid: c.uid,
    options: c.options as unknown[],
    editable: c.editable,
    title: c.title,
    note: c.note,
  }));

  // catalog_id → slug (`code`). Apply matches catalogs by `code`; `uid` is the
  // stable identity carried separately on the entry.
  const catalogSlugMap: Record<string, string> = {};
  for (const c of catalogs) catalogSlugMap[c.id] = slugify(c.name ?? '');

  const fieldCtx = new FieldContext(languages, catalogSlugMap);

  // Service groupings — the authoritative N:N matrix (integration-guide §5.1).
  const svcForms: Record<string, string[]> = {};
  for (const f of forms) {
    for (const sid of f.serviceIds) {
      svcForms[sid] ??= [];
      svcForms[sid].push(f.formId);
    }
  }
  let keepServices = services.filter(
    (s) => svcForms[s.id]?.length || s.isDefault,
  );
  if (!keepServices.length) keepServices = services;

  // Per-component General-Information field maps (for the dual-shape
  // commonFieldRef translation in both directions).
  const giNameToUidPerCmp: Record<string, Record<string, string>> = {};
  const giUidToNamePerCmp: Record<string, Record<string, string>> = {};
  for (const f of forms) {
    if (f.role !== 'common-fields') continue;
    const cmp = f.componentId;
    if (!cmp) continue;
    const n2u: Record<string, string> = {};
    const u2n: Record<string, string> = {};
    for (const fldRaw of f.fields) {
      if (!fldRaw || typeof fldRaw !== 'object') continue;
      const fld = fldRaw as Record<string, unknown>;
      if (typeof fld.name === 'string' && typeof fld.uid === 'string') {
        n2u[fld.name] = fld.uid;
        u2n[fld.uid] = fld.name;
      }
    }
    giNameToUidPerCmp[cmp] = n2u;
    giUidToNamePerCmp[cmp] = u2n;
  }

  // ── Forms ──────────────────────────────────────────────────────────────
  const formEntries: PackageForm[] = [];
  const expressionIssues: ExpressionIssue[] = [];
  for (const f of forms) {
    fieldCtx.resetForm();
    fieldCtx.choiceListMeta = f.choiceListMeta;
    const cmp = f.componentId ?? '';
    fieldCtx.giNameToUid = giNameToUidPerCmp[cmp] ?? {};
    fieldCtx.giUidToName = giUidToNamePerCmp[cmp] ?? {};

    const schema = transformFieldsArray(f.fields, f.choiceLists, fieldCtx);

    // Form-title i18n.
    for (const lang of languages) {
      const langScope = fieldCtx.i18n[lang];
      if (!langScope) continue;
      const txt = f.titleI18n[lang] || f.title || '';
      if (txt) {
        const formScope = langScope.forms[f.formId] ?? {};
        formScope.name = txt;
        langScope.forms[f.formId] = formScope;
      }
    }

    // Primary service: first assigned, else null.
    let primaryServiceKey: string | null = null;
    if (f.serviceIds.length) {
      const target = services.find((s) => s.id === f.serviceIds[0]);
      if (target) primaryServiceKey = serviceKey(target, defaultLang);
    }

    formEntries.push({
      uid: f.uid,
      formId: f.formId,
      name: f.title || f.formId,
      serviceKey: primaryServiceKey,
      componentId: f.componentId ?? '',
      role: f.role,
      schema,
      commonFieldRefs: { ...fieldCtx.commonRefs },
      commonFieldRefsUid: { ...fieldCtx.commonRefsUid },
      fieldUidMap: { ...fieldCtx.fieldUidMap },
    });

    // Fail-safe expression validation — advisory only (§4.3.1).
    expressionIssues.push(...validateSchemaExpressions(f.uid, schema));
  }

  // ── Catalogs ───────────────────────────────────────────────────────────
  const catalogEntries: PackageCatalog[] = [];
  const catalogLabelI18n: Record<string, Record<string, string>> = {};
  for (const lang of languages) catalogLabelI18n[lang] = {};
  for (const cat of catalogs) {
    const { entry, i18n } = buildCatalogEntry(cat, languages);
    catalogEntries.push(entry);
    for (const lang of languages) {
      catalogLabelI18n[lang] ??= {};
      const bucket = catalogLabelI18n[lang];
      Object.assign(bucket, i18n[lang] ?? {});
    }
  }

  // ── Services ───────────────────────────────────────────────────────────
  const svcLangValue = (
    i18nDict: unknown,
    sourceLang: string,
    fallback: string,
  ): string => {
    if (i18nDict && typeof i18nDict === 'object') {
      const dict = i18nDict as Record<string, string>;
      if (dict[sourceLang]) return dict[sourceLang];
      if (defaultLang && dict[defaultLang]) return dict[defaultLang];
      for (const any of Object.values(dict)) {
        if (any) return any;
      }
    }
    return fallback;
  };

  const serviceEntries: PackageService[] = keepServices.map((svc, i) => ({
    uid: svc.id,
    serviceKey: serviceKey(svc, defaultLang),
    name: svc.name,
    description: svc.description,
    color: svc.color,
    icon: svc.icon,
    tabLabel: svc.tabLabel,
    forms: svcForms[svc.id] ?? [],
    sortOrder: i,
  }));

  // ── i18n roll-up ───────────────────────────────────────────────────────
  const finalI18n: Record<string, Record<string, Record<string, unknown>>> = {};
  for (const lang of languages) {
    const langScope = fieldCtx.i18n[lang];
    if (!langScope) continue;

    const svcScope: Record<string, unknown> = {};
    for (let i = 0; i < keepServices.length; i++) {
      const svc = keepServices[i];
      const entry = serviceEntries[i];
      if (!svc || !entry) continue;
      const nameLang = svcLangValue(svc.nameI18n, lang, entry.name);
      const tabLang = svcLangValue(
        svc.tabLabelI18n,
        lang,
        entry.tabLabel || nameLang,
      );
      const descLang = svcLangValue(
        svc.descriptionI18n,
        lang,
        entry.description ?? '',
      );
      svcScope[entry.serviceKey] = {
        label: nameLang,
        description: descLang,
        tabLabel: tabLang,
      };
    }

    const catScope: Record<string, unknown> = {};
    for (const [code, label] of Object.entries(catalogLabelI18n[lang] ?? {})) {
      catScope[code] = { label };
    }

    finalI18n[lang] = {
      [I18N_NAMESPACE]: {
        forms: langScope.forms,
        formFields: langScope.formFields,
        formSections: langScope.formSections,
        services: svcScope,
        catalogs: catScope,
      },
    };
  }

  // Duplicate-formId warning (do NOT dedupe — just flag; integration-guide §4.6).
  const seen: Record<string, number> = {};
  for (const fe of formEntries) {
    if (fe.formId) seen[fe.formId] = (seen[fe.formId] ?? 0) + 1;
  }
  const dupFormIds = Object.entries(seen)
    .filter(([, n]) => n > 1)
    .map(([fid]) => fid)
    .sort();

  const pkg: FormEnginePackage = {
    package: {
      version: PACKAGE_FORMAT,
      formEngineVersion: FORM_ENGINE_VERSION,
      name: proj.name,
      generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
      projectId: proj.id,
    },
    services: serviceEntries,
    forms: formEntries,
    catalogs: catalogEntries,
    i18n: finalI18n,
    ...(dupFormIds.length ? { _warnings: { duplicateFormIds: dupFormIds } } : {}),
  };

  // Validate against the ONE canonical package schema (PLAN §5, risk R4).
  const parsed = formEnginePackageSchema.safeParse(pkg);
  if (!parsed.success) {
    throw new ValidationError({
      code: 'form_engine_package_invalid',
      issues: parsed.error.issues,
    });
  }

  return { pkg: parsed.data as FormEnginePackage, expressionIssues };
}
