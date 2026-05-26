'use client';

// Form Engine — Field detail · Basics tab (spec §6.4).
//
// Field type dropdown · field key (locked when referenced by saved submissions)
// · label (I18nLabelEditor across project languages) · catalog binding (choice
// types only) · linked column · default value · hidden switch.

import { useMemo } from 'react';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { Dropdown } from 'primereact/dropdown';
import { InputSwitch } from 'primereact/inputswitch';
import type {
  ColumnDef,
  FormEngineFieldType,
  LeafField,
} from '@ga10/shared';
import { I18nLabelEditor } from '../../ui/I18nLabelEditor';
import {
  FIELD_TYPE_CATALOG,
  isChoiceField,
} from '../field-element';
import { applyLeafLabelMap, leafLabelMap } from './i18n-bridge';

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
}: BasicsTabProps) {
  const t = useTranslations('formEngine.editor');
  const tType = useTranslations('formEngine.editor.fieldType');
  const tCol = useTranslations('formEngine.editor.linkedColumn');

  const typeOptions = useMemo(
    () =>
      FIELD_TYPE_CATALOG.map((e) => ({
        value: e.type,
        label: tType(e.labelKey),
        icon: e.icon,
      })),
    [tType],
  );

  const catalogOptions = useMemo(
    () => [
      { value: null as string | null, label: t('catalogNone') },
      ...catalogs.map((c) => ({ value: c.code, label: c.name })),
    ],
    [catalogs, t],
  );

  const columnOptions = useMemo(
    () => [
      { value: null as string | null, label: tCol('none') },
      ...columns.map((c) => ({ value: c.id, label: c.name })),
    ],
    [columns, tCol],
  );

  const labelMap = leafLabelMap(field, languages, defaultLang);
  const choice = isChoiceField(field.type);

  const setType = (type: FormEngineFieldType) => {
    const next: LeafField = { ...field, type };
    // Leaving a choice type clears its catalog binding so the field stays valid.
    if (!isChoiceField(type) && field.catalogCode) {
      delete next.catalogCode;
    }
    if (type === 'calculate' && next.calculation == null) next.calculation = '';
    onChange(next);
  };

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
        <InputText
          id="fe-ed-basics-key"
          value={field.key}
          onChange={(e) => onChange({ ...field, key: e.target.value })}
          disabled={readOnly || keyLocked}
          className="w-full"
        />
        {keyLocked && <p className="fe-ed-field-hint">{t('keyLockedHint')}</p>}
      </div>

      <div className="fe-ed-field">
        <span className="fe-ed-field-label">{t('fieldLabel')}</span>
        <I18nLabelEditor
          value={labelMap}
          languages={languages}
          onChange={(map) => onChange(applyLeafLabelMap(field, map, defaultLang))}
          disabled={readOnly}
        />
      </div>

      {choice && (
        <div className="fe-ed-field">
          <label className="fe-ed-field-label" htmlFor="fe-ed-basics-catalog">
            {t('catalogBinding')}
          </label>
          <Dropdown
            inputId="fe-ed-basics-catalog"
            value={field.catalogCode ?? null}
            options={catalogOptions}
            onChange={(e) =>
              onChange({ ...field, catalogCode: e.value ?? undefined })
            }
            disabled={readOnly}
            showClear
          />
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
        <InputText
          id="fe-ed-basics-default"
          value={field.default == null ? '' : String(field.default)}
          onChange={(e) =>
            onChange({ ...field, default: e.target.value || null })
          }
          disabled={readOnly}
          className="w-full"
        />
      </div>

      <div className="fe-ed-switch-row">
        <span className="fe-ed-switch-text">
          <span className="fe-ed-switch-title">{t('hiddenField')}</span>
        </span>
        <InputSwitch
          checked={field.hidden === true}
          onChange={(e) => onChange({ ...field, hidden: e.value })}
          disabled={readOnly}
          aria-label={t('hiddenField')}
        />
      </div>
    </div>
  );
}
