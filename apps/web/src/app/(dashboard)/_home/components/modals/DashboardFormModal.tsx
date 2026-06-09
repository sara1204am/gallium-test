'use client';

// Dashboard Builder — create / edit dashboard form.
// Faithful port of the prototype `DashboardFormModal`: Name (required), Icon
// (optional, via IconPicker), and a Starter-template grid (create mode only).
//
// Name length: the prototype caps at 40, but the backend accepts up to 120.
// We follow the backend limit (120) as the source of truth.

import { type ReactNode, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { STARTER_TEMPLATES } from '@ga10/shared';
import { Modal } from '../Modal';
import { ModalHead } from '../ModalHead';
import { IconPicker } from './IconPicker';

/** Starter-template keys, in display order (Blank / Summary / Operations). */
export type StarterTemplateKey = keyof typeof STARTER_TEMPLATES;
const TEMPLATE_KEYS = Object.keys(STARTER_TEMPLATES) as StarterTemplateKey[];

/** Max name length — aligned to the backend (the prototype showed 40). */
const NAME_MAX = 120;

export interface DashboardFormValues {
  name: string;
  icon: string | null;
  /** Selected starter template — only meaningful in create mode. */
  template?: StarterTemplateKey;
}

export interface DashboardFormModalProps {
  visible: boolean;
  onHide: () => void;
  mode: 'create' | 'edit';
  /** Prefilled values in edit mode. */
  initial?: { name: string; icon: string | null };
  onSubmit: (values: DashboardFormValues) => void;
}

function TemplateMini({ templateKey }: { templateKey: StarterTemplateKey }): ReactNode {
  if (templateKey === 'blank') {
    return (
      <div
        style={{
          height: 44,
          border: '1px dashed var(--g-border-strong)',
          borderRadius: 4,
          display: 'grid',
          placeItems: 'center',
          color: 'var(--g-faint)',
        }}
      >
        <i className="pi pi-plus" style={{ fontSize: 13 }} />
      </div>
    );
  }
  return (
    <>
      <div className="r" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>
        {[0, 1, 2, 3].map((j) => (
          <i key={j} />
        ))}
      </div>
      <div className="r" style={{ gridTemplateColumns: '2fr 1fr' }}>
        {[0, 1].map((j) => (
          <i key={j} style={{ height: 22 }} />
        ))}
      </div>
    </>
  );
}

export function DashboardFormModal({
  visible,
  onHide,
  mode,
  initial,
  onSubmit,
}: DashboardFormModalProps) {
  const t = useTranslations('dashboardPages.builder');
  const [name, setName] = useState(initial?.name ?? '');
  const [icon, setIcon] = useState<string | null>(initial?.icon ?? 'pi-th-large');
  const [tpl, setTpl] = useState<StarterTemplateKey>('blank');
  const [touched, setTouched] = useState(false);

  const trimmed = name.trim();
  const err =
    trimmed.length === 0
      ? t('form.errors.required')
      : trimmed.length > NAME_MAX
        ? t('form.errors.maxLength', { max: NAME_MAX })
        : '';
  const valid = !err;

  const submit = () => {
    setTouched(true);
    if (valid) {
      onSubmit({
        name: trimmed,
        icon,
        ...(mode === 'create' ? { template: tpl } : {}),
      });
    }
  };

  // Localized template name/desc keyed by template key; falls back to the
  // shared constant's English copy.
  const templateLabel = (key: StarterTemplateKey, field: 'name' | 'desc') =>
    t(`form.templates.${key}.${field}`);

  return (
    <Modal visible={visible} onHide={onHide} width={560}>
      <ModalHead
        icon={mode === 'edit' ? 'pi-pencil' : 'pi-plus'}
        title={mode === 'edit' ? t('form.editTitle') : t('form.createTitle')}
        sub={mode === 'edit' ? t('form.editSubtitle') : t('form.createSubtitle')}
        onClose={onHide}
      />
      <div className="modal__body">
        <div className="field">
          <label>
            {t('form.name')} <span style={{ color: 'var(--g-red)' }}>*</span>
          </label>
          <InputText
            className={touched && err ? 'p-invalid' : ''}
            value={name}
            autoFocus
            maxLength={NAME_MAX}
            style={{ width: '100%' }}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => setTouched(true)}
            placeholder={t('form.namePlaceholder')}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
          />
          {touched && err && <div className="err">{err}</div>}
        </div>

        <div className="field">
          <label>
            {t('form.icon')}{' '}
            <span style={{ color: 'var(--g-muted)', fontWeight: 400 }}>
              {t('form.iconOptional')}
            </span>
          </label>
          <IconPicker value={icon} onChange={setIcon} />
        </div>

        {mode !== 'edit' && (
          <div className="field" style={{ marginBottom: 0 }}>
            <label>{t('form.starterTemplate')}</label>
            <div className="tpl-grid">
              {TEMPLATE_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`tpl${tpl === key ? ' active' : ''}`}
                  onClick={() => setTpl(key)}
                >
                  <div className="tpl__name">{templateLabel(key, 'name')}</div>
                  <div className="tpl__mini">
                    <TemplateMini templateKey={key} />
                  </div>
                  <div className="tpl__desc">{templateLabel(key, 'desc')}</div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="modal__foot">
        <Button label={t('common.cancel')} text severity="secondary" onClick={onHide} />
        <Button
          label={mode === 'edit' ? t('form.saveChanges') : t('form.createButton')}
          icon="pi pi-check"
          onClick={submit}
          disabled={touched && !valid}
        />
      </div>
    </Modal>
  );
}
