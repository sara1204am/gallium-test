'use client';

// Form Engine — Field detail · PDF tab (spec §6.4).
//
// A single "Hide in PDF export" switch, mapped to `field.pdf.hidden`.

import { useTranslations } from 'next-intl';
import { InputSwitch } from 'primereact/inputswitch';
import type { LeafField } from '@ga10/shared';

export interface PdfTabProps {
  field: LeafField;
  readOnly: boolean;
  onChange: (next: LeafField) => void;
}

export function PdfTab({ field, readOnly, onChange }: PdfTabProps) {
  const t = useTranslations('formEngine.editor');
  return (
    <div className="fe-ed-switch-row">
      <span className="fe-ed-switch-text">
        <span className="fe-ed-switch-title">{t('pdfHiddenField')}</span>
      </span>
      <InputSwitch
        checked={field.pdf?.hidden === true}
        onChange={(e) =>
          onChange({ ...field, pdf: { ...field.pdf, hidden: e.value } })
        }
        disabled={readOnly}
        aria-label={t('pdfHiddenField')}
      />
    </div>
  );
}
