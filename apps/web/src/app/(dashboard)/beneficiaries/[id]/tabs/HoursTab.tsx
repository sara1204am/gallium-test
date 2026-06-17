'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  hoursSummary,
  listActivityEvents,
  logActivityEvent,
  type ActivityEventRow,
  type HoursSummary,
} from '@/lib/api/docs-hours';

const inputStyle: React.CSSProperties = {
  padding: '6px 10px',
  border: '1px solid var(--color-border)',
  borderRadius: 6,
  fontSize: 13,
};

export function HoursTab({ beneficiaryId, canWrite }: { beneficiaryId: string; canWrite: boolean }) {
  const t = useTranslations('case.hours');
  const [summary, setSummary] = useState<HoursSummary | null>(null);
  const [rows, setRows] = useState<ActivityEventRow[]>([]);
  const [activityId, setActivityId] = useState('');
  const [hours, setHours] = useState('1');
  const [kind, setKind] = useState<'direct' | 'indirect'>('direct');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [s, e] = await Promise.all([hoursSummary(beneficiaryId), listActivityEvents(beneficiaryId)]);
      setSummary(s);
      setRows(e);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [beneficiaryId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const onLog = async () => {
    if (!activityId.trim()) return;
    setBusy(true);
    try {
      await logActivityEvent(beneficiaryId, { activityId: activityId.trim(), hours: Number(hours) || 0, hoursKind: kind });
      setActivityId('');
      setHours('1');
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h3 style={{ fontSize: 15, fontWeight: 600, margin: '0 0 8px' }}>{t('title')}</h3>
      {error && <p style={{ color: '#b91c1c', fontSize: 13 }}>{error}</p>}

      {summary && (
        <div style={{ display: 'flex', gap: 16, marginBottom: 16, fontSize: 13 }}>
          <span><strong>{summary.direct}</strong> {t('direct')}</span>
          <span><strong>{summary.indirect}</strong> {t('indirect')}</span>
          <span><strong>{summary.total}</strong> {t('total')}</span>
        </div>
      )}

      {canWrite && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <input value={activityId} onChange={(e) => setActivityId(e.target.value)} placeholder={t('activityIdPlaceholder')} style={{ ...inputStyle, flex: 1, minWidth: 160 }} />
          <input value={hours} onChange={(e) => setHours(e.target.value)} type="number" step="0.25" min="0" style={{ ...inputStyle, width: 90 }} />
          <select value={kind} onChange={(e) => setKind(e.target.value as 'direct' | 'indirect')} style={inputStyle}>
            <option value="direct">{t('direct')}</option>
            <option value="indirect">{t('indirect')}</option>
          </select>
          <button
            type="button"
            onClick={onLog}
            disabled={busy || !activityId.trim()}
            style={{ ...inputStyle, cursor: 'pointer', background: 'var(--color-primary)', color: 'var(--color-primary-fg,#fff)', border: 'none' }}
          >
            {t('log')}
          </button>
        </div>
      )}

      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('empty')}</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.map((r) => (
            <li key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13 }}>
              <code style={{ flex: 1 }}>{r.activityId}</code>
              <span>{r.hours}h</span>
              <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{r.hoursKind}</span>
              <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{new Date(r.eventDate).toLocaleDateString()}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
