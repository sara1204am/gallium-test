'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from 'primereact/button';
import {
  hoursSummary,
  listActivityEvents,
  type ActivityEventRow,
  type HoursSummary,
} from '@/lib/api/docs-hours';
import { LogActivityDialog } from '@/components/beneficiaries/LogActivityDialog';

export function HoursTab({
  beneficiaryId,
  beneficiaryName,
  canWrite,
}: {
  beneficiaryId: string;
  beneficiaryName?: string;
  canWrite: boolean;
}) {
  const t = useTranslations('case.hours');
  const tKind = useTranslations('case.logActivityDialog');
  const [summary, setSummary] = useState<HoursSummary | null>(null);
  const [rows, setRows] = useState<ActivityEventRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showLog, setShowLog] = useState(false);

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

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <h3 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>{t('title')}</h3>
        {canWrite && (
          <Button
            label={t('logActivity')}
            icon="pi pi-plus"
            size="small"
            outlined
            onClick={() => setShowLog(true)}
          />
        )}
      </div>

      {error && <p style={{ color: '#b91c1c', fontSize: 13 }}>{error}</p>}

      {summary && (
        <div style={{ display: 'flex', gap: 16, marginBottom: 16, fontSize: 13 }}>
          <span><strong>{summary.direct}</strong> {t('direct')}</span>
          <span><strong>{summary.indirect}</strong> {t('indirect')}</span>
          <span><strong>{summary.total}</strong> {t('total')}</span>
        </div>
      )}

      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('empty')}</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.map((r) => (
            <li key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13 }}>
              <span style={{ flex: 1 }}>{r.activityName ?? r.activityId}</span>
              <span>{r.hours}h</span>
              <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>
                {r.hoursKind === 'direct' ? tKind('kindDirect') : tKind('kindIndirect')}
              </span>
              <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>{new Date(r.eventDate).toLocaleDateString()}</span>
            </li>
          ))}
        </ul>
      )}

      <LogActivityDialog
        visible={showLog}
        lockBeneficiary={{ id: beneficiaryId, name: beneficiaryName ?? beneficiaryId }}
        onLogged={() => {
          setShowLog(false);
          void reload();
        }}
        onCancel={() => setShowLog(false)}
        allowGroup={false}
      />
    </div>
  );
}
