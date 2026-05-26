'use client';

// Form Engine — Field detail · Basics tab (Claude prototype parity).
//
// Field type dropdown · field key (locked + padlock icon + gray "Locked:
// referenced by saved submissions" hint when the key is referenced by saved
// submissions) · field label (I18nLabelEditor + "Auto-translate" toggle that,
// when on, surfaces a "Translate…" button on each non-default-language row —
// the actual call goes through `useAiTranslateText` and a toast bubbles up the
// "AI translate is disabled" message when the capability is off) · catalog
// binding (choice types — surfaces the in-editor CatalogPicker) · linked column
// · default value. The `hidden` switch moved to Settings.

import { useCallback, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { Button } from 'primereact/button';
import { InputSwitch } from 'primereact/inputswitch';
import { InputTextarea } from 'primereact/inputtextarea';
import type {
  ColumnDef,
  FormEngineFieldType,
  I18nMap,
  LeafField,
} from '@ga10/shared';
import {
  FIELD_TYPE_CATALOG,
  isChoiceField,
} from '../field-element';
import {
  useAiTranslateText,
  useFormEngineAiEnabled,
} from '../../hooks/useFormEngine';
import { applyLeafLabelMap, leafLabelMap } from './i18n-bridge';

/** Languages that read right-to-left — flip input direction for these. */
const RTL_LANGS = new Set(['ar', 'he', 'fa', 'ur']);

export interface CatalogChoice {
  /** Catalog `code` written to `field.catalogCode`. */
  code: string;
  name: string;
}

export interface BasicsTabProps {
  field: LeafField;
  languages: string[];
  defaultLang: string;
  columns: ColumnDef[];
  catalogs: CatalogChoice[];
  /** True when the field key is referenced by saved submissions (locked). */
  keyLocked: boolean;
  readOnly: boolean;
  onChange: (next: LeafField) => void;
  /** Surface AI-disabled toast back to the editor. */
  onAiDisabledHint?: () => void;
  /**
   * Open the in-editor CatalogPicker modal. When omitted (tests / non-choice
   * fields), the binding section falls back to a plain dropdown so the panel
   * remains operable.
   */
  onOpenCatalogPicker?: () => void;
}

export function BasicsTab({
  field,
  languages,
  defaultLang,
  columns,
  catalogs,
  keyLocked,
  readOnly,
  onChange,
  onAiDisabledHint,
  onOpenCatalogPicker,
}: BasicsTabProps) {
  const t = useTranslations('formEngine.editor');
  const tType = useTranslations('formEngine.editor.fieldType');
  const tCol = useTranslations('formEngine.editor.linkedColumn');
  const tAt = useTranslations('formEngine.editor.autoTranslate');
  const aiEnabled = useFormEngineAiEnabled();
  const translateMut = useAiTranslateText();
  const [autoTranslate, setAutoTranslate] = useState(false);
  const [translatingLang, setTranslatingLang] = useState<string | null>(null);

  const typeOptions = useMemo(
    () =>
      FIELD_TYPE_CATALOG.map((e) => ({
        value: e.type,
        label: tType(e.labelKey),
        icon: e.icon,
      })),
    [tType],
  );

  const columnOptions = useMemo(
    () => [
      { value: null as string | null, label: tCol('none') },
      ...columns.map((c) => ({ value: c.id, label: c.name })),
    ],
    [columns, tCol],
  );

  // Fallback list used only when no picker callback is wired (legacy tests).
  const fallbackCatalogOptions = useMemo(
    () => [
      { value: null as string | null, label: t('catalogNone') },
      ...catalogs.map((c) => ({ value: c.code, label: c.name })),
    ],
    [catalogs, t],
  );

  const labelMap = leafLabelMap(field, languages, defaultLang);
  const choice = isChoiceField(field.type);
  const boundCatalog =
    field.catalogCode != null
      ? catalogs.find((c) => c.code === field.catalogCode) ?? {
          code: field.catalogCode,
          name: field.catalogCode,
        }
      : null;

  const setType = (type: FormEngineFieldType) => {
    const next: LeafField = { ...field, type };
    // Leaving a choice type clears its catalog binding so the field stays valid.
    if (!isChoiceField(type) && field.catalogCode) {
      delete next.catalogCode;
    }
    if (type === 'calculate' && next.calculation == null) next.calculation = '';
    onChange(next);
  };

  const setLang = (lang: string, next: string) => {
    onChange(applyLeafLabelMap(field, { ...labelMap, [lang]: next }, defaultLang));
  };

  const handleTranslate = useCallback(
    (lang: string) => {
      if (!aiEnabled) {
        onAiDisabledHint?.();
        return;
      }
      const sourceText = labelMap[defaultLang];
      if (!sourceText) return;
      setTranslatingLang(lang);
      translateMut.mutate(
        {
          text: sourceText,
          sourceLanguage: defaultLang,
          targetLanguages: [lang],
        },
        {
          onSuccess: (res: Record<string, string>) => {
            const value = res[lang];
            if (typeof value === 'string') {
              const nextMap: I18nMap = { ...labelMap, [lang]: value };
              onChange(applyLeafLabelMap(field, nextMap, defaultLang));
            }
          },
          onSettled: () => setTranslatingLang(null),
        },
      );
    },
    [aiEnabled, defaultLang, field, labelMap, onAiDisabledHint, onChange, translateMut],
  );

  return (
    <div>
      <div className="fe-ed-field">
        <label className="fe-ed-field-label" htmlFor="fe-ed-basics-type">
          {t('fieldTypeLabel')}
        </label>
        <Dropdown
          inputId="fe-ed-basics-type"
          value={field.type}
          options={typeOptions}
          onChange={(e) => setType(e.value as FormEngineFieldType)}
          disabled={readOnly}
          itemTemplate={(opt) => (
            <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
              <i className={opt.icon} aria-hidden />
              {opt.label}
            </span>
          )}
        />
      </div>

      <div className="fe-ed-field">
        <label className="fe-ed-field-label" htmlFor="fe-ed-basics-key">
          {t('fieldKeyLabel')}
        </label>
        <span className={`fe-ed-key-input${keyLocked ? ' is-locked' : ''}`}>
          {keyLocked && (
            <i className="pi pi-lock fe-ed-key-input-lock" aria-hidden />
          )}
          <InputText
            id="fe-ed-basics-key"
            value={field.key}
            onChange={(e) => onChange({ ...field, key: e.target.value })}
            disabled={readOnly || keyLocked}
            className="w-full"
          />
        </span>
        {keyLocked && <p className="fe-ed-field-hint">{t('keyLockedHint')}</p>}
      </div>

      <div className="fe-ed-field">
        <div className="fe-ed-field-labelrow">
          <span className="fe-ed-field-label">{t('fieldLabel')}</span>
          <span className="fe-ed-field-label-actions">
            <span className="fe-ed-field-label-toggle-label">
              {tAt('toggleLabel')}
            </span>
            <InputSwitch
              checked={autoTranslate}
              onChange={(e) => setAutoTranslate(!!e.value)}
              disabled={readOnly}
              aria-label={tAt('toggleLabel')}
            />
          </span>
        </div>
        <fieldset className="fe-i18n-editor" aria-label={t('fieldLabel')}>
          {languages.map((lang) => {
            const isDefault = lang === defaultLang;
            const dir = RTL_LANGS.has(lang) ? 'rtl' : undefined;
            const fieldId = `fe-i18n-${lang}`;
            const value = labelMap[lang] ?? '';
            const isMultiline = false;
            return (
              <div
                key={lang}
                className={`fe-i18n-editor-row${isMultiline ? ' is-multiline' : ''}`}
              >
                <label className="fe-i18n-lang-code" htmlFor={fieldId}>
                  {lang}
                </label>
                <InputText
                  id={fieldId}
                  className="fe-i18n-input"
                  value={value}
                  onChange={(e) => setLang(lang, e.target.value)}
                  disabled={readOnly}
                  dir={dir}
                />
                {autoTranslate && !isDefault && (
                  <Button
                    type="button"
                    icon="pi pi-sparkles"
                    size="small"
                    text
                    label={tAt('translateButton')}
                    loading={translatingLang === lang}
                    disabled={
                      readOnly || !labelMap[defaultLang]
                    }
                    onClick={() => handleTranslate(lang)}
                    className="fe-i18n-translate-btn"
                  />
                )}
              </div>
            );
          })}
        </fieldset>
      </div>

      {choice && (
        <div className="fe-ed-field">
          <label className="fe-ed-field-label" htmlFor="fe-ed-basics-catalog">
            {t('catalogBinding')}
          </label>
          {onOpenCatalogPicker ? (
            boundCatalog ? (
              <div className="fe-ed-catalog-chip" id="fe-ed-basics-catalog">
                <span className="fe-ed-catalog-chip-icon" aria-hidden>
                  <i className="pi pi-tag" />
                </span>
                <span className="fe-ed-catalog-chip-name">
                  {boundCatalog.name}
                </span>
                <Button
                  type="button"
                  icon="pi pi-refresh"
                  label={t('catalogChange')}
                  text
                  size="small"
                  disabled={readOnly}
                  onClick={onOpenCatalogPicker}
                />
                <Button
                  type="button"
                  icon="pi pi-times"
                  rounded
                  text
                  size="small"
                  severity="danger"
                  disabled={readOnly}
                  aria-label={t('catalogClear')}
                  onClick={() => {
                    const next = { ...field };
                    delete next.catalogCode;
                    onChange(next);
                  }}
                />
              </div>
            ) : (
              // Catalog-picker affordance is a large dashed card with a
              // stacked title + hint and a trailing arrow icon. PR `Button`
              // forces a single-row flex layout that breaks the prototype's
              // multi-line content, so we keep a native `<button>` and add
              // the visual chrome via `.fe-ed-catalog-pickbtn` in editor.css.
              <button
                type="button"
                id="fe-ed-basics-catalog"
                className="fe-ed-catalog-pickbtn"
                disabled={readOnly}
                onClick={onOpenCatalogPicker}
                aria-label={t('catalogChoose')}
              >
                <span className="fe-ed-catalog-pickbtn-icon" aria-hidden>
                  <i className="pi pi-tag" />
                </span>
                <span className="fe-ed-catalog-pickbtn-text">
                  <span className="fe-ed-catalog-pickbtn-title">
                    {t('catalogChoose')}
                  </span>
                  <span className="fe-ed-catalog-pickbtn-hint">
                    {t('catalogChip')}
                  </span>
                </span>
                <i className="pi pi-arrow-right" aria-hidden />
              </button>
            )
          ) : (
            <Dropdown
              inputId="fe-ed-basics-catalog"
              value={field.catalogCode ?? null}
              options={fallbackCatalogOptions}
              onChange={(e) =>
                onChange({ ...field, catalogCode: e.value ?? undefined })
              }
              disabled={readOnly}
              showClear
            />
          )}
        </div>
      )}

      <div className="fe-ed-field">
        <label className="fe-ed-field-label" htmlFor="fe-ed-basics-column">
          {tCol('label')}
        </label>
        <Dropdown
          inputId="fe-ed-basics-column"
          value={field.linkedColumnKey ?? null}
          options={columnOptions}
          onChange={(e) =>
            onChange({ ...field, linkedColumnKey: e.value ?? undefined })
          }
          disabled={readOnly}
          showClear
        />
        <p className="fe-ed-field-hint">{tCol('help')}</p>
      </div>

      <div className="fe-ed-field">
        <label className="fe-ed-field-label" htmlFor="fe-ed-basics-default">
          {t('defaultValue')}
        </label>
        {field.type === 'message' ? (
          <InputTextarea
            id="fe-ed-basics-default"
            value={field.default == null ? '' : String(field.default)}
            onChange={(e) =>
              onChange({ ...field, default: e.target.value || null })
            }
            disabled={readOnly}
            rows={2}
            autoResize
            className="w-full"
          />
        ) : (
          <InputText
            id="fe-ed-basics-default"
            value={field.default == null ? '' : String(field.default)}
            onChange={(e) =>
              onChange({ ...field, default: e.target.value || null })
            }
            disabled={readOnly}
            className="w-full"
          />
        )}
      </div>
    </div>
  );
}
