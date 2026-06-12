'use client';
import { useState } from 'react';
import { InputText } from 'primereact/inputtext';
import { Button } from 'primereact/button';
import { Dropdown } from 'primereact/dropdown';
import { format } from 'date-fns';
import { useTranslations } from 'next-intl';

interface Props {
  value: string;
  onChange: (expr: string) => void;
  timezone?: string;
  onTimezoneChange?: (tz: string) => void;
}

const PRESETS = [
  { labelKey: 'presetDaily',   value: '0 9 * * *' },
  { labelKey: 'presetWeekly',  value: '0 9 * * MON' },
  { labelKey: 'presetMonthly', value: '0 9 1 * *' },
];

const TIMEZONES = [
  { label: 'America/La_Paz (BOT −4)', value: 'America/La_Paz' },
  { label: 'America/New_York (ET)', value: 'America/New_York' },
  { label: 'America/Chicago (CT)', value: 'America/Chicago' },
  { label: 'America/Denver (MT)', value: 'America/Denver' },
  { label: 'America/Los_Angeles (PT)', value: 'America/Los_Angeles' },
  { label: 'Europe/London (GMT)', value: 'Europe/London' },
  { label: 'Europe/Madrid (CET)', value: 'Europe/Madrid' },
  { label: 'UTC', value: 'UTC' },
];

const DOW_NAMES: Record<string, number> = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };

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

