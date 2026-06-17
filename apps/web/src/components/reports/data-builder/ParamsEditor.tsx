'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ParameterDef } from '@ga10/shared';

interface Props {
  params: ParameterDef[];
  onChange: (updated: ParameterDef[]) => void;
}

const PARAM_TYPES: ParameterDef['type'][] = ['string', 'number', 'boolean', 'date', 'enum'];

const emptyParam = (): ParameterDef => ({
  name: '',
  type: 'string',
  label: '',
  required: true,
});

export default function ParamsEditor({ params, onChange }: Props) {
  const t = useTranslations('reports.dataBuilder');
  const PARAM_TYPE_LABELS: Record<ParameterDef['type'], string> = {
    string:  t('paramTypeString'),
    number:  t('paramTypeNumber'),
    boolean: t('paramTypeBoolean'),
    date:    t('paramTypeDate'),
    enum:    t('paramTypeEnum'),
  };
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [draft, setDraft] = useState<ParameterDef>(emptyParam());
  const [nameError, setNameError] = useState<string | null>(null);

  function openNew() {
    setDraft(emptyParam());
    setEditingIndex(-1);
    setNameError(null);
  }

  function openEdit(i: number) {
    const p = params[i];
    if (!p) return;
    setDraft({ ...p });
    setEditingIndex(i);
    setNameError(null);
  }

  function handleSave() {
    if (!draft.name || !/^[a-zA-Z_]\w*$/.test(draft.name)) {
      setNameError(t('invalidIdentifier'));
      return;
    }
    const isDuplicate = params.some(
      (p, i) => p.name === draft.name && i !== editingIndex,
    );
    if (isDuplicate) {
      setNameError(t('paramNameUsed'));
      return;
    }

    if (editingIndex === -1) {
      onChange([...params, draft]);
    } else if (editingIndex !== null) {
      onChange(params.map((p, i) => (i === editingIndex ? draft : p)));
    }
    setEditingIndex(null);
    setNameError(null);
  }

  function handleDelete(i: number) {
    onChange(params.filter((_, idx) => idx !== i));
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{t('parameters')}</h3>
        {editingIndex === null && (
          <button
            type="button"
            onClick={openNew}
            className="rounded bg-blue-600 px-2 py-1 text-xs text-white hover:bg-blue-700"
          >
            {t('add')}
          </button>
        )}
      </div>

      {editingIndex !== null && (
        <div className="space-y-3 rounded border border-[var(--color-border)] p-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">{t('paramName')}</label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                placeholder="paramName"
                className="w-full rounded border border-[var(--color-border)] px-2 py-1 text-sm"
              />
              {nameError && <p className="mt-1 text-xs text-[var(--color-danger)]">{nameError}</p>}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">{t('paramLabel')}</label>
              <input
                type="text"
                value={draft.label ?? ''}
                onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
                placeholder={t('displayLabel')}
                className="w-full rounded border border-[var(--color-border)] px-2 py-1 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">{t('paramType')}</label>
              <select
                value={draft.type}
                onChange={(e) => setDraft((d) => ({ ...d, type: e.target.value as ParameterDef['type'] }))}
                className="w-full rounded border border-[var(--color-border)] px-2 py-1 text-sm"
              >
                {PARAM_TYPES.map((pt) => (
                  <option key={pt} value={pt}>{PARAM_TYPE_LABELS[pt]}</option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-2 pb-1">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={draft.required ?? false}
                  onChange={(e) => setDraft((d) => ({ ...d, required: e.target.checked }))}
                />
                {t('required')}
              </label>
            </div>
          </div>

          {draft.type === 'enum' && (
            <div>
              <label className="mb-1 block text-xs font-medium">{t('optionsCommaSeparated')}</label>
              <input
                type="text"
                value={(draft.options ?? []).join(', ')}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                  }))
                }
                placeholder="option1, option2, option3"
                className="w-full rounded border border-[var(--color-border)] px-2 py-1 text-sm"
              />
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => { setEditingIndex(null); setNameError(null); }}
              className="rounded border border-[var(--color-border)] px-3 py-1 text-xs hover:bg-[var(--color-surface-2)]"
            >
              {t('cancel')}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded bg-blue-600 px-3 py-1 text-xs text-white hover:bg-blue-700"
            >
              {t('save')}
            </button>
          </div>
        </div>
      )}

      {params.length === 0 && editingIndex === null && (
        <p className="text-muted-foreground text-xs">{t('noParameters')}</p>
      )}

      <ul className="space-y-1">
        {params.map((p, i) => (
          <li
            key={p.name}
            className="flex items-center justify-between rounded border border-[var(--color-border)] px-3 py-2 text-sm"
          >
            <div>
              <span className="font-medium">{p.name}</span>
              <span className="text-muted-foreground ml-2 text-xs">[{p.type}]</span>
              {p.required && <span className="ml-1 text-xs text-[var(--color-danger)]">*</span>}
              {p.label && <span className="text-muted-foreground ml-2 text-xs">— {p.label}</span>}
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => openEdit(i)}
                className="text-xs text-[var(--color-primary)] hover:underline"
              >
                {t('edit')}
              </button>
              <button
                type="button"
                onClick={() => handleDelete(i)}
                className="text-xs text-[var(--color-danger)] hover:underline"
              >
                {t('remove')}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
