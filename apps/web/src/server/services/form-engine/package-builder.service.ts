// Form Engine — package builder service.
//
// Builds a `FormEnginePackage` (the canonical publish artifact) from the
// authoring tables: workbench forms + catalogs + services + i18n, scoped to a
// project's active component.
//
// Restored + adapted from master `package-builder.service.ts`. The big change:
// the new `fe_workbench_form.schema` column already holds the CANONICAL
// authoring field list (`FieldElement[]` — `key`/`label`/`validators`/
// `catalogCode`/`options`), not raw XLSForm rows. So the field walker is now a
// canonical-shape lowering (extract i18n labels into the package i18n tree,
// resolve inline choice lists, build `fieldUidMap` + `commonFieldRefs`) instead
// of the old XLSForm `TYPE_MAP` translation. Section sentinels (`type:'title'`)
// pass through; their `text` is recorded into the formSections i18n scope.
//
// IDENTITY RULE: `uid` (8-char hex) is the stable key everywhere. `formId` /
// `serviceKey` / `code` are display slugs and may change. The builder emits
// `fieldUidMap` (`{ fieldUid: currentKey }`) and `commonFieldRefsUid`
// (`{ formFieldUid: generalInfoFieldUid }`) so apply can do rename-safe
// migration.
//
// The emitted package is validated against `formEnginePackageSchema` from
// `@ga10/shared` before it is returned — the ONE canonical package schema.

import {
  formEnginePackageSchema,
  type FieldElement,
  type FieldOption,
  type FormEnginePackage,
  type PackageCatalog,
  type PackageCatalogItem,
  type PackageForm,
  type PackageService,
} from '@ga10/shared';
import type { Prisma, PrismaClient } from '@prisma/client';
import type { RequestContext } from '../../http/context';
import { ConflictError, NotFoundError, ValidationError } from '../../http/errors';
import { findCatalogsByProject } from '../../repositories/form-engine/catalog.repository';
import { findProjectById } from '../../repositories/form-engine/project.repository';
import { findServicesByProject } from '../../repositories/form-engine/service.repository';
import { findWorkbenchFormsByProject } from '../../repositories/form-engine/workbench-form.repository';
import { validateSchemaExpressions, type ExpressionIssue } from './expression-eval';

type Tx = PrismaClient | Prisma.TransactionClient;

// ─── Constants ───────────────────────────────────────────────────────────────

/** Producer app version — informational only on the package envelope. */
export const FORM_ENGINE_VERSION = '0.4.1';
/** Package format version. Consumers pin against this. */
export const PACKAGE_FORMAT = '0.4.1';
const DEFAULT_LANG = 'en';
const UID_RE = /^[0-9a-f]{8}$/;

// ─── Result types ────────────────────────────────────────────────────────────

/** The output of `buildPackage` — the package plus collected diagnostics. */
export interface BuildPackageResult {
  /** The canonical, Zod-validated publish artifact. */
  pkg: FormEnginePackage;
  /** Expression issues across all forms — advisory; they do NOT block publish. */
  expressionIssues: ExpressionIssue[];
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Resolve a multilingual label dict (or plain string) to a single language. */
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

/** Lower-snake slug. */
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
 * slug across native name → English i18n → default-lang i18n → service id.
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

const I18N_NAMESPACE = 'forms';
const labelToKey = (name: string): string => `${I18N_NAMESPACE}.formFields.${name}`;
const sectionToKey = (name: string): string => `${I18N_NAMESPACE}.formSections.${name}`;
const optionToKey = (fieldName: string, value: string): string =>
  `${I18N_NAMESPACE}.formFields.${fieldName}.options.${value}`;

// ─── Field-walker context ────────────────────────────────────────────────────

interface FieldI18nScope {
  formFields: Record<string, string>;
  formSections: Record<string, string>;
  forms: Record<string, Record<string, string>>;
  [scope: string]: Record<string, unknown>;
}

/** Accumulator threaded through the field walker. One per package build. */
class FieldContext {
  languages: string[];
  /** catalog_id → catalog `code` (slug). */
  catalogSlugMap: Record<string, string>;
  i18n: Record<string, FieldI18nScope>;
  commonRefs: Record<string, string> = {};
  commonRefsUid: Record<string, string> = {};
  fieldUidMap: Record<string, string> = {};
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
  }
}

/** Store a multilingual label in the per-language i18n accumulator. */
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

// ─── Options resolver ─────────────────────────────────────────────────────────

interface OptionsResult {
  catalogCode: string | null;
  options: FieldOption[] | null;
}

/**
 * Resolve a leaf field's options. Preference order:
 *   1. `catalogCode` / `catalogRef` → reference a shared catalog by slug;
 *   2. inline `options` carried directly on the field;
 *   3. a named inline `choiceList` on the form's `choiceLists` map.
 */
