/**
 * XLSForm parser — client-side, using exceljs.
 * Parses an XLSForm .xlsx File into the Gallium WorkbenchForm schema shape.
 *
 * Mirrors the behaviour of casper-zn45/form-engine-ui/lib/fe-xlsform.js
 * but uses exceljs (installed in apps/web) instead of SheetJS CDN.
 */

import type { FieldElement, LeafField, SectionSentinel } from '@ga10/shared';

export interface XLSFormSchema {
  version: string;
  meta: {
    formId: string;
    title: Record<string, string>;
    description: Record<string, string>;
    formType: string;
    defaultLanguage: string;
    languages: string[];
    confidence: number;
    source: 'xlsform';
  };
  settings: {
    formTitle: string;
    formId: string;
    version: string;
  };
  choiceLists: Record<string, Array<{ value: string; label: Record<string, string> }>>;
  fields: FieldElement[];
}

type RowMap = Record<string, string>;

// Language name → ISO code (mirrors casper spec)
const LANG_NAME_MAP: Record<string, string> = {
  english: 'en', french: 'fr', français: 'fr', francais: 'fr',
  spanish: 'es', español: 'es', espanol: 'es',
  german: 'de', deutsch: 'de', italian: 'it', italiano: 'it',
  portuguese: 'pt', arabic: 'ar', العربية: 'ar',
  dutch: 'nl', polish: 'pl', czech: 'cs',
};

function langNameToCode(name: string): string | null {
  return LANG_NAME_MAP[name.toLowerCase()] ?? null;
}

function detectLanguages(headers: string[]): string[] {
  const langSet = new Set<string>();
  const pattern = /^(?:label|hint|constraint_message|required_message)::(.+)$/i;
  const codePattern = /\((\w{2,3})\)\s*$/;
  for (const h of headers) {
    const m = h.match(pattern);
    if (!m) continue;
    const langName = (m[1] ?? '').trim();
    const cm = langName.match(codePattern);
    if (cm) {
      langSet.add((cm[1] ?? 'en').toLowerCase());
    } else {
      const code = langNameToCode(langName);
      if (code) langSet.add(code);
    }
  }
  if (langSet.size === 0) langSet.add('en');
  return Array.from(langSet);
}

function findCol(row: RowMap, base: string, lang: string): string | null {
  for (const key of Object.keys(row)) {
    const lower = key.toLowerCase();
    if (lower.startsWith(base + '::') && lower.includes('(' + lang + ')')) return key;
    if (lower === base + '::' + lang) return key;
  }
  return null;
}

function getMultiLang(row: RowMap, base: string, languages: string[]): Record<string, string> | null {
  const result: Record<string, string> = {};
  for (const lang of languages) {
    const key = findCol(row, base, lang);
    if (key && row[key]) result[lang] = row[key];
  }
  if (Object.keys(result).length === 0 && row[base]) {
    result[languages[0] ?? 'en'] = row[base];
  }
  return Object.keys(result).length > 0 ? result : null;
}

const TYPE_MAP: Record<string, string> = {
  begin_group: 'begin_section', 'begin group': 'begin_section',
  end_group: 'end_section', 'end group': 'end_section',
  begin_repeat: 'begin_repeat', 'begin repeat': 'begin_repeat',
  end_repeat: 'end_repeat', 'end repeat': 'end_repeat',
  acknowledge: 'checkbox', range: 'integer', barcode: 'text',
  rank: 'select_multiple', audio: 'file', video: 'file',
  geoshape: 'geopoint', geotrace: 'geopoint',
  deviceid: 'hidden', start: 'hidden', end: 'hidden', today: 'hidden',
  username: 'hidden', phonenumber: 'hidden', simserial: 'hidden', subscriberid: 'hidden',
};

const SKIP_TYPES = new Set([
  'deviceid', 'start', 'end', 'today', 'username',
  'phonenumber', 'simserial', 'subscriberid', 'audit',
]);

