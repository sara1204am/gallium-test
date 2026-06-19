'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection } from '@/lib/api/system-settings';
import { ActionBar } from '../_components/ActionBar';
import { FieldLabel } from '../_components/FieldLabel';

export function RegionTabClient() {
  const t = useTranslations('adminPages.systemSettings.region');
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });

  const [region, setRegion] = useState('BO');

  useEffect(() => {
    if (!data) return;
    setRegion(data.runtime.default_phone_region);
  }, [data]);

  const valid = /^[A-Z]{2}$/.test(region);

  const mutate = useMutation({
    mutationFn: () => putSection('localization', { default_phone_region: region }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['system-settings'] });
      toast.success(t('saved'));
    },
    onError: (e: unknown) => toast.error(e instanceof ApiError ? e.code : 'error'),
  });

  return (
    <div style={{ maxWidth: 520 }}>
      <p style={{ marginTop: 0, color: 'var(--color-muted)', fontSize: 13 }}>{t('description')}</p>
      <FieldLabel>{t('phoneRegion')}</FieldLabel>
      <input
        value={region}
        maxLength={2}
        onChange={(e) => setRegion(e.target.value.toUpperCase())}
        style={{ width: 90, padding: '8px 10px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius, 6px)', fontSize: 13, textTransform: 'uppercase' }}
      />
      <p style={{ margin: '4px 0 0', color: 'var(--color-muted)', fontSize: 12 }}>{t('phoneRegionHint')}</p>
      {!valid ? (
        <p style={{ color: 'var(--color-danger, #ef4444)', fontSize: 12, margin: '4px 0 0' }}>{t('invalid')}</p>
      ) : null}
      <ActionBar
        primary={
          <button type="button" className="ss-btn-primary" disabled={mutate.isPending || !valid} onClick={() => mutate.mutate()}>
            {mutate.isPending ? t('saving') : t('save')}
          </button>
        }
      />
    </div>
  );
}