function resolveOptions(
  fld: Record<string, unknown>,
  choiceLists: Record<string, unknown>,
  ctx: FieldContext,
): OptionsResult {
  const catRef =
    (typeof fld.catalogCode === 'string' && fld.catalogCode) ||
    (typeof fld.catalogRef === 'string' && fld.catalogRef) ||
    '';
  if (catRef) {
    const catCode = ctx.catalogSlugMap[catRef] ?? catRef;
    if (catCode) return { catalogCode: catCode, options: null };
  }

  const fieldName = typeof fld.key === 'string' ? fld.key : '';

  // Inline `options` on the field.
  if (Array.isArray(fld.options) && fld.options.length) {
    const options: FieldOption[] = [];
    for (const optRaw of fld.options) {
      if (!optRaw || typeof optRaw !== 'object') continue;
      const opt = optRaw as Record<string, unknown>;
      const val = String(opt.value ?? '');
      if (!val) continue;
      const optKey = optionToKey(fieldName, val);
      recordLabel(ctx, 'formFields', optKey, opt.label);
      const entry: FieldOption = { value: val, label: optKey };
      if (typeof opt.uid === 'string' && opt.uid) entry.uid = opt.uid;
      if (typeof opt.score === 'number') entry.score = opt.score;
      options.push(entry);
    }
    if (options.length) return { catalogCode: null, options };
  }

  // Named inline choice list.
  const clName = fld.choiceList;
  if (typeof clName === 'string' && clName && choiceLists && typeof choiceLists === 'object') {
    const cl = (choiceLists as Record<string, unknown>)[clName];
    if (Array.isArray(cl)) {
      const options: FieldOption[] = [];
      for (const optRaw of cl) {
        if (!optRaw || typeof optRaw !== 'object') continue;
        const opt = optRaw as Record<string, unknown>;
        const val = String(opt.value ?? '');
        if (!val) continue;
        const optKey = optionToKey(fieldName, val);
        recordLabel(ctx, 'formFields', optKey, opt.label);
        const entry: FieldOption = { value: val, label: optKey };
        if (typeof opt.uid === 'string' && opt.uid) entry.uid = opt.uid;
        if (typeof opt.score === 'number') entry.score = opt.score;
        options.push(entry);
      }
      if (options.length) return { catalogCode: null, options };
    }
  }

  return { catalogCode: null, options: null };
}

const CHOICE_TYPES = new Set(['select', 'multiselect', 'radio']);

/** Transform one canonical authoring leaf field into a package leaf field. */
function transformLeaf(
  fldRaw: Record<string, unknown>,
  choiceLists: Record<string, unknown>,
  ctx: FieldContext,
): FieldElement | null {
  const type = typeof fldRaw.type === 'string' ? fldRaw.type : 'text';
  const name = typeof fldRaw.key === 'string' ? fldRaw.key : '';
  if (!name) return null;

  const labelKey = labelToKey(name);
  recordLabel(ctx, 'formFields', labelKey, fldRaw.label);

  const fuid = typeof fldRaw.uid === 'string' ? fldRaw.uid : '';
  if (fuid) ctx.fieldUidMap[fuid] = name;

  // commonFieldRef dual-shape — emit BOTH legacy name-keyed + uid-keyed.
  const cfr = fldRaw.commonFieldRef;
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

  // Display-only message — carries `text`, not `label`.
  if (type === 'message') {
    const textKey = labelToKey(name);
    recordLabel(ctx, 'formFields', textKey, fldRaw.text ?? fldRaw.label);
    const msg: Record<string, unknown> = {
      type: 'message',
      key: name,
      text: textKey,
      severity: typeof fldRaw.severity === 'string' ? fldRaw.severity : 'info',
    };
    if (fuid) msg.uid = fuid;
    return msg as unknown as FieldElement;
  }

  const out: Record<string, unknown> = { type, key: name, label: labelKey };
  if (fuid) out.uid = fuid;

  // Validators pass through (canonical shape already nests them).
  const validators = fldRaw.validators;
  if (validators && typeof validators === 'object' && Object.keys(validators).length) {
    out.validators = validators;
  }

  if (CHOICE_TYPES.has(type)) {
    const opt = resolveOptions(fldRaw, choiceLists, ctx);
    if (opt.catalogCode) {
      out.catalogCode = opt.catalogCode;
    } else if (opt.options) {
      out.options = opt.options;
    }
  }

  // Pass-through scalar shape hints carried on the canonical field.
  for (const k of [
    'step',
    'maxFractionDigits',
    'showTime',
    'maxSize',
    'formats',
    'calculation',
    'default',
    'linkedColumnKey',
    'dependsOn',
    'pdf',
    'deprecated',
    'deprecatedAt',
    'deprecatedReason',
  ] as const) {
    const v = fldRaw[k];
    if (v !== undefined && v !== null && v !== '') out[k] = v;
  }
  if (fldRaw.hidden === true || type === 'hidden' || type === 'calculate') {
    out.hidden = true;
  }

  return out as unknown as FieldElement;
}

