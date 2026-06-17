'use client';

import { useTranslations } from 'next-intl';
import { renderOptionLabel } from './helpers';
import type { CatalogPick, UnifiedCatalog } from './types';

interface CatalogGroupProps {
  label: string;
  count: number;
  rows: UnifiedCatalog[];
  selectedKey: string | null;
  defaultLanguage: string;
  onSelect: (rowKey: string) => void;
  onPick: (pick: CatalogPick) => void;
}

export function CatalogGroup({
  label,
  count,
  rows,
  selectedKey,
  defaultLanguage,
  onSelect,
  onPick,
}: CatalogGroupProps) {
  const t = useTranslations('formEngine.editor.catalogPicker');
  return (
    <section className="fe-ed-cp-group">
      <header className="fe-ed-cp-group-head">
        <span className="fe-ed-cp-group-label">{label}</span>
        <span className="fe-ed-cp-group-count">{count}</span>
        <span className="fe-ed-cp-group-rule" aria-hidden />
      </header>
      <ul className="fe-ed-cp-grid">
        {rows.map((row) => {
          const isSelected = row.rowKey === selectedKey;
          return (
            <li key={row.rowKey}>
              {/*
                * Catalog card: a large clickable surface that carries multiple
                * nested visual rows (icon, name, meta line, chip strip). PR
                * `Button` enforces a single flex row that fights the card
                * layout, so we keep a native `<button>` with `role="option"`
                * and `aria-selected` for the listbox semantics the parent
                * provides.
                */}
              {/* biome-ignore lint/a11y/useSemanticElements: native button is the correct role; we add role="option" because the parent is a listbox. */}
              <button
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`fe-ed-cp-card${isSelected ? ' is-selected' : ''}`}
                onClick={() => onSelect(row.rowKey)}
                onDoubleClick={() => onPick({ code: row.code, name: row.name })}
              >
                <span className="fe-ed-cp-card-icon">
                  <i
                    className={
                      row.source === 'system'
                        ? 'pi pi-database'
                        : 'pi pi-tag'
                    }
                    aria-hidden
                  />
                </span>
                <span className="fe-ed-cp-card-name">{row.name}</span>
                <span className="fe-ed-cp-card-meta">
                  {t('catalogOptionsCount', { count: row.optionCount })}
                </span>
                {row.options && row.options.length > 0 && (
                  <span className="fe-ed-cp-card-chips">
                    {row.options.slice(0, 4).map((o, idx) => (
                      <span key={idx} className="fe-ed-cp-card-chip">
                        {renderOptionLabel(o, defaultLanguage)}
                      </span>
                    ))}
                    {row.options.length > 4 && (
                      <span className="fe-ed-cp-card-chip is-more">
                        +{row.options.length - 4}
                      </span>
                    )}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
