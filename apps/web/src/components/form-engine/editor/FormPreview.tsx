'use client';

// Form Engine — live preview panel.
//
// Renders the editor's current working schema through the real runtime
// renderer (`Ga10FormsRenderer`) so authors see exactly what beneficiaries
// will see — interactive ("Form") or read-only ("View"). Updates on every
// schema change because the adapter runs client-side.

import { useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { SelectButton } from 'primereact/selectbutton';
import type { FieldElement, FormEngineCatalog } from '@ga10/shared';
import { Ga10FormsRenderer } from '@/components/forms/Ga10FormsRenderer';
import type { RenderMode } from '@/components/forms/types';
import { editorElementsToFormFields } from './preview-adapter';

interface FormPreviewProps {
  elements: ReadonlyArray<{ element: FieldElement }>;
  catalogs: FormEngineCatalog[];
  locale: string;
}

export function FormPreview({ elements, catalogs, locale }: FormPreviewProps) {
  const t = useTranslations('formEngine.editor.preview');
  const [mode, setMode] = useState<RenderMode>('form');

  const fields = useMemo(
    () => editorElementsToFormFields(elements, catalogs, locale),
    [elements, catalogs, locale],
  );

  const modeOptions = [
    { label: t('modeForm'), value: 'form' as RenderMode },
    { label: t('modeView'), value: 'view' as RenderMode },
  ];

  return (
    <div style={styles.root}>
      <div style={styles.bar}>
        <SelectButton
          value={mode}
          onChange={(e) => e.value && setMode(e.value as RenderMode)}
          options={modeOptions}
          allowEmpty={false}
          aria-label={t('mode')}
        />
        <span style={styles.hint}>{t('hint')}</span>
      </div>

      {fields.length === 0 ? (
        <p style={styles.empty}>{t('empty')}</p>
      ) : (
        <div style={styles.canvas}>
          <Ga10FormsRenderer
            fields={fields}
            mode={mode}
            enableAiSuggest={false}
            submitLabel={t('submit')}
            onSubmit={() => {
              /* preview only — no real submit */
            }}
            values={mode === 'form' ? undefined : {}}
          />
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  root: { display: 'flex', flexDirection: 'column', gap: 12 },
  bar: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  hint: { fontSize: 11, color: 'var(--color-muted)' },
  empty: { fontSize: 13, color: 'var(--color-muted)', padding: '16px 4px' },
  canvas: {
    padding: 12,
    border: '1px solid var(--color-border)',
    borderRadius: 8,
    background: 'var(--color-bg)',
  },
};
