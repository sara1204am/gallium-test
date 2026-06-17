'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { Calendar } from 'primereact/calendar';
import { SelectButton } from 'primereact/selectbutton';

// Dynamic date expression tokens (stable; used for logic and tests).
// value = the stored param string: a dynamic token OR an ISO date (yyyy-mm-dd).
export const DYNAMIC_DATE_TOKENS = [
  'hoy',
  'ayer',
  'inicio_mes_actual',
  'fin_mes_actual',
  'inicio_mes_anterior',
  'fin_mes_anterior',
  'hace_7_dias',
  'hace_30_dias',
] as const;

// token → i18n key (under reports.subscriptions.wizard).
const TOKEN_LABEL_KEY: Record<string, string> = {
  hoy: 'dateExprHoy',
  ayer: 'dateExprAyer',
  inicio_mes_actual: 'dateExprInicioMesActual',
  fin_mes_actual: 'dateExprFinMesActual',
  inicio_mes_anterior: 'dateExprInicioMesAnterior',
  fin_mes_anterior: 'dateExprFinMesAnterior',
  hace_7_dias: 'dateExprHace7Dias',
  hace_30_dias: 'dateExprHace30Dias',
};

const DYNAMIC_TOKENS = new Set<string>(DYNAMIC_DATE_TOKENS);
type Mode = 'dynamic' | 'fixed';

function isoToDate(v: string): Date | null {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}
// Format using LOCAL date parts (the Calendar emits a local-midnight Date);
// toISOString() would shift the day for UTC+ timezones.
function dateToIso(d: Date): string {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-');
}

export function DateParamControl({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations('reports.subscriptions.wizard');
  const initialMode: Mode = value && !DYNAMIC_TOKENS.has(value) ? 'fixed' : 'dynamic';
  const [mode, setMode] = useState<Mode>(initialMode);

  const dynamicOptions = DYNAMIC_DATE_TOKENS.map((tok) => ({
    label: t(TOKEN_LABEL_KEY[tok] ?? tok),
    value: tok as string,
  }));

  return (
    <div className="flex flex-col gap-2">
      <SelectButton
        value={mode}
        onChange={(e) => { if (e.value) setMode(e.value as Mode); }}
        options={[
          { label: t('dateModeDynamic'), value: 'dynamic' },
          { label: t('dateModeFixed'),   value: 'fixed' },
        ]}
        className="text-xs"
      />
      {mode === 'dynamic' ? (
        <Dropdown
          value={DYNAMIC_TOKENS.has(value) ? value : ''}
          options={dynamicOptions}
          onChange={(e) => onChange((e.value as string) ?? '')}
          placeholder={t('datePlaceholder')}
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
