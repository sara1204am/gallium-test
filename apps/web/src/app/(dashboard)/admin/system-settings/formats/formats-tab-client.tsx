'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection } from '@/lib/api/system-settings';
import { previewDateTime } from '@/lib/format/datetime';
import type { DateFormat, TimeFormat } from '@/lib/format/datetime-config';
import { ActionBar } from '../_components/ActionBar';
import { FieldLabel } from '../_components/FieldLabel';

// Fixed sample (not `new Date()`) so the preview is deterministic / SSR-safe.
const SAMPLE = '2026-06-02T14:30:05Z';
const DATE_FORMAT_IDS = ['dmy', 'mdy', 'iso', 'long'] as const;
const TIME_FORMAT_IDS = ['24h', '12h'] as const;
const isDateFormat = (v: string): v is DateFormat => (DATE_FORMAT_IDS as readonly string[]).includes(v);
const isTimeFormat = (v: string): v is TimeFormat => (TIME_FORMAT_IDS as readonly string[]).includes(v);

const controlStyle = {
  width: 240,
  padding: '8px 10px',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius, 6px)',
  fontSize: 13,
  marginBottom: 16,
} as const;

export function FormatsTabClient() {
  const t = useTranslations('adminPages.systemSettings.formats');
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });

  const [dateFormat, setDateFormat] = useState<DateFormat>('long');
  const [timeFormat, setTimeFormat] = useState<TimeFormat>('24h');
  const [timezone, setTimezone] = useState('UTC');

  useEffect(() => {
    if (!data) return;
    if (isDateFormat(data.runtime.loc_date_format)) setDateFormat(data.runtime.loc_date_format);
    if (isTimeFormat(data.runtime.loc_time_format)) setTimeFormat(data.runtime.loc_time_format);
    setTimezone(data.runtime.loc_timezone);
  }, [data]);

  let tzValid = true;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  } catch {
    tzValid = false;
  }
  const preview = tzValid ? previewDateTime(SAMPLE, { dateFormat, timeFormat, timeZone: timezone }) : '—';

  const mutate = useMutation({
    mutationFn: () =>
      putSection('localization', {
        loc_date_format: dateFormat,
        loc_time_format: timeFormat,
        loc_timezone: timezone,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['system-settings'] });
      toast.success(t('saved'));
    },
    onError: (e: unknown) => toast.error(e instanceof ApiError ? e.code : 'error'),
  });

  return (
    <div style={{ maxWidth: 460 }}>
      <p className="ss-desc">{t('description')}</p>

      <FieldLabel>{t('dateFormat')}</FieldLabel>
      <select
        value={dateFormat}
        onChange={(e) => {
          if (isDateFormat(e.target.value)) setDateFormat(e.target.value);
        }}
        style={controlStyle}
      >
        {DATE_FORMAT_IDS.map((f) => (
          <option key={f} value={f}>
            {t(`dateFormats.${f}`)}
          </option>
        ))}
      </select>

      <FieldLabel>{t('timeFormat')}</FieldLabel>
      <select
        value={timeFormat}
        onChange={(e) => {
          if (isTimeFormat(e.target.value)) setTimeFormat(e.target.value);
        }}
        style={controlStyle}
      >
        {TIME_FORMAT_IDS.map((f) => (
          <option key={f} value={f}>
            {t(`timeFormats.${f}`)}
          </option>
        ))}
      </select>

      <FieldLabel>{t('timezone')}</FieldLabel>
      <input value={timezone} onChange={(e) => setTimezone(e.target.value.trim())} style={{ ...controlStyle, marginBottom: 4 }} />
      <p style={{ margin: '0 0 8px', color: 'var(--color-muted)', fontSize: 12 }}>{t('timezoneHint')}</p>
      {!tzValid ? (
        <p style={{ color: 'var(--color-danger, #ef4444)', fontSize: 12, margin: '0 0 8px' }}>{t('invalidTz')}</p>
      ) : null}

      <div style={{ marginTop: 6, padding: '12px 14px', background: 'var(--color-surface, #f8fafc)', border: '1px solid var(--color-border)', borderRadius: 8 }}>
        <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--color-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
          {t('preview')}
        </span>
        <div style={{ fontSize: 15, marginTop: 4 }}>{preview}</div>
      </div>

      <ActionBar
        primary={
          <button type="button" className="ss-btn-primary" disabled={mutate.isPending || !tzValid} onClick={() => mutate.mutate()}>
            {mutate.isPending ? t('saving') : t('save')}
          </button>
        }
      />
    </div>
  );
}
