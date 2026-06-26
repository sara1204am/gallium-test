'use client';

// Form Engine — Field Detail · Settings tab (Claude prototype parity).
//
// Conditional per-type settings. The control table lives in `field-settings.ts`
// (mirroring the prototype's `FIELD_TYPES[type].config[]`). Each control is read
// from / written to the field via its `read` / `apply` pair — promoted keys go
// to their LeafField columns (step / maxFractionDigits / showTime / maxSize /
// formats / text / severity / calculation), the rest land under
// `LeafField.settings` so it's additive (no migration needed).
//
// The Hidden field switch (formerly in Basics) lives at the bottom of this tab
// — it is "extra configuration" common to every type.

import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { InputNumber } from 'primereact/inputnumber';
import { InputTextarea } from 'primereact/inputtextarea';
import { InputSwitch } from 'primereact/inputswitch';
import { Dropdown } from 'primereact/dropdown';
import { Button } from 'primereact/button';
import type { LeafField } from '@ga10/shared';
import { fieldTypeLabelKey } from '../field-element';
import {
  controlsForType,
  type SettingsControl,
} from './field-settings';

export interface SettingsTabProps {
  field: LeafField;
  readOnly: boolean;
  onChange: (next: LeafField) => void;
}

export function SettingsTab({ field, readOnly, onChange }: SettingsTabProps) {
  const t = useTranslations('formEngine.editor.settingsTab');
  const tCtl = useTranslations('formEngine.editor.settingsTab.control');
  const tType = useTranslations('formEngine.editor.fieldType');
  const pickAny = t('chipPickAny');

  const controls = controlsForType(field.type);
  const typeName = tType(fieldTypeLabelKey(field.type));

  return (
    <div className="fe-ed-settings">
      <div className="fe-ed-settings-banner">
        <i className="pi pi-sparkles" aria-hidden />
        <span>{t('info', { typeName })}</span>
      </div>

      {controls.length === 0 ? (
        <div className="fe-ed-settings-empty">{t('noConfig')}</div>
      ) : (
        controls.map((c) => (
          <ControlRow
            key={c.key}
            control={c}
            field={field}
            readOnly={readOnly}
            onChange={onChange}
            tCtl={tCtl}
            pickAny={pickAny}
          />
        ))
      )}

      {/* The shared Hidden toggle (formerly in Basics) lives in Settings. */}
      <div className="fe-ed-switch-row">
        <span className="fe-ed-switch-text">
          <span className="fe-ed-switch-title">{t('hiddenField')}</span>
          <span className="fe-ed-switch-hint">{t('hiddenFieldHint')}</span>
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

interface ControlRowProps {
  control: SettingsControl;
  field: LeafField;
  readOnly: boolean;
  onChange: (next: LeafField) => void;
  tCtl: ReturnType<typeof useTranslations>;
  pickAny: string;
}

function ControlRow({ control, field, readOnly, onChange, tCtl, pickAny }: ControlRowProps) {
  const label = tCtl(control.labelKey);
  const hint = control.hintKey ? tCtl(control.hintKey) : undefined;
  const raw = control.read(field);
  // Apply default when nothing stored.
  const value = raw === undefined || raw === null ? control.defaultValue : raw;

  if (control.kind === 'toggle') {
    return (
      <div className="fe-ed-switch-row">
        <span className="fe-ed-switch-text">
          <span className="fe-ed-switch-title">{label}</span>
          {hint && <span className="fe-ed-switch-hint">{hint}</span>}
        </span>
        <InputSwitch
          checked={value === true}
          onChange={(e) => onChange(control.apply(field, e.value))}
          disabled={readOnly}
          aria-label={label}
        />
      </div>
    );
  }

  if (control.kind === 'select') {
    const opts = (control.options ?? []).map((o) => ({
      value: o.value,
      label: tCtl(o.labelKey),
    }));
    return (
      <div className="fe-ed-field">
        <label className="fe-ed-field-label" htmlFor={`fe-set-${control.key}`}>
          {label}
        </label>
        <Dropdown
          inputId={`fe-set-${control.key}`}
          value={value ?? null}
          options={opts}
          onChange={(e) => onChange(control.apply(field, e.value))}
          disabled={readOnly}
        />
        {hint && <p className="fe-ed-field-hint">{hint}</p>}
      </div>
    );
  }

  if (control.kind === 'chips') {
    const arr = Array.isArray(value) ? (value as Array<string | number>) : [];
    const toggle = (v: string | number) => {
      const has = arr.includes(v);
      if (control.multi) {
        onChange(control.apply(field, has ? arr.filter((x) => x !== v) : [...arr, v]));
      } else {
        onChange(control.apply(field, has ? [] : [v]));
      }
    };
    return (
      <div className="fe-ed-field">
        <span className="fe-ed-field-label">
          {label}
          {control.multi && (
            <span className="fe-ed-field-suffix"> · {pickAny}</span>
          )}
        </span>
        <div className="fe-ed-chips">
          {(control.options ?? []).map((o) => {
            const on = arr.includes(o.value as string);
            // Resolve the friendly label via i18n; fall back to the raw value
            // when the labelKey is missing from the messages bundle.
            let label: string;
            try {
              label = tCtl(o.labelKey);
            } catch {
              label = String(o.value);
            }
            return (
              <Button
                key={String(o.value)}
                type="button"
                text
                size="small"
                aria-pressed={on}
                className={`fe-ed-chip-toggle${on ? ' is-on' : ''}`}
                disabled={readOnly}
                onClick={() => toggle(o.value as string)}
              >
                {on && (
                  <i
                    className="pi pi-check"
                    aria-hidden
                    style={{ fontSize: 10 }}
                  />
                )}
                {label}
              </Button>
            );
          })}
        </div>
        {hint && <p className="fe-ed-field-hint">{hint}</p>}
      </div>
    );
  }

  if (control.kind === 'number') {
    const numValue = typeof value === 'number' ? value : value != null && value !== ''
      ? Number(value)
      : null;
    return (
      <div className="fe-ed-field">
        <label className="fe-ed-field-label" htmlFor={`fe-set-${control.key}`}>
          {label}
        </label>
        <InputNumber
          inputId={`fe-set-${control.key}`}
          value={numValue}
          onValueChange={(e) =>
            onChange(control.apply(field, e.value ?? undefined))
          }
          disabled={readOnly}
          useGrouping={false}
          showButtons={false}
          placeholder={control.placeholder}
        />
        {hint && <p className="fe-ed-field-hint">{hint}</p>}
      </div>
    );
  }

  if (control.kind === 'code') {
    return (
      <div className="fe-ed-field">
        <label className="fe-ed-field-label" htmlFor={`fe-set-${control.key}`}>
          {label}
        </label>
        <InputTextarea
          id={`fe-set-${control.key}`}
          className="fe-ed-mono-input"
          value={value == null ? '' : String(value)}
          onChange={(e) => onChange(control.apply(field, e.target.value))}
          rows={4}
          autoResize
          disabled={readOnly}
          placeholder={control.placeholder}
          spellCheck={false}
        />
        {hint && <p className="fe-ed-field-hint">{hint}</p>}
      </div>
    );
  }

  // Default — text
  return (
    <div className="fe-ed-field">
      <label className="fe-ed-field-label" htmlFor={`fe-set-${control.key}`}>
        {label}
      </label>
      <InputText
        id={`fe-set-${control.key}`}
        className={control.mono ? 'fe-ed-mono-input w-full' : 'w-full'}
        value={value == null ? '' : String(value)}
        onChange={(e) => onChange(control.apply(field, e.target.value))}
        disabled={readOnly}
        placeholder={control.placeholder}
      />
      {hint && <p className="fe-ed-field-hint">{hint}</p>}
    </div>
  );
}
