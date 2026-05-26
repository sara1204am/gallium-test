'use client';

// Form Engine — Catalog option editor (spec §7, right column).
//
// Shown when a catalog is selected. Toolbar (`UID: <8hex>` + Edit + Delete),
// an options header ("+ Add option" and, when the project has >1 language, a
// "Translate all" button — AI, Phase 8, rendered DISABLED), and the options
// table: a Value input + one Label input per project language + per-row Move up /
// Move down / Remove. Locked (non-editable) catalogs render read-only.
//
// Owns a local draft of the options (seeded from the catalog) so edits batch
// into a single "Save options" mutation; the parent persists via
// `useUpdateCatalog`. Per-language labels are normalised to an `I18nMap`.

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import type { I18nMap } from '@ga10/shared';
import {
  aiTranslateText,
  type FormEngineCatalog,
  type FormEngineCatalogOption,
} from '@/lib/api/form-engine';
import { useFormEngineAiEnabled } from '../hooks/useFormEngine';

/** A draft option row — label is always a per-language map while editing. */
interface DraftOption {
  /** Stable client key for React + reordering (uid when present). */
  key: string;
  value: string;
  label: I18nMap;
  /** Carried-through extras (uid, score, …) preserved on save. */
  rest: Record<string, unknown>;
}

export interface CatalogOptionEditorProps {
  catalog: FormEngineCatalog;
  languages: string[];
  saving?: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onSaveOptions: (options: FormEngineCatalogOption[]) => void;
}

let draftSeq = 0;
function nextKey(): string {
  draftSeq += 1;
  return `opt_${draftSeq}`;
}

/** Coerce a wire option (label string OR map) to a draft with a label map. */
function toDraft(opt: FormEngineCatalogOption, languages: string[]): DraftOption {
  const { value, label, uid, ...rest } = opt;
  const map: I18nMap = {};
  if (typeof label === 'string') {
    // A plain string seeds the project default (first) language.
    if (languages[0]) map[languages[0]] = label;
  } else if (label && typeof label === 'object') {
    for (const [k, v] of Object.entries(label)) map[k] = String(v ?? '');
  }
  return {
    key: uid ?? nextKey(),
    value: String(value ?? ''),
    label: map,
    rest: uid != null ? { uid, ...rest } : { ...rest },
  };
}

/** Serialise a draft row back to the wire option shape. */
function fromDraft(draft: DraftOption): FormEngineCatalogOption {
  // Drop empty label entries so we never persist blank-language noise.
  const label: I18nMap = {};
  for (const [k, v] of Object.entries(draft.label)) {
    if (v.trim() !== '') label[k] = v;
  }
  return { ...draft.rest, value: draft.value, label } as FormEngineCatalogOption;
}

