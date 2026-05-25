/**
 * XLSForm exporter — uses exceljs (installed in apps/web).
 * Mirrors casper-zn45/form-engine-ui/lib/fe-xlsform-export.js but:
 *   - uses exceljs instead of SheetJS CDN
 *   - works in the browser via exceljs's browser bundle
 */

import type { FieldElement, LeafField, SectionSentinel } from '@ga10/shared';

export interface XLSFormExportSchema {
  meta?: { formId?: string; title?: Record<string, string>; defaultLanguage?: string; languages?: string[] };
  settings?: { formTitle?: string; formId?: string; version?: string };
  choiceLists?: Record<string, Array<{ value: string; label: Record<string, string> | string }>>;
  fields?: FieldElement[];
}

// Language code → readable name (mirrors the spec's CONFIG.formLanguages)
const LANG_DISPLAY: Record<string, string> = {
  en: 'English', fr: 'Français', es: 'Español', ar: 'العربية',
  de: 'Deutsch', it: 'Italiano', pt: 'Português',
};

function langSuffix(code: string): string {
  const name = LANG_DISPLAY[code] ?? code.toUpperCase();
  return `${name} (${code})`;
}

function resolveLabel(label: Record<string, string> | string | undefined | null, lang: string): string {
  if (!label) return '';
  if (typeof label === 'string') return label;
  return label[lang] ?? '';
}

function isSentinel(el: FieldElement): el is SectionSentinel {
  // Accept schema type 'title' and XLSForm-imported types 'begin_section'/'end_section'
  const t = el.type as string;
  return t === 'title' || t === 'begin_section' || t === 'end_section';
}

function mapType(field: LeafField & { choiceList?: string; catalogRef?: string }): string {
  const type = field.type as string;
  const listRef = field.choiceList;
  if ((type === 'select' || type === 'select_one') && listRef) return `select_one ${listRef}`;
  if ((type === 'multiselect' || type === 'select_multiple') && listRef) return `select_multiple ${listRef}`;
  if (type === 'begin_section') return 'begin_group';
  if (type === 'end_section') return 'end_group';
  if (type === 'checkbox') return 'acknowledge';
  if (type === 'textarea') return 'text';
  return type;
}

type RowObj = Record<string, string>;

function buildSurveyRows(fields: FieldElement[], languages: string[]): RowObj[] {
  const rows: RowObj[] = [];
  for (const el of fields) {
    const row: RowObj = {};
    if (isSentinel(el)) {
      const elType = el.type as string;
      row.type = elType === 'begin_section' ? 'begin_group' : (elType === 'end_section' ? 'end_group' : 'begin_group');
      const ext = el as SectionSentinel & { key?: string; label?: Record<string, string> };
      row.name = ext.key ?? ext.text ?? '';
      const lbl = ext.label;
      for (const lang of languages) {
        row[`label::${langSuffix(lang)}`] = resolveLabel(lbl, lang);
      }
    } else {
      const lf = el as LeafField & { choiceList?: string; calculation?: string; default?: string; appearance?: string };
      row.type = mapType(lf);
      row.name = lf.key;
      for (const lang of languages) {
        row[`label::${langSuffix(lang)}`] = resolveLabel(lf.label as Record<string, string> | string | undefined, lang);
      }
      if (lf.validators?.required) row.required = 'yes';
      if (lf.validators?.relevant) row.relevant = lf.validators.relevant;
      if (lf.validators?.constraint) row.constraint = lf.validators.constraint;
      if (lf.validators?.constraintMessage) {
        for (const lang of languages) {
          row[`constraint_message::${langSuffix(lang)}`] = resolveLabel(lf.validators.constraintMessage, lang);
        }
      }
      if (lf.calculation) row.calculation = lf.calculation;
      if (lf.default !== undefined && lf.default !== '') row.default = String(lf.default);
      if (lf.appearance) row.appearance = lf.appearance;
      // REQ-11 + REQ-23: persist the deprecation marker so round-trips
      // preserve it. KoboToolbox treats unknown columns as opaque, so this
      // stays harmless when the file is re-imported elsewhere.
      if (lf.deprecated) {
        row.deprecated = 'yes';
        if (lf.deprecatedReason) row.deprecated_reason = lf.deprecatedReason;
      }
    }
    rows.push(row);
  }
  // Normalize columns
  if (rows.length > 0) {
    const allKeys = new Set(rows.flatMap(Object.keys));
    for (const r of rows) {
      for (const k of allKeys) {
        if (!(k in r)) r[k] = '';
      }
    }
  }
  return rows;
}

function buildChoicesRows(
  choiceLists: Record<string, Array<{ value: string; label: Record<string, string> | string }>>,
  languages: string[],
): RowObj[] {
  const rows: RowObj[] = [];
  for (const [listName, options] of Object.entries(choiceLists)) {
    for (const opt of options) {
      const row: RowObj = { list_name: listName, name: opt.value };
      for (const lang of languages) {
        row[`label::${langSuffix(lang)}`] = resolveLabel(opt.label as Record<string, string> | string, lang);
      }
      rows.push(row);
    }
  }
  if (rows.length > 0) {
    const allKeys = new Set(rows.flatMap(Object.keys));
    for (const r of rows) for (const k of allKeys) if (!(k in r)) r[k] = '';
  }
  return rows;
}

function buildSettingsRows(schema: XLSFormExportSchema, languages: string[]): RowObj[] {
  const meta = schema.meta ?? {};
  const settings = schema.settings ?? {};
  const defaultLang = meta.defaultLanguage ?? languages[0] ?? 'en';
  const title = resolveLabel(meta.title, defaultLang) || settings.formTitle || meta.formId || '';
  return [{
    form_title: title,
    form_id: settings.formId ?? meta.formId ?? '',
    version: settings.version ?? new Date().toISOString().replace(/\D/g, '').slice(0, 12),
  }];
}

/**
 * Export an XLSFormExportSchema to an .xlsx Blob, ready for download.
 * Uses exceljs via dynamic import (browser-compatible).
 */
export async function exportXLSForm(
  schema: XLSFormExportSchema,
  languages?: string[],
): Promise<Blob> {
  const langs = languages && languages.length > 0
    ? languages
    : schema.meta?.languages ?? ['en'];

  const surveyRows = buildSurveyRows(schema.fields ?? [], langs);
  const choicesRows = buildChoicesRows(schema.choiceLists ?? {}, langs);
  const settingsRows = buildSettingsRows(schema, langs);

  const ExcelJS = await import('exceljs');
  const workbook = new ExcelJS.Workbook();

  function addSheet(name: string, rows: RowObj[]) {
    const ws = workbook.addWorksheet(name);
    if (rows.length === 0) {
      ws.addRow([]);
      return;
    }
    const headers = Object.keys(rows[0]!);
    ws.addRow(headers);
    for (const row of rows) ws.addRow(headers.map((h) => row[h] ?? ''));
    // Style header row
    ws.getRow(1).font = { bold: true };
  }

  addSheet('survey', surveyRows);
  if (choicesRows.length > 0) addSheet('choices', choicesRows);
  addSheet('settings', settingsRows);

  const buf = await workbook.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/** Trigger browser download of a Blob. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
