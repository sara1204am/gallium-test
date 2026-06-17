// Form Engine — Field Detail · per-type Settings registry.
//
// Mirrors the prototype's `FIELD_TYPES[type].config[]` arrays (see
// `tmp/form_engine/src/data.jsx`). Each entry describes one control rendered in
// the Settings tab for that base type. The control kinds are: `text`, `number`,
// `toggle`, `select`, `chips`, `code`, `options`.
//
// PERSISTENCE — `apply()`/`read()` for each entry:
//   • Keys that map to existing `LeafField` columns (step, maxFractionDigits,
//     showTime, maxSize, formats, text, severity, options, calculation) read
//     and write THOSE columns so existing renderer/publisher logic keeps working.
//   • Everything else (placeholder, minLength, mask, requireUpper, rows, …)
//     lives under the additive `LeafField.settings` sub-object.
//
// Pure module — no React, no i18n. The renderer (`SettingsTab.tsx`) translates
// the `labelKey`/`hintKey`/`option.labelKey` strings via next-intl.

import type { FormEngineFieldType, LeafField } from '@ga10/shared';

export type ControlKind = 'text' | 'number' | 'toggle' | 'select' | 'chips' | 'code';

export interface SettingsControlOption {
  value: string | number | boolean;
  /** i18n key under `formEngine.editor.settingsTab.control` (or literal). */
  labelKey: string;
}

export interface SettingsControl {
  /** Stable key. Used as the React list key AND as the settings JSON property
   *  when the entry persists to `LeafField.settings`. */
  key: string;
  kind: ControlKind;
  /** i18n key under `formEngine.editor.settingsTab.control`. */
  labelKey: string;
  /** i18n key under `formEngine.editor.settingsTab.control` (optional). */
  hintKey?: string;
  placeholder?: string;
  /** Allow multi-selection for `chips`. */
  multi?: boolean;
  /** Static option list for `select` / `chips`. */
  options?: SettingsControlOption[];
  /** Whether to render the input in a monospace font (codes / regex / masks). */
  mono?: boolean;
  /** Default value applied via `getValue` when settings does not carry one. */
  defaultValue?: unknown;
  /** Read the current value from a `LeafField`. */
  read: (field: LeafField) => unknown;
  /** Write the next value onto the field (returning a new field). */
  apply: (field: LeafField, value: unknown) => LeafField;
}

/** Read a value from `field.settings[key]`. */
const readSetting = (key: string) => (field: LeafField): unknown =>
  field.settings?.[key];

/** Write `value` to `field.settings[key]` (drop key when value is empty). */
const applySetting = (key: string) => (field: LeafField, value: unknown): LeafField => {
  const next: LeafField = { ...field };
  const settings = { ...(field.settings ?? {}) };
  if (value === undefined || value === null || value === '' ||
      (Array.isArray(value) && value.length === 0)) {
    delete settings[key];
  } else {
    settings[key] = value;
  }
  next.settings = Object.keys(settings).length ? settings : undefined;
  if (next.settings === undefined) delete next.settings;
  return next;
};

// ─── Reusable controls ──────────────────────────────────────────────────────

const placeholderText: SettingsControl = {
  key: 'placeholder',
  kind: 'text',
  labelKey: 'placeholder',
  read: readSetting('placeholder'),
  apply: applySetting('placeholder'),
};
const minLengthNum: SettingsControl = {
  key: 'minLength',
  kind: 'number',
  labelKey: 'minLength',
  read: readSetting('minLength'),
  apply: applySetting('minLength'),
};
const maxLengthNum: SettingsControl = {
  key: 'maxLength',
  kind: 'number',
  labelKey: 'maxLength',
  read: readSetting('maxLength'),
  apply: applySetting('maxLength'),
};
const patternText: SettingsControl = {
  key: 'pattern',
  kind: 'text',
  labelKey: 'pattern',
  hintKey: 'patternHint',
  mono: true,
  read: readSetting('pattern'),
  apply: applySetting('pattern'),
};