/** Walk a canonical `schema[]`, emitting leaf fields + section sentinels. */
function transformFieldsArray(
  rawFields: unknown[],
  choiceLists: Record<string, unknown>,
  ctx: FieldContext,
): FieldElement[] {
  const out: FieldElement[] = [];
  for (const fldRaw of rawFields) {
    if (!fldRaw || typeof fldRaw !== 'object') continue;
    const fld = fldRaw as Record<string, unknown>;

    if (fld.type === 'title') {
      const text = typeof fld.text === 'string' ? fld.text : '';
      // Section sentinels are keyed by a slug of their default-lang text.
      const sectionName = slugify(labelInLang(text, DEFAULT_LANG) || 'section');
      const sectionKey = sectionToKey(sectionName);
      recordLabel(ctx, 'formSections', sectionKey, text);
      out.push({ type: 'title', text: sectionKey, style: 'section' });
      continue;
    }

    const leaf = transformLeaf(fld, choiceLists, ctx);
    if (leaf) out.push(leaf);
  }
  return out;
}

// ─── Catalog transformer ─────────────────────────────────────────────────────

interface CatalogReadRow {
  id: string;
  name: string;
  uid: string | null;
  options: unknown[];
  editable: boolean;
  title: string | null;
  note: string | null;
}

function buildCatalogEntry(
  cat: CatalogReadRow,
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
  if (typeof cat.title === 'string' && cat.title.trim()) entry.title = cat.title.trim();
  if (typeof cat.note === 'string' && cat.note.trim()) entry.note = cat.note.trim();

  return { entry, i18n: catI18n };
}

// ─── Public entry point ──────────────────────────────────────────────────────

/**
 * Build the full Form Engine package for `projectId`, scoped to its active
 * component. Pure read — no writes. Throws:
 *   - `NotFoundError` if the project does not exist;
 *   - `ConflictError` (409) if the project has no active component set;
 *   - `ValidationError` if the emitted package fails `formEnginePackageSchema`.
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

  let languages: string[] = proj.languages.length ? proj.languages.slice() : [DEFAULT_LANG];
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

  // Adapt the FE DTOs to the builder's internal read shapes.
  const forms = formDtos.map((f) => ({
    id: f.id,
    formId: f.formId,
    title: f.title,
    titleI18n: (f.titleI18n ?? {}) as Record<string, string>,
    uid: f.uid ?? '',
    schema: f.schema as unknown[],
    choiceLists: f.choiceLists as Record<string, unknown>,
    componentId: f.componentId,
    role: f.role,
    serviceIds: f.serviceIds,
  }));
  const services = serviceDtos;
  const catalogs: CatalogReadRow[] = catalogDtos.map((c) => ({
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

  // Service groupings — the authoritative N:N matrix.
  const svcForms: Record<string, string[]> = {};
  for (const f of forms) {
    for (const sid of f.serviceIds) {
      svcForms[sid] ??= [];
      svcForms[sid].push(f.formId);
    }
  }
  let keepServices = services.filter((s) => svcForms[s.id]?.length || s.isDefault);
  if (!keepServices.length) keepServices = services;

  // Per-component General-Information field maps (dual-shape commonFieldRef).
  const giNameToUidPerCmp: Record<string, Record<string, string>> = {};
  const giUidToNamePerCmp: Record<string, Record<string, string>> = {};
  for (const f of forms) {
    if (f.role !== 'common-fields') continue;
    const cmp = f.componentId;
    if (!cmp) continue;
    const n2u: Record<string, string> = {};
    const u2n: Record<string, string> = {};
    for (const fldRaw of f.schema) {
      if (!fldRaw || typeof fldRaw !== 'object') continue;
      const fld = fldRaw as Record<string, unknown>;
      if (typeof fld.key === 'string' && typeof fld.uid === 'string') {
        n2u[fld.key] = fld.uid;
        u2n[fld.uid] = fld.key;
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
    const cmp = f.componentId ?? '';
    fieldCtx.giNameToUid = giNameToUidPerCmp[cmp] ?? {};
    fieldCtx.giUidToName = giUidToNamePerCmp[cmp] ?? {};

    const schema = transformFieldsArray(f.schema, f.choiceLists, fieldCtx);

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
      Object.assign(catalogLabelI18n[lang], i18n[lang] ?? {});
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
      const tabLang = svcLangValue(svc.tabLabelI18n, lang, entry.tabLabel || nameLang);
      const descLang = svcLangValue(svc.descriptionI18n, lang, entry.description ?? '');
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

  // Duplicate-formId warning (do NOT dedupe — just flag).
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

  // Validate against the ONE canonical package schema.
  const parsed = formEnginePackageSchema.safeParse(pkg);
  if (!parsed.success) {
    throw new ValidationError({
      code: 'form_engine_package_invalid',
      issues: parsed.error.issues,
    });
  }

  return { pkg: parsed.data as FormEnginePackage, expressionIssues };
}
