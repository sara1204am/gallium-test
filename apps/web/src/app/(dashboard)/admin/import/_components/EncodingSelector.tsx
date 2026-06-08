'use client';

import { Dropdown } from 'primereact/dropdown';
import { useTranslations } from 'next-intl';
import type { FileEncoding } from '@ga10/shared/schemas/import-registry';

export interface EncodingSelectorProps {
  value: FileEncoding;
  onChange: (encoding: FileEncoding) => void;
}

export function EncodingSelector({ value, onChange }: EncodingSelectorProps) {
  const t = useTranslations('dashboardPages.adminImport');
  const options: Array<{ label: string; value: FileEncoding }> = [
    { label: 'UTF-8', value: 'utf-8' },
    { label: 'Latin-1 (ISO-8859-1)', value: 'latin1' },
    { label: 'Windows-1252', value: 'windows-1252' },
  ];
  return (
    <div className="flex flex-col gap-1" style={{ minWidth: 180 }}>
      <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-muted)' }}>{t('encoding.label')}</label>
      <Dropdown
        value={value}
        options={options}
        optionLabel="label"
        optionValue="value"
        onChange={(e) => onChange(e.value as FileEncoding)}
      />
    </div>
  );
}