/**
 * Per-base-type Settings tab controls. Order is meaningful — it drives the
 * Settings tab layout. Empty array ⇒ "no extra configuration" banner.
 */
export const FIELD_TYPE_SETTINGS: Record<FormEngineFieldType, SettingsControl[]> = {
  text: [
    placeholderText,
    minLengthNum,
    maxLengthNum,
    patternText,
    {
      key: 'trim',
      kind: 'toggle',
      labelKey: 'trim',
      defaultValue: true,
      read: readSetting('trim'),
      apply: applySetting('trim'),
    },
    {
      key: 'transform',
      kind: 'select',
      labelKey: 'transform',
      options: [
        { value: 'none', labelKey: 'transformNone' },
        { value: 'upper', labelKey: 'transformUpper' },
        { value: 'lower', labelKey: 'transformLower' },
        { value: 'title', labelKey: 'transformTitle' },
      ],
      defaultValue: 'none',
      read: readSetting('transform'),
      apply: applySetting('transform'),
    },
  ],
  textarea: [
    placeholderText,
    {
      key: 'rows',
      kind: 'number',
      labelKey: 'rows',
      read: readSetting('rows'),
      apply: applySetting('rows'),
    },
    minLengthNum,
    maxLengthNum,
    {
      key: 'showCounter',
      kind: 'toggle',
      labelKey: 'showCounter',
      defaultValue: true,
      read: readSetting('showCounter'),
      apply: applySetting('showCounter'),
    },
    {
      key: 'autoResize',
      kind: 'toggle',
      labelKey: 'autoResize',
      defaultValue: true,
      read: readSetting('autoResize'),
      apply: applySetting('autoResize'),
    },
  ],
  number: [
    {
      key: 'min',
      kind: 'number',
      labelKey: 'min',
      read: readSetting('min'),
      apply: applySetting('min'),
    },
    {
      key: 'max',
      kind: 'number',
      labelKey: 'max',
      read: readSetting('max'),
      apply: applySetting('max'),
    },
    {
      // Promoted to LeafField.step
      key: 'step',
      kind: 'number',
      labelKey: 'step',
      defaultValue: 1,
      read: (f) => f.step,
      apply: (f, v) => {
        const next = { ...f };
        if (v === undefined || v === null || v === '') delete next.step;
        else next.step = Number(v);
        return next;
      },
    },
    {
      // Promoted to LeafField.maxFractionDigits
      key: 'decimals',
      kind: 'number',
      labelKey: 'decimals',
      defaultValue: 0,
      read: (f) => f.maxFractionDigits,
      apply: (f, v) => {
        const next = { ...f };
        if (v === undefined || v === null || v === '') delete next.maxFractionDigits;
        else next.maxFractionDigits = Number(v);
        return next;
      },
    },
    {
      key: 'thousands',
      kind: 'toggle',
      labelKey: 'thousands',
      defaultValue: true,
      read: readSetting('thousands'),
      apply: applySetting('thousands'),
    },
    {
      key: 'unit',
      kind: 'text',
      labelKey: 'unit',
      read: readSetting('unit'),
      apply: applySetting('unit'),
    },
    {
      key: 'allowNegative',
      kind: 'toggle',
      labelKey: 'allowNegative',
      defaultValue: true,
      read: readSetting('allowNegative'),
      apply: applySetting('allowNegative'),
    },
    {
      key: 'stepperButtons',
      kind: 'toggle',
      labelKey: 'stepperButtons',
      defaultValue: true,
      read: readSetting('stepperButtons'),
      apply: applySetting('stepperButtons'),
    },
  ],
  datetime: [
    {
      key: 'mode',
      kind: 'select',
      labelKey: 'mode',
      options: [
        { value: 'date', labelKey: 'modeDate' },
        { value: 'time', labelKey: 'modeTime' },
        { value: 'datetime', labelKey: 'modeDateTime' },
        { value: 'range', labelKey: 'modeRange' },
      ],
      defaultValue: 'date',
      // Promoted: showTime ↔ mode (date/time/datetime/range)
      read: (f) => {
        const stored = f.settings?.mode as string | undefined;
        if (stored) return stored;
        return f.showTime ? 'datetime' : 'date';
      },
      apply: (f, v) => {
        const next = { ...f };
        const settings = { ...(f.settings ?? {}) };
        if (v === undefined || v === null || v === '') delete settings.mode;
        else settings.mode = v;
        next.settings = Object.keys(settings).length ? settings : undefined;
        if (next.settings === undefined) delete next.settings;
        // Sync the promoted `showTime` column from `mode`.
        next.showTime = v === 'datetime' || v === 'time';
        return next;
      },
    },
    {
      key: 'displayFormat',
      kind: 'text',
      labelKey: 'displayFormat',
      mono: true,
      placeholder: 'DD/MM/YYYY',
      defaultValue: 'DD/MM/YYYY',
      read: readSetting('displayFormat'),
      apply: applySetting('displayFormat'),
    },
    {
      key: 'minDate',
      kind: 'text',
      labelKey: 'minDate',
      read: readSetting('minDate'),
      apply: applySetting('minDate'),
    },
    {
      key: 'maxDate',
      kind: 'text',
      labelKey: 'maxDate',
      read: readSetting('maxDate'),
      apply: applySetting('maxDate'),
    },
    {
      key: 'disableWeekends',
      kind: 'toggle',
      labelKey: 'disableWeekends',
      read: readSetting('disableWeekends'),
      apply: applySetting('disableWeekends'),
    },
    {
      key: 'firstDayOfWeek',
      kind: 'select',
      labelKey: 'firstDayOfWeek',
      options: [
        { value: 'sun', labelKey: 'weekStartSun' },
        { value: 'mon', labelKey: 'weekStartMon' },
      ],
      defaultValue: 'mon',
      read: readSetting('firstDayOfWeek'),
      apply: applySetting('firstDayOfWeek'),
    },
  ],
  radio: [
    {
      key: 'layout',
      kind: 'select',
      labelKey: 'layout',
      options: [
        { value: 'vertical', labelKey: 'layoutVertical' },
        { value: 'horizontal', labelKey: 'layoutHorizontal' },
        { value: 'cards', labelKey: 'layoutCards' },
      ],
      defaultValue: 'vertical',
      read: readSetting('layout'),
      apply: applySetting('layout'),
    },
    {
      key: 'allowOther',
      kind: 'toggle',
      labelKey: 'allowOther',
      read: readSetting('allowOther'),
      apply: applySetting('allowOther'),
    },
  ],
  select: [
    {
      key: 'searchable',
      kind: 'toggle',
      labelKey: 'searchable',
      defaultValue: true,
      read: readSetting('searchable'),
      apply: applySetting('searchable'),
    },
    {
      key: 'clearable',
      kind: 'toggle',
      labelKey: 'clearable',
      defaultValue: true,
      read: readSetting('clearable'),
      apply: applySetting('clearable'),
    },
    placeholderText,
    {
      key: 'emptyText',
      kind: 'text',
      labelKey: 'emptyText',
      read: readSetting('emptyText'),
      apply: applySetting('emptyText'),
    },
  ],
  multiselect: [
    {
      key: 'min',
      kind: 'number',
      labelKey: 'minSelections',
      read: readSetting('min'),
      apply: applySetting('min'),
    },
    {
      key: 'max',
      kind: 'number',
      labelKey: 'maxSelections',
      read: readSetting('max'),
      apply: applySetting('max'),
    },
    {
      key: 'searchable',
      kind: 'toggle',
      labelKey: 'searchable',
      defaultValue: true,
      read: readSetting('searchable'),
      apply: applySetting('searchable'),
    },
    {
      key: 'allowAll',
      kind: 'toggle',
      labelKey: 'allowAll',
      read: readSetting('allowAll'),
      apply: applySetting('allowAll'),
    },
  ],
  checkbox: [
    {
      key: 'defaultChecked',
      kind: 'toggle',
      labelKey: 'defaultChecked',
      read: readSetting('defaultChecked'),
      apply: applySetting('defaultChecked'),
    },
    {
      key: 'mustBeChecked',
      kind: 'toggle',
      labelKey: 'mustBeChecked',
      hintKey: 'mustBeCheckedHint',
      read: readSetting('mustBeChecked'),
      apply: applySetting('mustBeChecked'),
    },
  ],
  upload: [
    {
      // Promoted: LeafField.formats (string[])
      key: 'accept',
      kind: 'chips',
      labelKey: 'accept',
      multi: true,
      options: [
        { value: 'image/*', labelKey: 'acceptImages' },
        { value: 'application/pdf', labelKey: 'acceptPdf' },
        { value: '.doc,.docx', labelKey: 'acceptWord' },
        { value: '.xls,.xlsx,.csv', labelKey: 'acceptSheets' },
        { value: 'video/*', labelKey: 'acceptVideo' },
        { value: 'audio/*', labelKey: 'acceptAudio' },
      ],
      read: (f) => f.formats ?? [],
      apply: (f, v) => {
        const next = { ...f };
        const arr = Array.isArray(v) ? (v as string[]) : [];
        if (arr.length === 0) delete next.formats;
        else next.formats = arr;
        return next;
      },
    },
    {
      // Promoted: LeafField.maxSize (bytes)
      key: 'maxSize',
      kind: 'number',
      labelKey: 'maxSize',
      defaultValue: 10,
      read: (f) => (typeof f.maxSize === 'number' ? Math.round(f.maxSize / (1024 * 1024)) : undefined),
      apply: (f, v) => {
        const next = { ...f };
        if (v === undefined || v === null || v === '') delete next.maxSize;
        else next.maxSize = Number(v) * 1024 * 1024;
        return next;
      },
    },
    {
      key: 'minSizeKb',
      kind: 'number',
      labelKey: 'minSizeKb',
      read: readSetting('minSizeKb'),
      apply: applySetting('minSizeKb'),
    },
    {
      key: 'maxResolution',
      kind: 'text',
      labelKey: 'maxResolution',
      placeholder: '4096×4096',
      read: readSetting('maxResolution'),
      apply: applySetting('maxResolution'),
    },
    {
      key: 'allowCamera',
      kind: 'toggle',
      labelKey: 'allowCamera',
      defaultValue: true,
      read: readSetting('allowCamera'),
      apply: applySetting('allowCamera'),
    },
    {
      key: 'storeAs',
      kind: 'select',
      labelKey: 'storeAs',
      options: [
        { value: 'private', labelKey: 'storeAsPrivate' },
        { value: 'submission', labelKey: 'storeAsSubmission' },
      ],
      defaultValue: 'submission',
      read: readSetting('storeAs'),
      apply: applySetting('storeAs'),
    },
  ],
  rating: [
    {
      key: 'max',
      kind: 'number',
      labelKey: 'max',
      defaultValue: 5,
      read: readSetting('max'),
      apply: applySetting('max'),
    },
    {
      key: 'icon',
      kind: 'select',
      labelKey: 'icon',
      options: [
        { value: 'star', labelKey: 'iconStar' },
        { value: 'heart', labelKey: 'iconHeart' },
        { value: 'thumbs', labelKey: 'iconThumbs' },
        { value: 'circle', labelKey: 'iconCircle' },
      ],
      defaultValue: 'star',
      read: readSetting('icon'),
      apply: applySetting('icon'),
    },
    {
      key: 'allowHalf',
      kind: 'toggle',
      labelKey: 'allowHalf',
      read: readSetting('allowHalf'),
      apply: applySetting('allowHalf'),
    },
    {
      key: 'showLabels',
      kind: 'toggle',
      labelKey: 'showLabels',
      read: readSetting('showLabels'),
      apply: applySetting('showLabels'),
    },
    {
      key: 'iconSize',
      kind: 'select',
      labelKey: 'iconSize',
      options: [
        { value: 'sm', labelKey: 'iconSizeSm' },
        { value: 'md', labelKey: 'iconSizeMd' },
        { value: 'lg', labelKey: 'iconSizeLg' },
      ],
      defaultValue: 'md',
      read: readSetting('iconSize'),
      apply: applySetting('iconSize'),
    },
  ],
  message: [
    {
      key: 'format',
      kind: 'select',
      labelKey: 'format',
      options: [
        { value: 'plain', labelKey: 'formatPlain' },
        { value: 'markdown', labelKey: 'formatMarkdown' },
      ],
      defaultValue: 'markdown',
      read: readSetting('format'),
      apply: applySetting('format'),
    },
    {
      key: 'tone',
      kind: 'select',
      labelKey: 'tone',
      options: [
        { value: 'plain', labelKey: 'tonePlain' },
        { value: 'info', labelKey: 'toneInfo' },
        { value: 'warn', labelKey: 'toneWarn' },
        { value: 'error', labelKey: 'toneDanger' },
        { value: 'success', labelKey: 'toneSuccess' },
      ],
      defaultValue: 'plain',
      // Promoted: LeafField.severity (info | warn | error | success). 'plain' ⇒ undefined.
      read: (f) => f.severity ?? 'plain',
      apply: (f, v) => {
        const next = { ...f };
        if (v === 'plain' || v === undefined || v === null || v === '') delete next.severity;
        else next.severity = v as 'info' | 'warn' | 'error' | 'success';
        return next;
      },
    },
    {
      key: 'showIcon',
      kind: 'toggle',
      labelKey: 'showIcon',
      defaultValue: true,
      read: readSetting('showIcon'),
      apply: applySetting('showIcon'),
    },
    {
      key: 'collapsible',
      kind: 'toggle',
      labelKey: 'collapsible',
      read: readSetting('collapsible'),
      apply: applySetting('collapsible'),
    },
    {
      // Promoted: LeafField.text (display body).
      key: 'messageBody',
      kind: 'code',
      labelKey: 'messageBody',
      hintKey: 'messageBodyHint',
      read: (f) => f.text,
      apply: (f, v) => {
        const next = { ...f };
        if (v === undefined || v === null || v === '') delete next.text;
        else next.text = String(v);
        return next;
      },
    },
  ],
  editor: [
    {
      key: 'minHeight',
      kind: 'number',
      labelKey: 'minHeight',
      defaultValue: 180,
      read: readSetting('minHeight'),
      apply: applySetting('minHeight'),
    },
    maxLengthNum,
    {
      key: 'toolbar',
      kind: 'chips',
      labelKey: 'toolbar',
      multi: true,
      options: [
        { value: 'bold', labelKey: 'toolbarBold' },
        { value: 'italic', labelKey: 'toolbarItalic' },
        { value: 'underline', labelKey: 'toolbarUnderline' },
        { value: 'list', labelKey: 'toolbarList' },
        { value: 'link', labelKey: 'toolbarLink' },
        { value: 'image', labelKey: 'toolbarImage' },
        { value: 'quote', labelKey: 'toolbarQuote' },
        { value: 'code', labelKey: 'toolbarCode' },
        { value: 'h2', labelKey: 'toolbarHeading' },
      ],
      defaultValue: ['bold', 'italic', 'list', 'link'],
      read: readSetting('toolbar'),
      apply: applySetting('toolbar'),
    },
    {
      key: 'allowPasteHtml',
      kind: 'toggle',
      labelKey: 'allowPasteHtml',
      read: readSetting('allowPasteHtml'),
      apply: applySetting('allowPasteHtml'),
    },
  ],
  calculate: [
    {
      // Promoted: LeafField.calculation
      key: 'expression',
      kind: 'code',
      labelKey: 'expression',
      hintKey: 'expressionHint',
      mono: true,
      read: (f) => f.calculation ?? '',
      apply: (f, v) => ({ ...f, calculation: String(v ?? '') }),
    },
    {
      key: 'returnType',
      kind: 'select',
      labelKey: 'returnType',
      options: [
        { value: 'number', labelKey: 'returnTypeNumber' },
        { value: 'string', labelKey: 'returnTypeString' },
        { value: 'date', labelKey: 'returnTypeDate' },
        { value: 'boolean', labelKey: 'returnTypeBoolean' },
      ],
      defaultValue: 'number',
      read: readSetting('returnType'),
      apply: applySetting('returnType'),
    },
    {
      key: 'showInForm',
      kind: 'toggle',
      labelKey: 'calcShowInForm',
      read: readSetting('showInForm'),
      apply: applySetting('showInForm'),
    },
    {
      key: 'recomputeOn',
      kind: 'select',
      labelKey: 'calcRecomputeOn',
      options: [
        { value: 'change', labelKey: 'calcOnChange' },
        { value: 'blur', labelKey: 'calcOnBlur' },
        { value: 'submit', labelKey: 'calcOnSubmit' },
      ],
      defaultValue: 'change',
      read: readSetting('recomputeOn'),
      apply: applySetting('recomputeOn'),
    },
  ],
  hidden: [
    {
      key: 'defaultExpr',
      kind: 'code',
      labelKey: 'defaultExpr',
      mono: true,
      read: readSetting('defaultExpr'),
      apply: applySetting('defaultExpr'),
    },
    {
      key: 'preserveOnReset',
      kind: 'toggle',
      labelKey: 'preserveOnReset',
      defaultValue: true,
      read: readSetting('preserveOnReset'),
      apply: applySetting('preserveOnReset'),
    },
  ],
  // ─── Tier-2 types pulled forward from the zn45 roadmap (D-09 → implemented) ──
  slider: [
    { key: 'min', kind: 'number', labelKey: 'min', defaultValue: 0, read: readSetting('min'), apply: applySetting('min') },
    { key: 'max', kind: 'number', labelKey: 'max', defaultValue: 100, read: readSetting('max'), apply: applySetting('max') },
    { key: 'step', kind: 'number', labelKey: 'step', defaultValue: 1, read: readSetting('step'), apply: applySetting('step') },
    { key: 'range', kind: 'toggle', labelKey: 'sliderRange', read: readSetting('range'), apply: applySetting('range') },
  ],
  'masked-text': [
    { key: 'mask', kind: 'text', labelKey: 'mask', mono: true, placeholder: '(999) 999-9999', read: readSetting('mask'), apply: applySetting('mask') },
    placeholderText,
  ],
  'multiple-upload': [
    { key: 'maxFiles', kind: 'number', labelKey: 'maxFiles', read: readSetting('maxFiles'), apply: applySetting('maxFiles') },
  ],
  map: [
    { key: 'zoom', kind: 'number', labelKey: 'mapZoom', defaultValue: 13, read: readSetting('zoom'), apply: applySetting('zoom') },
    { key: 'geocode', kind: 'toggle', labelKey: 'mapGeocode', defaultValue: true, read: readSetting('geocode'), apply: applySetting('geocode') },
  ],
  autocomplete: [placeholderText],
  'select-input': [placeholderText],
  time: [],
};

/** Resolve the Settings tab controls for a given field type (never throws). */
export function controlsForType(type: FormEngineFieldType): SettingsControl[] {
  return FIELD_TYPE_SETTINGS[type] ?? [];
}
