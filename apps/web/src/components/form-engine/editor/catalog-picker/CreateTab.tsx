'use client';

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import { InputTextarea } from 'primereact/inputtextarea';
import { useCreateCatalog } from '../../hooks/useFormEngine';
import { parseOptionsText, projectCatalogCode } from './helpers';
import { OptionsDisclosure } from './OptionsDisclosure';
import type { CatalogPick } from './types';

interface CreateTabProps {
  componentId: string | null;
  defaultLanguage: string;
  onPick: (pick: CatalogPick) => void;
}

export function CreateTab({ componentId, defaultLanguage, onPick }: CreateTabProps) {
  const t = useTranslations('formEngine.editor.catalogPicker');
  const create = useCreateCatalog();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [optionsText, setOptionsText] = useState('yes|Yes\nno|No');
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const parsed = useMemo(() => parseOptionsText(optionsText, defaultLanguage), [
    optionsText,
    defaultLanguage,
  ]);
  const canSave = name.trim().length > 0 && parsed.length > 0;

  function handleSave() {
    setError(null);
    create.mutate(
      {
        name: name.trim(),
        description: description.trim() || undefined,
        options: parsed,
        componentId: componentId ?? null,
      },
      {
        onSuccess: (cat) => {
          onPick({ code: projectCatalogCode(cat), name: cat.name });
        },
        onError: () => setError(t('createError')),
      },
    );
  }

  return (
    <div className="fe-ed-cp-create">
      <div className="fe-ed-cp-create-form">
        <div className="fe-ed-field">
          <label className="fe-ed-field-label" htmlFor="fe-ed-cp-create-name">
            {t('createNameLabel')}
          </label>
          <InputText
            id="fe-ed-cp-create-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('createNamePlaceholder')}
            className="w-full"
          />
        </div>

        <div className="fe-ed-field">
          <label className="fe-ed-field-label" htmlFor="fe-ed-cp-create-desc">
            {t('createDescriptionLabel')}
          </label>
          <InputTextarea
            id="fe-ed-cp-create-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t('createDescriptionPlaceholder')}
            rows={2}
            autoResize
            className="w-full"
          />
        </div>

        <div className="fe-ed-field">
          <label className="fe-ed-field-label" htmlFor="fe-ed-cp-create-opts">
            {t('createOptionsLabel')}
          </label>
          <InputTextarea
            id="fe-ed-cp-create-opts"
            value={optionsText}
            onChange={(e) => setOptionsText(e.target.value)}
            placeholder={t('createOptionsPlaceholder')}
            rows={8}
            className="w-full fe-ed-cp-create-opts"
            spellCheck={false}
          />
          <p className="fe-ed-field-hint">{t('createOptionsHint')}</p>
          {parsed.length === 0 && (
            <p className="fe-ed-field-hint" style={{ color: 'var(--fe-bad)' }}>
              {t('createOptionsEmpty')}
            </p>
          )}
        </div>

        {error && (
          <div
            className="fe-ed-empty"
            style={{ padding: 10, color: 'var(--fe-bad)' }}
          >
            <i className="pi pi-exclamation-triangle" aria-hidden />
            <span className="fe-ed-empty-text">{error}</span>
          </div>
        )}
      </div>

      <aside className="fe-ed-cp-create-preview">
        <OptionsDisclosure
          options={parsed}
          defaultLanguage={defaultLanguage}
          open={showAll}
          onToggle={() => setShowAll((v) => !v)}
        />
        <div className="fe-ed-cp-detail-footer">
          <Button
            type="button"
            icon="pi pi-save"
            label={create.isPending ? t('creating') : t('create')}
            disabled={!canSave || create.isPending}
            loading={create.isPending}
            onClick={handleSave}
          />
        </div>
      </aside>
    </div>
  );
}
