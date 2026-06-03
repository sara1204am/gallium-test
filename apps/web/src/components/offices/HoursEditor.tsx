'use client';

// HoursEditor.tsx — Structured operating-hours editor for the office form.
// Ported from offices-components.jsx prototype.
// Spec §12.2: max 7 rows; Days input + Open/Close time inputs + delete button; "+ Add hours" CTA.

import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import { InputText } from 'primereact/inputtext';
import type { OperatingHours } from '@/lib/api/office';

export interface HoursEditorProps {
  value: OperatingHours[];
  onChange: (next: OperatingHours[]) => void;
}

/**
 * Editable list of OperatingHours rows (max 7).
 * Each row: Days text input + Open time + "to" + Close time + trash button.
 * "+ Add hours" button is disabled when value.length >= 7.
 * Style per spec §12.2.
 */
export function HoursEditor({ value, onChange }: HoursEditorProps) {
  const t = useTranslations('dashboardPages.offices.hours');

  function addRow() {
    if (value.length >= 7) return;
    onChange([...value, { days: '', openTime: '', closeTime: '' }]);
  }

  function removeRow(index: number) {
    onChange(value.filter((_, i) => i !== index));
  }

  function updateRow(index: number, field: keyof OperatingHours, val: string) {
    onChange(value.map((row, i) => (i === index ? { ...row, [field]: val } : row)));
  }

  return (
    <div>
      {value.length === 0 && (
        <p style={{ color: '#94a3b8', fontSize: 12, margin: '0 0 6px' }}>
          {t('none')}
        </p>
      )}

      {value.map((row, i) => (
        <div
          key={i}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            marginBottom: 6,
            padding: '6px 8px',
            background: '#f8fafc',
            borderRadius: 7,
            border: '1px solid #e5e7eb',
            flexWrap: 'wrap',
          }}
        >
          <InputText
            value={row.days}
            onChange={(e) => updateRow(i, 'days', e.target.value)}
            placeholder={t('days')}
            style={{ flex: 1, minWidth: 100, fontSize: 12, padding: '4px 8px' }}
          />
          <InputText
            value={row.openTime}
            onChange={(e) => updateRow(i, 'openTime', e.target.value)}
            type="time"
            style={{ width: 88, fontSize: 12, padding: '4px 8px', flexShrink: 0 }}
          />
          <span style={{ color: '#94a3b8', fontSize: 12, flexShrink: 0 }}>
            {t('to')}
          </span>
          <InputText
            value={row.closeTime}
            onChange={(e) => updateRow(i, 'closeTime', e.target.value)}
            type="time"
            style={{ width: 88, fontSize: 12, padding: '4px 8px', flexShrink: 0 }}
          />
          <Button
            icon="pi pi-trash"
            text
            severity="danger"
            rounded
            aria-label={t('remove')}
            style={{ width: 28, height: 28, padding: 0, flexShrink: 0 }}
            onClick={() => removeRow(i)}
          />
        </div>
      ))}

      <Button
        label={t('add')}
        icon="pi pi-plus"
        text
        size="small"
        severity="secondary"
        disabled={value.length >= 7}
        onClick={addRow}
        style={{ marginTop: 2 }}
      />
    </div>
  );
}
