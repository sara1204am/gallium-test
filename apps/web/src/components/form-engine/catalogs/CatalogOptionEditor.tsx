'use client';

import { useTranslations } from 'next-intl';
import type { FormEngineCatalog, CatalogOption } from '@ga10/shared';

interface Props {
  catalog: FormEngineCatalog;
  activeLang: string;
  projectLanguages: string[];
  onAddOption: () => void;
  onRemoveOption: (index: number) => void;
  onUpdateOptionValue: (index: number, value: string) => void;
  onUpdateOptionLabelByLang: (index: number, lang: string, value: string) => void;
  onMoveOption: (index: number, direction: -1 | 1) => void;
  onTranslateAll: () => void;
  isTranslating: boolean;
  onActiveLangChange: (lang: string) => void;
}

function getLabel(opt: CatalogOption, lang: string): string {
  if (!opt.label) return '';
  if (typeof opt.label === 'string') return opt.label;
  return (opt.label as Record<string, string>)[lang] ?? '';
}

export function CatalogOptionEditor({
  catalog,
  activeLang,
  projectLanguages,
  onAddOption,
  onRemoveOption,
  onUpdateOptionValue,
  onUpdateOptionLabelByLang,
  onMoveOption,
  onTranslateAll,
  isTranslating,
  onActiveLangChange,
}: Props) {
  const t = useTranslations('formEngine.catalogs');

  return (
    <div className="flex flex-col h-full">
      {/* Option editor header */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-[var(--color-border)] bg-[var(--color-surface)]">
        <span className="font-medium text-sm truncate flex-1">{catalog.name}</span>

        {/* Language selector */}
        {projectLanguages.length > 1 && (
          <select
            value={activeLang}
            onChange={(e) => onActiveLangChange(e.target.value)}
            className="rounded border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-xs"
            aria-label={t('activeLanguage')}
          >
            {projectLanguages.map((l) => (
              <option key={l} value={l}>
                {l.toUpperCase()}
              </option>
            ))}
          </select>
        )}

        {/* Auto-translate */}
        {projectLanguages.length > 1 && (
          <button
            type="button"
            onClick={onTranslateAll}
            disabled={isTranslating}
            className="flex items-center gap-1 rounded border border-[var(--color-border)] px-2 py-1 text-xs hover:bg-[var(--color-hover)] disabled:opacity-50"
          >
            {isTranslating ? (
              <span className="pi pi-spin pi-spinner text-[10px]" />
            ) : (
              <span className="pi pi-language text-[10px]" />
            )}
            {t('translateAll')}
          </button>
        )}

        {/* Add option */}
        <button
          type="button"
          onClick={onAddOption}
          className="flex items-center gap-1 rounded bg-[var(--color-primary)] text-[var(--color-primary-fg)] px-2 py-1 text-xs font-medium"
        >
          <span className="pi pi-plus text-[10px]" />
          {t('addOption')}
        </button>
      </div>

      {/* Options table */}
      <div className="flex-1 overflow-y-auto">
        {catalog.options.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-[var(--color-muted)]">
            {t('noOptions')}
          </p>
        ) : (
          <table className="w-full text-sm border-collapse">
            <thead className="sticky top-0 bg-[var(--color-surface)] border-b border-[var(--color-border)] z-10">
              <tr>
                <th className="px-3 py-2 text-start text-xs font-semibold text-[var(--color-muted)] w-32">
                  {t('optionValue')}
                </th>
                <th className="px-3 py-2 text-start text-xs font-semibold text-[var(--color-muted)]">
                  {t('optionLabel')}
                  {activeLang ? ` (${activeLang.toUpperCase()})` : ''}
                </th>
                <th className="px-3 py-2 w-20" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {catalog.options.map((opt, i) => (
                <tr key={i} className="group hover:bg-[var(--color-hover)]">
                  <td className="px-3 py-1.5">
                    <input
                      type="text"
                      value={opt.value}
                      onChange={(e) => onUpdateOptionValue(i, e.target.value)}
                      className="w-full rounded border border-[var(--color-border)] bg-transparent px-2 py-1 text-xs font-mono"
                      aria-label={t('optionValueLabel', { index: i + 1 })}
                    />
                  </td>
                  <td className="px-3 py-1.5">
                    <input
                      type="text"
                      value={getLabel(opt, activeLang)}
                      onChange={(e) => onUpdateOptionLabelByLang(i, activeLang, e.target.value)}
                      className="w-full rounded border border-[var(--color-border)] bg-transparent px-2 py-1 text-xs"
                      aria-label={t('optionLabelLang', { index: i + 1, lang: activeLang })}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => onMoveOption(i, -1)}
                        disabled={i === 0}
                        className="rounded p-0.5 hover:bg-[var(--color-hover)] disabled:opacity-30"
                        aria-label={t('moveUp')}
                      >
                        <span className="pi pi-angle-up text-[11px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onMoveOption(i, 1)}
                        disabled={i === catalog.options.length - 1}
                        className="rounded p-0.5 hover:bg-[var(--color-hover)] disabled:opacity-30"
                        aria-label={t('moveDown')}
                      >
                        <span className="pi pi-angle-down text-[11px]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveOption(i)}
                        className="rounded p-0.5 text-red-500 hover:bg-red-50"
                        aria-label={t('removeOption')}
                      >
                        <span className="pi pi-times text-[11px]" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