export default function CronBuilder({ value, onChange, timezone = 'America/La_Paz', onTimezoneChange }: Props) {
  const t = useTranslations('reports.subscriptions.cron');
  const [custom, setCustom] = useState(value);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiDesc, setAiDesc] = useState<string | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const nextRuns = getNextRuns(value, 5);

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

  const timezoneLabel = TIMEZONES.find(t => t.value === timezone)?.label || timezone;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-8 w-full max-w-6xl mx-auto">
      {/* Left side: AI Input and Summary */}
      <div className="xl:col-span-2 space-y-4">
        
        <div className="flex items-center gap-2 mb-1">
          <div className="bg-indigo-100 dark:bg-indigo-900/40 text-[var(--color-primary)] w-8 h-8 flex items-center justify-center rounded-xl shadow-sm">
            <i className="pi pi-sparkles"></i>
          </div>
          <h2 className="text-xl font-bold text-[var(--color-fg)]">{t('describeHeading')}</h2>
          <span className="bg-indigo-100 dark:bg-indigo-900/40 text-[var(--color-primary)] text-xs px-2.5 py-0.5 rounded-full font-bold ml-1">AI</span>
        </div>
        <p className="text-[var(--color-muted)] text-sm mb-4">{t('describeSubtitle')}</p>

        <div className="relative border-2 border-[var(--color-primary)] focus-within:border-indigo-500 rounded-2xl bg-[var(--color-surface)] overflow-hidden transition-colors shadow-sm">
          <textarea
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void generateWithAi();
              }
            }}
            placeholder={t('aiPromptPlaceholder')}
            className="w-full p-4 pb-16 resize-none outline-none text-[15px] text-[var(--color-fg)] bg-transparent placeholder:text-[var(--color-faint)]"
            rows={3}
          />
          <div className="absolute bottom-2 right-2 flex items-center gap-4 bg-white/90 backdrop-blur-sm px-2 py-1.5 rounded-xl">
            <span className="text-xs text-[var(--color-faint)] font-medium tracking-wide">{aiPrompt.length}/300</span>
            <Button
              label={aiLoading ? t('generating') : t('generate')}
              icon={aiLoading ? "pi pi-spin pi-spinner" : "pi pi-sparkles"}
              className="bg-[var(--color-primary,#4f46e5)] border-none text-white hover:bg-indigo-700 rounded-lg text-sm px-5 py-2.5 font-semibold shadow-md transition-all"
              onClick={() => void generateWithAi()}
              disabled={!aiPrompt.trim()}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 mt-3 text-sm text-[var(--color-muted)]">
          <span className="font-medium text-[var(--color-faint)]">{t('tryExamples')}</span>
          <button type="button" className="px-3.5 py-1.5 bg-[var(--color-surface)] hover:bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-full transition-colors text-[var(--color-muted)] shadow-sm font-medium" onClick={() => setAiPrompt(t('exampleWeekday'))}>{t('exampleWeekday')}</button>
          <button type="button" className="px-3.5 py-1.5 bg-[var(--color-surface)] hover:bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-full transition-colors text-[var(--color-muted)] shadow-sm font-medium" onClick={() => setAiPrompt(t('exampleMonthly'))}>{t('exampleMonthly')}</button>
          <button type="button" className="px-3.5 py-1.5 bg-[var(--color-surface)] hover:bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-full transition-colors text-[var(--color-muted)] shadow-sm font-medium" onClick={() => setAiPrompt(t('exampleFriday'))}>{t('exampleFriday')}</button>
          <button type="button" className="w-8 h-8 flex items-center justify-center bg-[var(--color-surface)] hover:bg-[var(--color-surface-2)] border border-[var(--color-border)] rounded-full transition-colors shadow-sm" onClick={() => setAiPrompt("")}><i className="pi pi-refresh text-[var(--color-faint)] hover:text-[var(--color-muted)] text-xs transition-colors"></i></button>
        </div>

        {aiError && <p className="text-sm font-medium text-[var(--color-danger)] bg-red-50 dark:bg-red-950/40 p-3 rounded-xl border border-red-100 flex items-center gap-2 shadow-sm"><i className="pi pi-exclamation-circle"></i>{aiError}</p>}

        {aiDesc && (
        <div className="mt-8 border border-[var(--color-success)]/80 bg-[#f6fbf8] rounded-2xl p-6 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 right-0 w-32 h-32 bg-green-100/50 dark:bg-green-900/40 rounded-full -mr-16 -mt-16 blur-2xl"></div>

          <div className="flex items-center gap-3.5 mb-2 relative z-10">
            <div className="bg-green-500 text-white w-7 h-7 rounded-full flex items-center justify-center shadow-md"><i className="pi pi-check text-sm font-bold"></i></div>
            <h3 className="text-lg font-bold text-[var(--color-fg)] tracking-tight">{t('generatedSuccessTitle')}</h3>
          </div>
          <p className="text-[var(--color-muted)] text-[15px] ml-10 mb-6 relative z-10">{t('generatedSuccessSubtitle')}</p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 ml-10 border-t border-[var(--color-success)]/60 pt-6 relative z-10">
            <div className="flex gap-3.5">
              <div className="bg-green-100/80 dark:bg-green-900/40 w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
                <i className="pi pi-calendar text-[var(--color-success)] text-lg"></i>
              </div>
              <div>
                <p className="text-xs text-[var(--color-muted)] font-medium tracking-wide uppercase mb-0.5">{t('frequencyLabel')}</p>
                <p className="font-bold text-[var(--color-fg)] text-sm">{t('frequencyCustom')}</p>
              </div>
            </div>
            <div className="flex gap-3.5 md:border-l md:border-[var(--color-success)]/60 md:pl-6">
              <div className="bg-green-100/80 dark:bg-green-900/40 w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
                <i className="pi pi-clock text-[var(--color-success)] text-lg"></i>
              </div>
              <div>
                <p className="text-xs text-[var(--color-muted)] font-medium tracking-wide uppercase mb-0.5">{t('dayTimeLabel')}</p>
                <p className="font-bold text-[var(--color-fg)] text-sm line-clamp-2">{aiDesc}</p>
              </div>
            </div>
            <div className="flex gap-3.5 md:border-l md:border-[var(--color-success)]/60 md:pl-6">
              <div className="bg-green-100/80 dark:bg-green-900/40 w-10 h-10 rounded-xl flex items-center justify-center shrink-0">
                <i className="pi pi-globe text-[var(--color-success)] text-lg"></i>
              </div>
              <div>
                <p className="text-xs text-[var(--color-muted)] font-medium tracking-wide uppercase mb-0.5">{t('timezoneTitle')}</p>
                <p className="font-bold text-[var(--color-fg)] text-sm leading-tight">{timezoneLabel}</p>
              </div>
            </div>
          </div>

          <div className="flex justify-center mt-8 relative z-10">
            <button type="button" className="text-sm bg-[var(--color-surface)] border border-[var(--color-border)] px-5 py-2 rounded-xl text-[var(--color-fg)] shadow-sm hover:bg-[var(--color-surface-2)] hover:text-[var(--color-fg)] hover:border-[var(--color-border)] transition-all flex items-center font-semibold" onClick={() => setShowAdvanced(!showAdvanced)}>
              {t('editManually')} <i className={`pi pi-chevron-${showAdvanced ? 'up' : 'down'} text-xs ml-2 text-[var(--color-faint)] font-bold`}></i>
            </button>
          </div>
        </div>
        )}

        {!aiDesc && (
          <div className="flex justify-center mt-6">
            <button type="button" className="text-sm bg-[var(--color-surface)] border border-[var(--color-border)] px-5 py-2 rounded-xl text-[var(--color-fg)] shadow-sm hover:bg-[var(--color-surface-2)] hover:text-[var(--color-fg)] hover:border-[var(--color-border)] transition-all flex items-center font-semibold" onClick={() => setShowAdvanced(!showAdvanced)}>
              {t('advancedOptions')} <i className={`pi pi-chevron-${showAdvanced ? 'up' : 'down'} text-xs ml-2 text-[var(--color-faint)] font-bold`}></i>
            </button>
          </div>
        )}

        {showAdvanced && (
          <div className="mt-6 p-6 border border-[var(--color-border)] rounded-2xl space-y-5 bg-[var(--color-surface-2,#fafafa)] shadow-sm">
            <div className="flex items-center gap-2.5 mb-3 border-b border-gray-200/60 pb-3">
              <div className="bg-gray-200/60 w-8 h-8 rounded-lg flex items-center justify-center">
                <i className="pi pi-cog text-[var(--color-muted)]"></i>
              </div>
              <h3 className="font-bold text-[var(--color-fg)]">{t('advancedOptions')}</h3>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-sm font-semibold text-[var(--color-fg)]">{t('customExpr')}</label>
              <InputText
                value={custom}
                onChange={(e) => set(e.target.value)}
                placeholder="0 9 * * MON"
                className="flex-1 font-mono text-sm p-3 rounded-xl border-[var(--color-border)] focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 transition-colors"
              />
              <span className="text-xs text-[var(--color-muted)] font-medium">{t('formatHint')}</span>
            </div>
            {onTimezoneChange && (
              <div className="flex flex-col gap-2 mt-4">
                <label className="text-sm font-semibold text-[var(--color-fg)]">{t('timezoneLabel') || 'Timezone'}</label>
                <Dropdown
                  value={timezone}
                  onChange={(e) => onTimezoneChange(e.value as string)}
                  options={TIMEZONES}
                  className="w-full rounded-xl border-[var(--color-border)]"
                />
              </div>
            )}
            <div className="flex flex-wrap gap-2.5 pt-4">
              {PRESETS.map((p) => (
                <Button
                  key={p.value}
                  label={t(p.labelKey)}
                  severity={value === p.value ? undefined : 'secondary'}
                  outlined={value !== p.value}
                  size="small"
                  className="rounded-lg font-medium shadow-sm"
                  onClick={() => set(p.value)}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right side: Preview Card */}
      <div className="xl:col-span-1">
        <div className="sticky top-6 border border-[var(--color-border)] rounded-[1.25rem] bg-[var(--color-surface)] shadow-[0_4px_20px_-4px_rgba(0,0,0,0.05)] overflow-hidden flex flex-col h-fit">
          <div className="px-5 py-4 border-b border-[var(--color-border)] flex items-center justify-between bg-gray-50/80">
            <h3 className="font-bold text-[var(--color-fg)] text-[15px]">{t('schedulePreview')}</h3>
            <span className="bg-green-50 dark:bg-green-950/40 text-[var(--color-success)] text-xs px-3 py-1 rounded-full flex items-center gap-1.5 font-bold border border-[var(--color-success)] shadow-sm"><div className="w-1.5 h-1.5 bg-green-500 rounded-full shadow-[0_0_8px_rgba(34,197,94,0.6)]"></div> {t('live')}</span>
          </div>

          <div className="px-6 py-8 flex flex-col items-center text-center border-b border-[var(--color-border)] bg-[var(--color-surface)] relative overflow-hidden">
            <div className="absolute top-0 right-0 w-24 h-24 bg-green-50 dark:bg-green-950/40 rounded-full -mr-8 -mt-8 blur-xl"></div>

            <div className="w-16 h-16 bg-[#f0fdf4] rounded-2xl flex items-center justify-center mb-5 shadow-sm border border-green-100/50 relative z-10">
              <i className="pi pi-calendar text-[var(--color-success)] text-2xl"></i>
            </div>
            <h2 className="text-[19px] font-bold text-[var(--color-fg)] leading-snug tracking-tight relative z-10">{aiDesc || t('customSchedule')}</h2>
            <p className="text-sm font-bold text-[var(--color-success)] mt-3 bg-green-50 dark:bg-green-950/40 px-4 py-1.5 rounded-full inline-block border border-green-100/80 relative z-10">{value}</p>
          </div>

          <div className="p-5 border-b border-[var(--color-border)] bg-[var(--color-surface)]">
            <div className="flex gap-4 items-center">
              <div className="w-8 h-8 rounded-full bg-[var(--color-surface-2)] flex items-center justify-center border border-[var(--color-border)] shrink-0">
                <i className="pi pi-clock text-[var(--color-faint)] text-sm"></i>
              </div>
              <div>
                <p className="text-xs text-[var(--color-faint)] font-bold tracking-wide uppercase mb-0.5">{t('timezoneTitle')}</p>
                <p className="text-sm font-bold text-[var(--color-fg)] leading-tight">{timezoneLabel}</p>
              </div>
            </div>
          </div>

          <div className="p-5 border-b border-[var(--color-border)] bg-[var(--color-surface)]">
            <div className="flex gap-3 mb-5 items-center">
              <i className="pi pi-history text-[var(--color-faint)] text-[15px]"></i>
              <p className="text-[15px] font-bold text-[var(--color-fg)]">{t('nextExecutions')}</p>
            </div>
            <ul className="space-y-3.5">
              {nextRuns.map((run, i) => {
                const parts = run.split(',');
                const dateStr = parts.length > 1 ? `${parts[0]?.trim() ?? ''}, ${parts[1]?.trim() ?? ''}` : run;
                const timeStr = parts.length > 2 ? (parts[2]?.trim() ?? '') : '';
                return (
                  <li key={run} className="flex items-center justify-between text-sm group hover:bg-[var(--color-surface-2)] -mx-2 px-2 py-1 rounded-lg transition-colors">
                    <div className="flex items-center gap-3.5">
                      <span className="w-6 h-6 rounded-full bg-[#f6fbf8] text-[var(--color-success)] flex items-center justify-center text-xs font-bold border border-green-100 shadow-sm">{i+1}</span>
                      <span className="text-[var(--color-fg)] font-semibold">{dateStr}</span>
                    </div>
                    <span className="text-[var(--color-muted)] font-bold bg-[var(--color-surface)] group-hover:bg-[var(--color-surface-2)] transition-colors">{timeStr}</span>
                  </li>
                );
              })}
              {nextRuns.length >= 5 && (
                <li className="flex items-center justify-between text-sm pt-2 -mx-2 px-2">
                  <div className="flex items-center gap-3.5">
                    <span className="w-6 h-6 flex items-center justify-center text-[var(--color-faint)] font-black tracking-[0.2em] text-[10px]">...</span>
                    <span className="text-[var(--color-muted)] font-bold">{t('andMore')}</span>
                  </div>
                </li>
              )}
            </ul>
          </div>

          <div className="p-5 bg-[#f8fafc]">
            <div className="bg-[#eff6ff] text-[var(--color-primary)] p-4 rounded-xl flex gap-3.5 text-xs border border-blue-100 shadow-sm">
              <i className="pi pi-info-circle mt-0.5 text-[var(--color-primary)] text-sm shrink-0 font-bold"></i>
              <div className="space-y-1.5">
                <p className="font-bold text-blue-900 leading-tight">{t('timesShownIn', { timezone: timezoneLabel })}</p>
                <p className="text-[var(--color-primary)] leading-tight font-medium">{t('adjustTimezoneHint')}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
