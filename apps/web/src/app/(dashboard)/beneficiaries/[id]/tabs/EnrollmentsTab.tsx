'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  caseAction,
  closeEnrollment,
  enroll,
  getClosePreconditions,
  listEnrollments,
  reenroll,
  type ClosePreconditions,
  type EnrollmentRow,
} from '@/lib/api/beneficiary-case';

const btn: React.CSSProperties = {
  border: '1px solid var(--color-border)',
  borderRadius: 6,
  padding: '4px 10px',
  fontSize: 12,
  cursor: 'pointer',
  background: 'transparent',
};

export function EnrollmentsTab({ beneficiaryId, canWrite }: { beneficiaryId: string; canWrite: boolean }) {
  const t = useTranslations('case');
  const [rows, setRows] = useState<EnrollmentRow[]>([]);
  const [pre, setPre] = useState<ClosePreconditions | null>(null);
  const [centerId, setCenterId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [e, p] = await Promise.all([listEnrollments(beneficiaryId), getClosePreconditions(beneficiaryId)]);
      setRows(e);
      setPre(p);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [beneficiaryId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      {/* Case lifecycle */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 13 }}>{t('lifecycle.status')}:</strong>
        {canWrite && (
          <>
            <button type="button" style={btn} disabled={busy || (pre ? !pre.canClose : false)} onClick={() => run(() => caseAction(beneficiaryId, 'close'))}>
              {t('lifecycle.close')}
            </button>
            <button type="button" style={btn} disabled={busy} onClick={() => run(() => caseAction(beneficiaryId, 'reopen'))}>
              {t('lifecycle.reopen')}
            </button>
            <button type="button" style={btn} disabled={busy} onClick={() => run(() => caseAction(beneficiaryId, 'archive'))}>
              {t('lifecycle.archive')}
            </button>
          </>
        )}
      </div>
      {pre && !pre.canClose && (
        <p style={{ fontSize: 12, color: 'var(--color-warning, #92400e)' }}>
          {t('lifecycle.closeBlocked', { count: pre.activeEnrollments })}
        </p>
      )}

      <h3 style={{ fontSize: 15, fontWeight: 600, margin: '8px 0' }}>{t('enrollments.title')}</h3>
      {error && <p style={{ color: '#b91c1c', fontSize: 13 }}>{error}</p>}

      {canWrite && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <input
            value={centerId}
            onChange={(e) => setCenterId(e.target.value)}
            placeholder={t('enrollments.centerIdPlaceholder')}
            style={{ flex: 1, padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13 }}
          />
          <button
            type="button"
            style={{ ...btn, background: 'var(--color-primary)', color: 'var(--color-primary-fg,#fff)' }}
            disabled={busy || !centerId.trim()}
            onClick={() => run(async () => { await enroll(beneficiaryId, centerId.trim()); setCenterId(''); })}
          >
            {t('enrollments.enroll')}
          </button>
        </div>
      )}

      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('enrollments.empty')}</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.map((r) => (
            <li key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', border: '1px solid var(--color-border)', borderRadius: 6, fontSize: 13, opacity: r.status === 'open' ? 1 : 0.55 }}>
              <code style={{ flex: 1 }}>{r.centerId}</code>
              <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>
                {r.status === 'open' ? t('enrollments.open') : t('enrollments.closed')}
              </span>
              {canWrite && r.status === 'open' && (
                <button type="button" style={btn} disabled={busy} onClick={() => run(() => closeEnrollment(beneficiaryId, r.id))}>
                  {t('enrollments.close')}
                </button>
              )}
              {canWrite && r.status === 'closed' && (
                <button type="button" style={btn} disabled={busy} onClick={() => run(() => reenroll(beneficiaryId, r.id))}>
                  {t('enrollments.reenroll')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
