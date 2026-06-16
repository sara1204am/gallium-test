'use client';

// Form Engine — Field Detail · Style tab (label cosmetics + live preview).
//
// Authors the additive `LeafField.style` sub-object — labelWeight / labelCase /
// labelColor / labelIcon. The renderer (publisher) reads these to bold the
// label, uppercase it, paint it accent, or prefix a small PrimeIcon. The
// preview block at the top renders a representative input + the field's label
// with the current style choices applied via inline CSS — it does NOT invoke
// the full Ga10FormsRenderer to keep this tab fast and self-contained.

import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import type { LeafField } from '@ga10/shared';

type LabelWeight = 'regular' | 'medium' | 'bold';
type LabelCase = 'normal' | 'upper' | 'small-caps';
type LabelColor = 'default' | 'muted' | 'accent' | 'success' | 'warning' | 'danger';

export interface StyleTabProps {
  field: LeafField;
  readOnly: boolean;
  onChange: (next: LeafField) => void;
}

const WEIGHTS: Array<{ value: LabelWeight; labelKey: string }> = [
  { value: 'regular', labelKey: 'weightRegular' },
  { value: 'medium', labelKey: 'weightMedium' },
  { value: 'bold', labelKey: 'weightBold' },
];

const CASES: Array<{ value: LabelCase; labelKey: string }> = [
  { value: 'normal', labelKey: 'caseNormal' },
  { value: 'upper', labelKey: 'caseUpper' },
  { value: 'small-caps', labelKey: 'caseSmallCaps' },
];

const COLOR_SWATCHES: Array<{
  value: LabelColor;
  labelKey: string;
  swatch: string;
}> = [
  { value: 'default', labelKey: 'colorDefault', swatch: 'var(--fe-ink)' },
  { value: 'muted', labelKey: 'colorMuted', swatch: 'var(--fe-ink-3)' },
  { value: 'accent', labelKey: 'colorAccent', swatch: 'var(--fe-accent)' },
  { value: 'success', labelKey: 'colorSuccess', swatch: 'var(--fe-good)' },
  { value: 'warning', labelKey: 'colorWarning', swatch: 'var(--fe-warn)' },
  { value: 'danger', labelKey: 'colorDanger', swatch: 'var(--fe-bad)' },
];

const COLOR_TO_CSS: Record<LabelColor, string> = {
  default: 'var(--fe-ink)',
  muted: 'var(--fe-ink-3)',
  accent: 'var(--fe-accent)',
  success: 'var(--fe-good)',
  warning: 'var(--fe-warn)',
  danger: 'var(--fe-bad)',
};

