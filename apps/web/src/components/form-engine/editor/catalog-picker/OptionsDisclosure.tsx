'use client';

import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import type { FormEngineCatalogOption } from '@/lib/api/form-engine';
import { renderOptionLabel } from './helpers';

/**
 * Collapsible "Show all options (N)" disclosure used in both the Library tab
 * (catalog detail pane) and the Create tab (live-built preview). Renders the
 * option list inline once expanded, without an internal scroll container — the
 * enclosing pane scrolls if needed.
 */
export function OptionsDisclosure({
  options,
  defaultLanguage,
  open,
  onToggle,
}: {
  options: FormEngineCatalogOption[];
  defaultLanguage: string;
  open: boolean;
  onToggle: () => void;
}) {
  const t = useTranslations('formEngine.editor.catalogPicker');
  return (
    <>
      <Button
        type="button"
        text
        size="small"
        className="fe-ed-cp-disclosure-toggle"
        aria-expanded={open}
        onClick={onToggle}
        icon={`pi ${open ? 'pi-chevron-up' : 'pi-chevron-down'}`}
        label={
          open
            ? t('hideAllOptions')
            : t('showAllOptions', { count: options.length })
        }
      />
      {open && (
        <div className="fe-ed-cp-disclosure-body">
          <ul className="fe-ed-cp-option-list">
            {options.map((o, idx) => (
              <li key={`${o.value}-${idx}`} className="fe-ed-cp-option-row">
                <span className="fe-ed-cp-option-value">{o.value}</span>
                <span className="fe-ed-cp-option-label">
                  {renderOptionLabel(o, defaultLanguage)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
