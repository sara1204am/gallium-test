'use client';

// REQ-33: per-field translations drawer. Edits `LeafField.translations` — a
// locale-keyed map of { label, placeholder, helpText }. Distinct from
// `I18nLabelEditor` (which edits a single I18nMap for one attribute); this
// drawer covers every translatable attribute of a field, per locale, in one
// place.

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Sidebar } from 'primereact/sidebar';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import type { FieldTranslations } from '@ga10/shared';

interface TranslationsDrawerProps {
  visible: boolean;
  onHide: () => void;
  languages: string[];
  value: FieldTranslations;
  onChange: (next: FieldTranslations) => void;
  fieldLabel: string;
}

type Attr = 'label' | 'placeholder' | 'helpText';

export function TranslationsDrawer({
  visible,
  onHide,
  languages,
  value,
  onChange,
  fieldLabel,
}: TranslationsDrawerProps) {
  const t = useTranslations('formEngine.editor');
  const [active, setActive] = useState(languages[0] ?? 'en');

  function update(locale: string, attr: Attr, text: string) {
    const next: FieldTranslations = { ...value };
    const bucket = { ...(next[locale] ?? {}) };
    if (text === '') {
      delete bucket[attr];
    } else {
      bucket[attr] = text;
    }
    if (Object.keys(bucket).length === 0) {
      delete next[locale];
    } else {
      next[locale] = bucket;
    }
    onChange(next);
  }

  return (
    <Sidebar visible={visible} onHide={onHide} position="right" style={{ width: 420 }}>
      <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 4 }}>
        {t('translations.title')}
      </h3>
      <p style={{ fontSize: 13, color: 'var(--color-muted)', marginBottom: 16 }}>{fieldLabel}</p>

      <div style={{ display: 'flex', gap: 4, marginBottom: 16, flexWrap: 'wrap' }}>
        {languages.map((lng) => (
          <button
            key={lng}
            type="button"
            onClick={() => setActive(lng)}
            style={{
              padding: '4px 10px',
              borderRadius: 'var(--radius)',
              border: '1px solid var(--color-border)',
              background: active === lng ? 'var(--color-primary)' : 'transparent',
              color: active === lng ? 'var(--color-primary-fg)' : 'var(--color-fg)',
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            {lng.toUpperCase()}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <label style={labelStyle}>
          <span>Label</span>
          <InputText
            value={value[active]?.label ?? ''}
            onChange={(e) => update(active, 'label', e.target.value)}
            className="w-full"
          />
        </label>
        <label style={labelStyle}>
          <span>Placeholder</span>
          <InputText
            value={value[active]?.placeholder ?? ''}
            onChange={(e) => update(active, 'placeholder', e.target.value)}
            className="w-full"
          />
        </label>
        <label style={labelStyle}>
          <span>Help text</span>
          <InputTextarea
            value={value[active]?.helpText ?? ''}
            onChange={(e) => update(active, 'helpText', e.target.value)}
            rows={3}
            autoResize
            className="w-full"
          />
        </label>
      </div>
    </Sidebar>
  );
}

const labelStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  fontSize: 13,
  fontWeight: 500,
};