export function StyleTab({ field, readOnly, onChange }: StyleTabProps) {
  const t = useTranslations('formEngine.editor.styleTab');

  const style = field.style ?? {};
  const labelWeight = (style.labelWeight ?? 'regular') as LabelWeight;
  const labelCase = (style.labelCase ?? 'normal') as LabelCase;
  const labelColor = (style.labelColor ?? 'default') as LabelColor;
  const labelIcon = style.labelIcon ?? '';

  const setStyle = (patch: Partial<NonNullable<LeafField['style']>>) => {
    const nextStyle = { ...style, ...patch };
    // Drop empty fields so we don't persist noise.
    (Object.keys(nextStyle) as Array<keyof typeof nextStyle>).forEach((k) => {
      if (!nextStyle[k]) delete nextStyle[k];
    });
    const next: LeafField = { ...field };
    if (Object.keys(nextStyle).length === 0) delete next.style;
    else next.style = nextStyle;
    onChange(next);
  };

  const previewLabelStyle: React.CSSProperties = {
    fontWeight:
      labelWeight === 'bold' ? 700 : labelWeight === 'medium' ? 500 : 400,
    textTransform: labelCase === 'upper' ? 'uppercase' : undefined,
    fontVariantCaps: labelCase === 'small-caps' ? 'all-small-caps' : undefined,
    color: COLOR_TO_CSS[labelColor],
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
  };

  return (
    <div className="fe-ed-style">
      {/* Live preview */}
      <div className="fe-ed-style-preview">
        <span className="fe-ed-style-preview-caption">{t('previewLabel')}</span>
        <div className="fe-ed-style-preview-card">
          <span className="fe-ed-style-preview-label" style={previewLabelStyle}>
            {labelIcon && <i className={`pi pi-${labelIcon}`} aria-hidden />}
            {field.label || field.key}
          </span>
          <InputText
            type="text"
            disabled
            placeholder={t('previewSampleAnswer')}
            className="fe-ed-style-preview-input"
          />
        </div>
      </div>

      {/* Label weight */}
      <div className="fe-ed-field">
        <span className="fe-ed-field-label">{t('labelWeight')}</span>
        {/* biome-ignore lint/a11y/useSemanticElements: styled segmented control whose <Button> children are grouped via role/aria; a <fieldset> would inject default chrome and min-width that break this inline-flex layout */}
        <div className="fe-ed-segmented" role="group" aria-label={t('labelWeight')}>
          {WEIGHTS.map((w) => (
            <Button
              key={w.value}
              type="button"
              text
              size="small"
              aria-pressed={labelWeight === w.value}
              className={`fe-ed-segment${labelWeight === w.value ? ' is-on' : ''}`}
              disabled={readOnly}
              onClick={() => setStyle({ labelWeight: w.value })}
              label={t(w.labelKey)}
            />
          ))}
        </div>
      </div>

      {/* Label case */}
      <div className="fe-ed-field">
        <span className="fe-ed-field-label">{t('labelCase')}</span>
        {/* biome-ignore lint/a11y/useSemanticElements: styled segmented control whose <Button> children are grouped via role/aria; a <fieldset> would inject default chrome and min-width that break this inline-flex layout */}
        <div className="fe-ed-segmented" role="group" aria-label={t('labelCase')}>
          {CASES.map((c) => (
            <Button
              key={c.value}
              type="button"
              text
              size="small"
              aria-pressed={labelCase === c.value}
              className={`fe-ed-segment${labelCase === c.value ? ' is-on' : ''}`}
              disabled={readOnly}
              onClick={() => setStyle({ labelCase: c.value })}
              label={t(c.labelKey)}
            />
          ))}
        </div>
      </div>

      {/* Label color */}
      <div className="fe-ed-field">
        <span className="fe-ed-field-label">{t('labelColor')}</span>
        {/* biome-ignore lint/a11y/useSemanticElements: styled swatch group whose <Button> children are grouped via role/aria; a <fieldset> would inject default chrome that breaks this flex-wrap layout */}
        <div className="fe-ed-swatches" role="group" aria-label={t('labelColor')}>
          {COLOR_SWATCHES.map((c) => (
            <Button
              key={c.value}
              type="button"
              text
              size="small"
              tooltip={t(c.labelKey)}
              aria-label={t(c.labelKey)}
              aria-pressed={labelColor === c.value}
              className={`fe-ed-swatch${labelColor === c.value ? ' is-on' : ''}`}
              disabled={readOnly}
              onClick={() => setStyle({ labelColor: c.value })}
            >
              <span
                className="fe-ed-swatch-dot"
                style={{ background: c.swatch }}
                aria-hidden
              />
              <span className="fe-ed-swatch-label">{t(c.labelKey)}</span>
            </Button>
          ))}
        </div>
      </div>

      {/* Label icon */}
      <div className="fe-ed-field">
        <label className="fe-ed-field-label" htmlFor="fe-ed-style-icon">
          {t('labelIcon')}
        </label>
        <InputText
          id="fe-ed-style-icon"
          className="fe-ed-mono-input w-full"
          value={labelIcon}
          onChange={(e) => setStyle({ labelIcon: e.target.value })}
          disabled={readOnly}
          placeholder={t('iconPlaceholder')}
        />
        {/* biome-ignore lint/a11y/useSemanticElements: styled icon-suggestion group whose <Button> children are grouped via role/aria; a <fieldset> would inject default chrome that breaks this flex-wrap layout */}
        <div className="fe-ed-icon-suggestions" role="group" aria-label={t('iconSuggestions')}>
          {ICON_SUGGESTIONS.map((icon) => {
            const on = labelIcon === icon;
            return (
              <Button
                key={icon}
                type="button"
                text
                size="small"
                aria-pressed={on}
                aria-label={icon}
                title={icon}
                className={`fe-ed-icon-suggestion${on ? ' is-on' : ''}`}
                disabled={readOnly}
                onClick={() =>
                  setStyle({ labelIcon: on ? undefined : icon })
                }
                icon={`pi pi-${icon}`}
              />
            );
          })}
        </div>
        {labelIcon && (
          <Button
            type="button"
            text
            size="small"
            icon="pi pi-times"
            className="fe-ed-style-icon-clear"
            disabled={readOnly}
            onClick={() => setStyle({ labelIcon: undefined })}
            label={t('iconClear')}
          />
        )}
      </div>
    </div>
  );
}

/**
 * Curated PrimeIcon shortlist matching the prototype's `IconPickerRow` choices
 * for `AppearanceTab` (file-extras.jsx). Names omit the `pi-` prefix.
 */
const ICON_SUGGESTIONS = [
  'user',
  'envelope',
  'phone',
  'calendar',
  'star',
  'flag',
  'heart',
  'check-circle',
  'exclamation-triangle',
  'globe',
  'map-marker',
  'briefcase',
  'book',
  'key',
  'file',
  'image',
  'video',
  'dollar',
];
