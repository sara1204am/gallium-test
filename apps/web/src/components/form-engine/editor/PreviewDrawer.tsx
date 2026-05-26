'use client';

// Form Engine — Editor Preview drawer (spec §6.5).
//
// A right-side drawer with a Form / View mode toggle and a LIVE render of the
// current working schema via `Ga10FormsRenderer` over `toRenderFields(schema)`.
// Choice options are resolved inline from the catalogs already in memory (keyed
// by catalog code). "Submit (preview)" is a no-op that just acknowledges — no
// data leaves the editor.

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Sidebar } from 'primereact/sidebar';
import { SelectButton } from 'primereact/selectbutton';
import {
  Ga10FormsRenderer,
  toRenderFields,
  type PreviewCatalogs,
} from '@/components/forms';
import type { FieldElement } from '@ga10/shared';

export interface PreviewDrawerProps {
  visible: boolean;
  onHide: () => void;
  schema: FieldElement[];
  /** catalogCode → renderer options, for inline choice resolution. */
  catalogs: PreviewCatalogs;
}

export function PreviewDrawer({
  visible,
  onHide,
  schema,
  catalogs,
}: PreviewDrawerProps) {
  const t = useTranslations('formEngine.editor.preview');
  const [mode, setMode] = useState<'form' | 'view'>('form');

  const fields = useMemo(
    () => toRenderFields(schema, catalogs),
    [schema, catalogs],
  );

  const modeOptions = [
    { label: t('modeForm'), value: 'form' },
    { label: t('modeView'), value: 'view' },
  ];

  return (
    <Sidebar
      visible={visible}
      onHide={onHide}
      position="right"
      className="fe-ed-drawer"
      style={{ width: 'min(520px, 100vw)' }}
      header={t('title')}
    >
      {/* PrimeReact's Sidebar portals to <body>, so the `.fe-scope`-prefixed
       * editor + renderer styles need this wrapper to match inside the portaled
       * subtree (same pattern used by the editor's field-detail drawer). */}
      <div className="fe-scope fe-ed-preview">
        <div className="fe-ed-preview-toggle">
          <SelectButton
            value={mode}
            options={modeOptions}
            onChange={(e) => e.value && setMode(e.value)}
            aria-label={t('mode')}
          />
        </div>
        <p className="fe-ed-preview-hint">{t('hint')}</p>
        {fields.length === 0 ? (
          <div className="fe-ed-empty">
            <i className="pi pi-eye-slash" aria-hidden />
            <span className="fe-ed-empty-text">{t('empty')}</span>
          </div>
        ) : (
          <Ga10FormsRenderer
            // Remount when the mode flips so the renderer re-derives its schema.
            key={mode}
            fields={fields}
            mode={mode}
            catalogs={catalogs}
            submitLabel={t('submit')}
            enableAiSuggest={false}
            onSubmit={() => {
              // Preview-only: no submission leaves the editor.
            }}
          />
        )}
      </div>
    </Sidebar>
  );
}
