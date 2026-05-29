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

export function WizardStepName({ name, description, onChangeName, onChangeDescription, nameError }: Props) {
  const t = useTranslations('reports.wizard');

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-lg font-semibold text-gray-900">{t('steps.name')}</h2>
        <p className="text-sm text-gray-500 mt-1">{t('nameStepSubtitle')}</p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-gray-700" htmlFor="wiz-name">
          {t('nameLabel')} <span className="text-red-500">*</span>
        </label>
        <InputText
          id="wiz-name"
          value={name}
          onChange={(e) => onChangeName(e.target.value)}
          placeholder={t('namePlaceholder')}
          className={`w-full ${nameError ? 'p-invalid' : ''}`}
          autoFocus
        />
        {nameError && <p className="text-xs text-red-500">{nameError}</p>}
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-gray-700" htmlFor="wiz-desc">
          {t('descriptionLabel')} <span className="text-xs text-gray-400 font-normal">({t('optional')})</span>
        </label>
        <InputTextarea
          id="wiz-desc"
          value={description}
          onChange={(e) => onChangeDescription(e.target.value)}
          placeholder={t('descriptionPlaceholder')}
          rows={3}
          className="w-full"
          autoResize
        />
      </div>
    </div>
  );
}
