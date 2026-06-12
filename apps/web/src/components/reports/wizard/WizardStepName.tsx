'use client';
// [WIZ-EPIC]
import React from 'react';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { useTranslations } from 'next-intl';

interface Props {
  name: string;
  description: string;
  onChangeName: (v: string) => void;
  onChangeDescription: (v: string) => void;
  nameError?: string;
}

const NAME_MAX = 50;
const DESCRIPTION_MAX = 200;

export function WizardStepName({ name, description, onChangeName, onChangeDescription, nameError }: Props) {
  const t = useTranslations('reports.wizard');

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-semibold text-[var(--color-fg)]">{t('steps.name')}</h2>
        <p className="text-sm text-[var(--color-muted)] mt-1">{t('nameStepSubtitle')}</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-[var(--color-fg)]" htmlFor="wiz-name">
          {t('nameLabel')} <span className="text-[var(--color-danger)]">*</span>
        </label>
        <InputText
          id="wiz-name"
          value={name}
          onChange={(e) => onChangeName(e.target.value.slice(0, NAME_MAX))}
          placeholder={t('namePlaceholder')}
          className={`w-full ${nameError ? 'p-invalid' : ''}`}
          maxLength={NAME_MAX}
          autoFocus
        />
        <div className="flex items-center justify-between">
          {nameError ? <p className="text-xs text-[var(--color-danger)]">{nameError}</p> : <span />}
          <span className="text-xs text-[var(--color-faint)]">{name.length}/{NAME_MAX}</span>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-[var(--color-fg)]" htmlFor="wiz-desc">
          {t('descriptionLabel')} <span className="text-xs text-[var(--color-faint)] font-normal">({t('optional')})</span>
        </label>
        <InputTextarea
          id="wiz-desc"
          value={description}
          onChange={(e) => onChangeDescription(e.target.value.slice(0, DESCRIPTION_MAX))}
          placeholder={t('descriptionPlaceholder')}
          rows={3}
          className="w-full"
          maxLength={DESCRIPTION_MAX}
          autoResize
        />
        <span className="text-xs text-[var(--color-faint)] self-end">{description.length}/{DESCRIPTION_MAX}</span>
      </div>
    </div>
  );
}
