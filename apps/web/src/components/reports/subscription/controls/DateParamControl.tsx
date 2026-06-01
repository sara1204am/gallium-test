'use client';
import { useState } from 'react';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { SelectButton } from 'primereact/selectbutton';

// value = the stored param string: a dynamic token OR an ISO date (yyyy-mm-dd).
export const DYNAMIC_DATE_OPTIONS: { label: string; value: string }[] = [
  { label: 'Hoy',                          value: 'hoy' },
  { label: 'Ayer',                         value: 'ayer' },
  { label: 'Primer día del mes actual',    value: 'inicio_mes_actual' },
  { label: 'Último día del mes actual',    value: 'fin_mes_actual' },
  { label: 'Primer día del mes anterior',  value: 'inicio_mes_anterior' },
  { label: 'Último día del mes anterior',  value: 'fin_mes_anterior' },
  { label: 'Hace 7 días',                  value: 'hace_7_dias' },
  { label: 'Hace 30 días',                 value: 'hace_30_dias' },
];

const DYNAMIC_TOKENS = new Set(DYNAMIC_DATE_OPTIONS.map((o) => o.value));
type Mode = 'dynamic' | 'fixed';

function isoToDate(v: string): Date | null {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}
function dateToIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function DateParamControl({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const initialMode: Mode = value && !DYNAMIC_TOKENS.has(value) ? 'fixed' : 'dynamic';
  const [mode, setMode] = useState<Mode>(initialMode);

  return (
    <div className="flex flex-col gap-2">
      <SelectButton
        value={mode}
        onChange={(e) => { if (e.value) setMode(e.value as Mode); }}
        options={[
          { label: 'Dinámica', value: 'dynamic' },
          { label: 'Fija',     value: 'fixed' },
        ]}
        className="text-xs"
      />
      {mode === 'dynamic' ? (
        <Dropdown
          value={DYNAMIC_TOKENS.has(value) ? value : ''}
          options={DYNAMIC_DATE_OPTIONS}
          onChange={(e) => onChange((e.value as string) ?? '')}
          placeholder="Elegí un periodo"
          className="w-full text-sm"
        />
      ) : (
        <Calendar
          value={isoToDate(value)}
          onChange={(e) => onChange(e.value instanceof Date ? dateToIso(e.value) : '')}
          dateFormat="yy-mm-dd"
          showIcon
          className="w-full text-sm"
        />
      )}
    </div>
  );
}
