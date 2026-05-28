'use client';
import { useState } from 'react';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { addDays, addWeeks, addMonths, format } from 'date-fns';
import { useTranslations } from 'next-intl';

interface Props {
  value: string;
  onChange: (expr: string) => void;
}

const PRESETS = [
  { label: 'Daily 9am',   value: '0 9 * * *' },
  { label: 'Weekly Mon',  value: '0 9 * * MON' },
  { label: 'Monthly 1st', value: '0 9 1 * *' },
];

function getNextRuns(expr: string, count: number): string[] {
  try {
    const parts = expr.trim().split(/\s+/);
    if (parts.length !== 5) return [];

    const [, , dom, month, dow] = parts;
    const runs: string[] = [];
    let d = new Date();
    d.setHours(0, 0, 0, 0);

    const isDailyLike = dow === '*' && dom === '*' && month === '*';
    const isWeekly = /^[A-Z]{3}$/.test(dow ?? '') || /^\d$/.test(dow ?? '');
    const isMonthly = dom !== '*' && dow === '*';

    for (let i = 0; i < count; i++) {
      if (isDailyLike) {
        d = addDays(d, i === 0 ? 1 : 1);
      } else if (isMonthly) {
        d = addMonths(d, i === 0 ? 1 : 1);
        d.setDate(parseInt(dom ?? '1'));
      } else if (isWeekly) {
        d = addWeeks(d, i === 0 ? 1 : 1);
      } else {
        d = addDays(d, 1);
      }
      runs.push(format(d, 'PPp'));
    }
    return runs;
  } catch {
    return [];
  }
}

export default function CronBuilder({ value, onChange }: Props) {
  const t = useTranslations('reports.subscriptions.cron');
  const [custom, setCustom] = useState(value);

  const nextRuns = getNextRuns(value, 3);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <Button
            key={p.value}
            label={p.label}
            severity={value === p.value ? undefined : 'secondary'}
            outlined={value !== p.value}
            size="small"
            onClick={() => { onChange(p.value); setCustom(p.value); }}
          />
        ))}
      </div>

      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-gray-600">{t('customExpr')}</label>
        <InputText
          value={custom}
          onChange={(e) => { setCustom(e.target.value); onChange(e.target.value); }}
          placeholder="0 9 * * MON"
          className="flex-1 font-mono text-sm"
        />
        <span className="text-xs text-gray-400">{t('formatHint')}</span>
      </div>

      {nextRuns.length > 0 && (
        <div className="rounded border border-gray-100 bg-gray-50 p-3">
          <p className="mb-1 text-xs font-medium text-gray-600">{t('nextRuns')}</p>
          <ul className="space-y-1">
            {nextRuns.map((run) => (
              <li key={run} className="text-xs text-gray-700">{run}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