export function CatalogOptionEditor({
  catalog,
  languages,
  saving,
  onEdit,
  onDelete,
  onSaveOptions,
}: CatalogOptionEditorProps) {
  const t = useTranslations('formEngine.catalogs');
  const tAi = useTranslations('formEngine.editor.ai');
  const aiEnabled = useFormEngineAiEnabled();
  const locked = !catalog.editable;

  const [draft, setDraft] = useState<DraftOption[]>([]);
  const [dirty, setDirty] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);

  // Reseed whenever the persisted options change. The parent also keys this
  // editor by `catalog.id`, so a different catalog remounts it from scratch.
  useEffect(() => {
    setDraft((catalog.options ?? []).map((o) => toDraft(o, languages)));
    setDirty(false);
  }, [catalog.options, languages]);

  const langs = useMemo(
    () => (languages.length > 0 ? languages : ['en']),
    [languages],
  );

  function update(next: DraftOption[]) {
    setDraft(next);
    setDirty(true);
  }

  function addOption() {
    update([...draft, { key: nextKey(), value: '', label: {}, rest: {} }]);
  }

  function setValue(idx: number, value: string) {
    update(draft.map((o, i) => (i === idx ? { ...o, value } : o)));
  }

  function setLabel(idx: number, lang: string, text: string) {
    update(
      draft.map((o, i) =>
        i === idx ? { ...o, label: { ...o.label, [lang]: text } } : o,
      ),
    );
  }

  function move(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= draft.length) return;
    const next = draft.slice();
    const a = next[idx];
    const b = next[target];
    // Guarded above, but the index signature is `T | undefined` under
    // noUncheckedIndexedAccess — bail if either slot is somehow empty.
    if (!a || !b) return;
    next[idx] = b;
    next[target] = a;
    update(next);
  }

  function remove(idx: number) {
    update(draft.filter((_, i) => i !== idx));
  }

  function save() {
    onSaveOptions(draft.map(fromDraft));
  }

  /**
   * Fill every missing non-primary label from its primary-language value via the
   * AI translate-text route (one call per source string; results fan out to all
   * target languages). Only options with a primary label and ≥1 missing target
   * are touched; the result is staged into the draft (the user still saves).
   */
  async function translateAll() {
    const primary = langs[0];
    if (!primary) return;
    const targets = langs.slice(1);
    if (targets.length === 0) return;

    setTranslating(true);
    setTranslateError(null);
    try {
      const next = draft.map((o) => ({ ...o, label: { ...o.label } }));
      for (const opt of next) {
        const source = opt.label[primary]?.trim();
        if (!source) continue;
        const missing = targets.filter((lang) => !opt.label[lang]?.trim());
        if (missing.length === 0) continue;
        const translated = await aiTranslateText({
          text: source,
          sourceLanguage: primary,
          targetLanguages: missing,
          context: 'catalog option label',
        });
        for (const lang of missing) {
          const value = translated[lang];
          if (value) opt.label[lang] = value;
        }
      }
      setDraft(next);
      setDirty(true);
    } catch (e) {
      const code = (e as { code?: string }).code;
      setTranslateError(
        code === 'ai_feature_disabled' ? tAi('error.ai_feature_disabled') : tAi('error.generic'),
      );
    } finally {
      setTranslating(false);
    }
  }

  const multiLang = langs.length > 1;

  return (
    <div className="fe-cat-detail">
      <div className="fe-cat-detail-toolbar">
        <span className="fe-cat-uid">
          <span className="fe-cat-uid-label">{t('uidLabel')}:</span>{' '}
          <span className="fe-mono">{catalog.uid ?? '—'}</span>
        </span>
        <div className="fe-cat-detail-actions">
          <Button
            icon="pi pi-pencil"
            label={t('edit')}
            outlined
            size="small"
            onClick={onEdit}
          />
          <Button
            icon="pi pi-trash"
            label={t('delete')}
            severity="danger"
            outlined
            size="small"
            onClick={onDelete}
          />
        </div>
      </div>

      {locked && (
        <p className="fe-cat-locked-notice" role="note">
          <i className="pi pi-lock" aria-hidden /> {t('lockedNotice')}
        </p>
      )}

      <div className="fe-cat-options-head">
        <h2 className="fe-cat-options-title">
          {catalog.title || catalog.name}
        </h2>
        <div className="fe-cat-options-head-actions">
          {multiLang && aiEnabled && (
            <Button
              icon="pi pi-sparkles"
              label={t('translateAll')}
              outlined
              size="small"
              loading={translating}
              disabled={locked || translating || draft.length === 0}
              onClick={() => void translateAll()}
            />
          )}
          <Button
            icon="pi pi-plus"
            label={t('addOption')}
            size="small"
            onClick={addOption}
            disabled={locked}
          />
        </div>
      </div>

      {translateError && (
        <p className="fe-cat-locked-notice" role="alert">
          <i className="pi pi-exclamation-triangle" aria-hidden /> {translateError}
        </p>
      )}

      {draft.length === 0 ? (
        <p className="fe-cat-options-empty">{t('optionsEmpty')}</p>
      ) : (
        <table className="fe-cat-options-table">
          <thead>
            <tr className="fe-cat-options-row is-head">
              <th scope="col" className="fe-cat-col-value">
                {t('colValue')}
              </th>
              {langs.map((lang) => (
                <th key={lang} scope="col" className="fe-cat-col-label">
                  {t('colLabel')} ({lang.toUpperCase()})
                </th>
              ))}
              <th scope="col" className="fe-cat-col-actions">
                {t('colActions')}
              </th>
            </tr>
          </thead>
          <tbody>
            {draft.map((opt, idx) => (
              <tr key={opt.key} className="fe-cat-options-row">
                <td className="fe-cat-col-value">
                  <InputText
                    className="fe-cat-cell-input"
                    value={opt.value}
                    onChange={(e) => setValue(idx, e.target.value)}
                    placeholder={t('valuePlaceholder')}
                    disabled={locked}
                    aria-label={`${t('colValue')} ${idx + 1}`}
                  />
                </td>
                {langs.map((lang) => (
                  <td key={lang} className="fe-cat-col-label">
                    <InputText
                      className="fe-cat-cell-input"
                      value={opt.label[lang] ?? ''}
                      onChange={(e) => setLabel(idx, lang, e.target.value)}
                      placeholder={t('labelPlaceholder')}
                      disabled={locked}
                      dir={
                        ['ar', 'he', 'fa', 'ur'].includes(lang)
                          ? 'rtl'
                          : undefined
                      }
                      aria-label={`${t('colLabel')} ${lang.toUpperCase()} ${idx + 1}`}
                    />
                  </td>
                ))}
                <td className="fe-cat-col-actions">
                  <Button
                    icon="pi pi-arrow-up"
                    text
                    rounded
                    size="small"
                    aria-label={t('moveUp')}
                    disabled={locked || idx === 0}
                    onClick={() => move(idx, -1)}
                  />
                  <Button
                    icon="pi pi-arrow-down"
                    text
                    rounded
                    size="small"
                    aria-label={t('moveDown')}
                    disabled={locked || idx === draft.length - 1}
                    onClick={() => move(idx, 1)}
                  />
                  <Button
                    icon="pi pi-times"
                    text
                    rounded
                    severity="danger"
                    size="small"
                    aria-label={t('removeOption')}
                    disabled={locked}
                    onClick={() => remove(idx)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {!locked && (
        <div className="fe-cat-options-footer">
          {dirty && (
            <span className="fe-cat-unsaved-hint">{t('unsavedHint')}</span>
          )}
          <Button
            icon="pi pi-save"
            label={saving ? t('savingOptions') : t('saveOptions')}
            loading={saving}
            disabled={!dirty}
            onClick={save}
          />
        </div>
      )}
    </div>
  );
}
