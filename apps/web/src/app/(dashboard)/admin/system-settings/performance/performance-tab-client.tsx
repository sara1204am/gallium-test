'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection } from '@/lib/api/system-settings';
import { ActionBar } from '../_components/ActionBar';
import { NumberField } from '../_components/NumberField';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function PerformanceTabClient() {
  const t = useTranslations('adminPages.systemSettings.performance');
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });

  const [catalogTtl, setCatalogTtl] = useState(600);
  const [beneficiaryTtl, setBeneficiaryTtl] = useState(30);
  const [clientMaxAgeDays, setClientMaxAgeDays] = useState(7);
  const [searchTtl, setSearchTtl] = useState(45);

  useEffect(() => {
    if (!data) return;
    setCatalogTtl(data.runtime.cache_ttl_catalog);
    setBeneficiaryTtl(data.runtime.cache_ttl_beneficiary);
    setClientMaxAgeDays(Math.round(data.runtime.cache_catalog_client_max_age_ms / MS_PER_DAY));
    setSearchTtl(data.runtime.cache_search_ttl);
  }, [data]);

  const mutate = useMutation({
    mutationFn: () =>
      putSection('performance', {
        cache_ttl_catalog: catalogTtl,
        cache_ttl_beneficiary: beneficiaryTtl,
        cache_catalog_client_max_age_ms: clientMaxAgeDays * MS_PER_DAY,
        cache_search_ttl: searchTtl,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['system-settings'] });
      toast.success(t('saved'));
    },
    onError: (e: unknown) => toast.error(e instanceof ApiError ? e.code : 'error'),
  });

  return (
    <div style={{ maxWidth: 520 }}>
      <p style={{ marginTop: 0, color: 'var(--color-muted)', fontSize: 13 }}>{t('description')}</p>
      <NumberField label={t('catalogTtl')} hint={t('zeroDisables')} value={catalogTtl} onChange={setCatalogTtl} min={0} max={86400} suffix={t('seconds')} />
      <NumberField label={t('beneficiaryTtl')} hint={t('zeroDisables')} value={beneficiaryTtl} onChange={setBeneficiaryTtl} min={0} max={86400} suffix={t('seconds')} />
      <NumberField label={t('clientMaxAge')} hint={t('clientMaxAgeHint')} value={clientMaxAgeDays} onChange={setClientMaxAgeDays} min={0} max={30} suffix={t('days')} />
      <NumberField label={t('searchTtl')} hint={t('zeroDisables')} value={searchTtl} onChange={setSearchTtl} min={0} max={3600} suffix={t('seconds')} />
      <ActionBar
        primary={
          <button type="button" className="ss-btn-primary" disabled={mutate.isPending} onClick={() => mutate.mutate()}>
            {mutate.isPending ? t('saving') : t('save')}
          </button>
        }
      />
    </div>
  );
}
