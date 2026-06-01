'use client';
import { useState } from 'react';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { format } from 'date-fns';
import { useTranslations } from 'next-intl';

interface Props {
  value: string;
  onChange: (expr: string) => void;
  timezone?: string;
}

const PRESETS = [
  { label: 'Daily 9am',   value: '0 9 * * *' },
  { label: 'Weekly Mon',  value: '0 9 * * MON' },
  { label: 'Monthly 1st', value: '0 9 1 * *' },
];

const DOW_NAMES: Record<string, number> = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };

// Parse one cron field into the allowed numbers, or 'any' for '*'.
// Supports '*', integers, comma lists, ranges (a-b), steps (*/n, a-b/n) and DOW names.
function parseField(field: string, min: number, max: number, names?: Record<string, number>): number[] | 'any' {
  const f = field.trim();
  if (f === '*') return 'any';
  const out = new Set<number>();
  for (const part of f.split(',')) {
    let base = part;
    let step = 1;
    const slash = part.split('/');
    if (slash.length === 2) { base = slash[0] ?? part; step = parseInt(slash[1] ?? '1', 10) || 1; }
    let lo: number;
    let hi: number;
    if (base === '*') { lo = min; hi = max; }
    else {
      const toNum = (s: string) => {
        const u = s.trim().toUpperCase();
        return names && u in names ? (names[u] ?? Number.NaN) : parseInt(s, 10);
      };
      const range = base.split('-');
      lo = toNum(range[0] ?? '');
      hi = range.length === 2 ? toNum(range[1] ?? '') : lo;
    }
    if (Number.isNaN(lo) || Number.isNaN(hi)) continue;
    for (let v = lo; v <= hi; v += step) if (v >= min && v <= max) out.add(v);
  }
  return [...out].sort((a, b) => a - b);
}

// Approximate upcoming run times in the browser's local timezone (labelled approx).
function getNextRuns(expr: string, count: number): string[] {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return [];
  const minutes = parseField(parts[0] ?? '*', 0, 59);
  const hours = parseField(parts[1] ?? '*', 0, 23);
  const doms = parseField(parts[2] ?? '*', 1, 31);
  const months = parseField(parts[3] ?? '*', 1, 12);
  const dows = parseField(parts[4] ?? '*', 0, 7, DOW_NAMES);

  const minuteList = minutes === 'any' ? Array.from({ length: 60 }, (_, i) => i) : minutes;
  const hourList = hours === 'any' ? Array.from({ length: 24 }, (_, i) => i) : hours;
  const matchNum = (set: number[] | 'any', v: number) => set === 'any' || set.includes(v);
  const matchDow = (v: number) => dows === 'any' || dows.includes(v) || (v === 0 && dows.includes(7));
  const domAny = doms === 'any';
  const dowAny = dows === 'any';

  const now = new Date();
  const runs: string[] = [];
  for (let off = 0; off <= 366 && runs.length < count; off++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + off);
    if (!matchNum(months, day.getMonth() + 1)) continue;
    const domOk = matchNum(doms, day.getDate());
    const dowOk = matchDow(day.getDay());
    // Standard cron: when both day-of-month and day-of-week are restricted, match either.
    const dayMatch = domAny && dowAny ? true
      : (!domAny && !dowAny) ? (domOk || dowOk)
        : (domAny ? dowOk : domOk);
    if (!dayMatch) continue;
    for (const h of hourList) {
      for (const m of minuteList) {
        const cand = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m, 0, 0);
        if (cand.getTime() > now.getTime()) {
          runs.push(format(cand, 'PPp'));
          if (runs.length >= count) break;
        }
      }
      if (runs.length >= count) break;
    }
  }
  return runs;
}

export default function CronBuilder({ value, onChange, timezone }: Props) {
  const t = useTranslations('reports.subscriptions.cron');
  const [custom, setCustom] = useState(value);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiDesc, setAiDesc] = useState<string | null>(null);

  const nextRuns = getNextRuns(value, 3);

  function set(expr: string) {
    setCustom(expr);
    onChange(expr);
  }

  async function generateWithAi() {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setAiError(null);
    setAiDesc(null);
    try {
      const res = await fetch('/api/reports/subscriptions/ai-cron', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: aiPrompt, timezone }),
      });
      if (!res.ok) throw new Error('ai_failed');
      const data = (await res.json()) as { cron: string; description: string };
      if (!data.cron) { setAiError(data.description || t('aiError')); return; }
      set(data.cron);
      setAiDesc(data.description);
    } catch {
      setAiError(t('aiError'));
    } finally {
      setAiLoading(false);
    }
  }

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
            onClick={() => set(p.value)}
          />
        ))}
      </div>

      {/* AI natural-language → cron */}
      <div className="rounded-md border border-gray-200 p-3 space-y-2">
        <label className="text-xs font-medium text-gray-600">{t('aiLabel')}</label>
        <div className="flex gap-2">
          <InputText
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void generateWithAi(); }}
            placeholder={t('aiPlaceholder')}
            className="flex-1 text-sm"
          />
          <Button
            label={aiLoading ? t('aiGenerating') : t('aiButton')}
            icon={aiLoading ? 'pi pi-spin pi-spinner' : 'pi pi-sparkles'}
            size="small"
            loading={aiLoading}
            disabled={!aiPrompt.trim()}
            onClick={() => void generateWithAi()}
          />
        </div>
        {aiDesc && <p className="text-xs text-green-600"><i className="pi pi-check-circle mr-1" />{aiDesc}</p>}
        {aiError && <p className="text-xs text-red-600">{aiError}</p>}
      </div>

      <div className="flex flex-col gap-1">
        <label className="text-xs font-medium text-gray-600">{t('customExpr')}</label>
        <InputText
          value={custom}
          onChange={(e) => set(e.target.value)}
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