function parseSurvey(rows: RowMap[], languages: string[]): FieldElement[] {
  const fields: FieldElement[] = [];
  for (const row of rows) {
    let type = (row.type ?? '').trim().toLowerCase();
    const name = (row.name ?? '').trim();
    if (!type || SKIP_TYPES.has(type)) continue;

    let choiceList: string | undefined;
    const selectMatch = type.match(/^(select_one|select_multiple|select one|select multiple)\s+(\S+)/);
    if (selectMatch) {
      type = (selectMatch[1] ?? type).replace(' ', '_');
      choiceList = selectMatch[2];
    }

    const mappedType = TYPE_MAP[type] ?? type;

    if (mappedType === 'begin_section' || mappedType === 'end_section') {
      // SectionSentinel uses type:'title' in the schema but runtime XLSForm parsing
      // uses 'begin_section'/'end_section'. Store as a wider record, cast to satisfy TS.
      // AI: any allowed because XLSForm sections extend SectionSentinel at runtime
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const sentinel: any = {
        type: mappedType,
        text: name || (mappedType === 'begin_section' ? 'section_start' : 'section_end'),
        style: 'section',
        key: name || (mappedType === 'begin_section' ? 'section_start' : 'section_end'),
      };
      const lbl = getMultiLang(row, 'label', languages);
      if (lbl) sentinel.label = lbl;
      fields.push(sentinel as FieldElement);
      continue;
    }

    const field: LeafField = {
      type: mappedType as LeafField['type'],
      key: name || `field_${fields.length + 1}`,
    };

    const label = getMultiLang(row, 'label', languages);
    // LeafField['label'] is string|undefined in schema, but runtime stores I18nMap
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    if (label) (field as any).label = label;

    if (choiceList) (field as LeafField & { choiceList: string }).choiceList = choiceList;

    const validators: LeafField['validators'] = {};
    const req = (row.required ?? '').toLowerCase();
    if (req === 'yes' || req === 'true' || req === '1') validators.required = true;
    if (row.relevant) validators.relevant = row.relevant;
    if (row.constraint) validators.constraint = row.constraint;
    const constraintMsg = getMultiLang(row, 'constraint_message', languages);
    if (constraintMsg) validators.constraintMessage = constraintMsg;

    if (Object.keys(validators).length > 0) field.validators = validators;
    if (row.calculation) (field as LeafField & { calculation: string }).calculation = row.calculation;
    if (row.default) (field as LeafField & { default: string }).default = row.default;
    if (row.appearance) (field as LeafField & { appearance: string }).appearance = row.appearance;

    // REQ-11 + REQ-23: deprecated flag. Source column is `deprecated` (yes/true/1)
    // with an optional `deprecated_reason` mirroring constraint_message.
    const deprecatedRaw = (row.deprecated ?? '').toLowerCase();
    if (deprecatedRaw === 'yes' || deprecatedRaw === 'true' || deprecatedRaw === '1') {
      field.deprecated = true;
      if (row.deprecated_reason) field.deprecatedReason = row.deprecated_reason;
    }

    fields.push(field);
  }
  return fields;
}

function parseChoices(rows: RowMap[], languages: string[]): Record<string, Array<{ value: string; label: Record<string, string> }>> {
  const lists: Record<string, Array<{ value: string; label: Record<string, string> }>> = {};
  for (const row of rows) {
    const listName = row.list_name ?? row['list name'] ?? '';
    const value = row.name ?? row.value ?? '';
    if (!listName || !value) continue;
    if (!lists[listName]) lists[listName] = [];
    const label = getMultiLang(row, 'label', languages) ?? { [languages[0] ?? 'en']: value };
    lists[listName].push({ value: String(value), label });
  }
  return lists;
}

/**
 * Parse an XLSForm .xlsx File → XLSFormSchema.
 * Uses exceljs (bundled in apps/web) — NOT SheetJS CDN.
 */
export async function parseXLSForm(file: File): Promise<XLSFormSchema> {
  const ExcelJS = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const buf = await file.arrayBuffer();
  await workbook.xlsx.load(buf);

  function sheetToRows(sheetName: string): RowMap[] {
    const ws = workbook.getWorksheet(sheetName);
    if (!ws) return [];
    const rows: RowMap[] = [];
    let headers: string[] = [];
    ws.eachRow({ includeEmpty: false }, (row, rowNum) => {
      const values = (row.values as (string | number | null | undefined)[]).slice(1);
      if (rowNum === 1) {
        headers = values.map((v) => String(v ?? '').trim());
        return;
      }
      const obj: RowMap = {};
      headers.forEach((h, i) => {
        if (h) obj[h] = String(values[i] ?? '').trim();
      });
      rows.push(obj);
    });
    return rows;
  }

  const surveyRows = sheetToRows('survey');
  if (surveyRows.length === 0) {
    // Try case-insensitive
    const ws = workbook.worksheets.find((s) => s.name.toLowerCase() === 'survey');
    if (!ws) throw new Error('Missing "survey" sheet — this doesn\'t look like a valid XLSForm.');
  }

  const choicesRows = sheetToRows('choices');
  const settingsRows = sheetToRows('settings');

  // Detect headers from survey sheet
  const surveyWs = workbook.getWorksheet('survey') ?? workbook.worksheets.find((s) => s.name.toLowerCase() === 'survey');
  const allHeaders: string[] = [];
  if (surveyWs) {
    const row1 = surveyWs.getRow(1);
    row1.eachCell((cell) => { allHeaders.push(String(cell.value ?? '').trim()); });
  }

  const languages = detectLanguages(allHeaders);
  const defaultLang = languages[0] ?? 'en';
  const settings = settingsRows[0] ?? {};
  const choiceLists = parseChoices(choicesRows, languages);
  const fields = parseSurvey(surveyRows, languages);

  // Build title
  const titleObj: Record<string, string> = {};
  if (settings.form_title) titleObj[defaultLang] = settings.form_title;
  for (const lang of languages) {
    const key = findCol(settings, 'form_title', lang);
    if (key && settings[key]) titleObj[lang] = settings[key];
  }
  if (Object.keys(titleObj).length === 0) {
    titleObj[defaultLang] = settings.form_title || file.name.replace(/\.xlsx?$/i, '');
  }

  const formId =
    settings.form_id ||
    settings.id_string ||
    file.name.replace(/\.xlsx?$/i, '').replace(/\W+/g, '_').toLowerCase();

  return {
    version: '1.0',
    meta: {
      formId,
      title: titleObj,
      description: {},
      formType: 'data-collection',
      defaultLanguage: defaultLang,
      languages,
      confidence: 1.0,
      source: 'xlsform',
    },
    settings: {
      formTitle: titleObj[defaultLang] ?? formId,
      formId,
      version: settings.version || new Date().toISOString().replace(/\D/g, '').slice(0, 12),
    },
    choiceLists,
    fields,
  };
}
