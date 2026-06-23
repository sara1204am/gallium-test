'use client';

import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dropdown } from 'primereact/dropdown';
import { useToast } from '@/context/ToastContext';
import {
  closeEngagement,
  listEngagements,
  subscribePathway,
  type EngagementRow,
} from '@/lib/api/beneficiary-case';
import { listPathways, type OrgRow } from '@/lib/api/organization';

const btn: React.CSSProperties = {
  border: '1px solid var(--color-border)',
  borderRadius: 6,
  padding: '4px 10px',
  fontSize: 12,
  cursor: 'pointer',
  background: 'transparent',
};

export function PathwaysTab({ beneficiaryId, canWrite }: { beneficiaryId: string; canWrite: boolean }) {
  const t = useTranslations('case.pathways');
  const toast = useToast();
  const pathwayPickerId = useId();

  const [rows, setRows] = useState<EngagementRow[]>([]);
  const [allPathways, setAllPathways] = useState<OrgRow[]>([]);
  const [selectedPathwayId, setSelectedPathwayId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setRows(await listEngagements(beneficiaryId));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [beneficiaryId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Load all active pathways once
  useEffect(() => {
    listPathways()
      .then((res) => setAllPathways(res.rows.filter((p) => p.status)))
      .catch(() => setAllPathways([]));
  }, []);

  // Build a set of open pathway IDs already subscribed
  const openPathwayIds = useMemo(
    () => new Set(rows.filter((r) => r.engagementStatus === 'open').map((r) => r.pathwayId)),
    [rows],
  );

  // Dropdown options: active pathways not yet open for this beneficiary
  const pathwayOptions = useMemo(
    () =>
      allPathways
        .filter((p) => !openPathwayIds.has(p.id))
        .map((p) => ({ label: p.name, value: p.id })),
    [allPathways, openPathwayIds],
  );

  // Map id → name for display in the engagement list
  const pathwayNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of allPathways) map[p.id] = p.name;
    return map;
  }, [allPathways]);

  const run = async (
    fn: () => Promise<unknown>,
    messages: { success: string; failure: string },
  ) => {
    setBusy(true);
    try {
      await fn();
      await reload();
      toast.success(messages.success);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      toast.error(messages.failure);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <h3 style={{ fontSize: 15, fontWeight: 600, margin: '0 0 8px' }}>{t('title')}</h3>
      {error && <p style={{ color: '#b91c1c', fontSize: 13 }}>{error}</p>}

      {canWrite && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, alignItems: 'center' }}>
          {/* Visually hidden label for screen readers — the Dropdown placeholder is not sufficient */}
          <label htmlFor={pathwayPickerId} style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap' }}>
            {t('pathwayPickerPlaceholder')}
          </label>
          <Dropdown
            inputId={pathwayPickerId}
            value={selectedPathwayId}
            onChange={(e) => setSelectedPathwayId(e.value as string | null)}
            options={pathwayOptions}
            placeholder={t('pathwayPickerPlaceholder')}
            style={{ flex: 1, fontSize: 13 }}
            disabled={busy || pathwayOptions.length === 0}
            filter
            filterPlaceholder={t('pathwayFilterPlaceholder')}
          />
          <button
            type="button"
            style={{ ...btn, background: 'var(--color-primary)', color: 'var(--color-primary-fg,#fff)', border: 'none' }}
            disabled={busy || !selectedPathwayId}
            onClick={() =>
              run(async () => {
                if (!selectedPathwayId) return;
                await subscribePathway(beneficiaryId, selectedPathwayId);
                setSelectedPathwayId(null);
              }, { success: t('subscribed'), failure: t('subscribeFailed') })
            }
          >
            {t('subscribe')}
          </button>
        </div>
      )}

      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-muted)' }}>{t('empty')}</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.map((r) => (
            <li
              key={r.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 10px',
                border: '1px solid var(--color-border)',
                borderRadius: 6,
                fontSize: 13,
                opacity: r.engagementStatus === 'open' ? 1 : 0.55,
              }}
            >
              <span style={{ flex: 1 }}>{pathwayNameById[r.pathwayId] ?? r.pathwayId}</span>
              <span style={{ fontSize: 11, color: 'var(--color-muted)' }}>
                {r.engagementStatus === 'open' ? t('open') : t('closed')}
              </span>
              {canWrite && r.engagementStatus === 'open' && (
                <button
                  type="button"
                  style={btn}
                  disabled={busy}
                  onClick={() => run(() => closeEngagement(beneficiaryId, r.id), { success: t('closedToast'), failure: t('closeFailed') })}
                >
                  {t('close')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
