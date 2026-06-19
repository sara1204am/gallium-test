'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection } from '@/lib/api/system-settings';
import { ActionBar } from '../_components/ActionBar';
import { NumberField } from '../_components/NumberField';

export function SearchTabClient() {
  const t = useTranslations('adminPages.systemSettings.search');
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });

  const [minChars, setMinChars] = useState(2);
  const [defLimit, setDefLimit] = useState(20);
  const [maxLimit, setMaxLimit] = useState(50);
  const [pageDefault, setPageDefault] = useState(25);
  const [pageMax, setPageMax] = useState(100);
  const [exportCap, setExportCap] = useState(50000);

  useEffect(() => {
    if (!data) return;
    setMinChars(data.runtime.search_min_chars);
    setDefLimit(data.runtime.search_default_limit);
    setMaxLimit(data.runtime.search_max_limit);
    setPageDefault(data.runtime.page_size_default);
    setPageMax(data.runtime.page_size_max);
    setExportCap(data.runtime.export_row_cap);
  }, [data]);

  // Mirror the server superRefine invariant (D6) so the user sees it before saving.
  const orderError =
    !(maxLimit >= defLimit && defLimit >= minChars) || pageMax < pageDefault;

  const mutate = useMutation({
    mutationFn: () =>
      putSection('search', {
        search_min_chars: minChars,
        search_default_limit: defLimit,
        search_max_limit: maxLimit,
        page_size_default: pageDefault,
        page_size_max: pageMax,
        export_row_cap: exportCap,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['system-settings'] });
      toast.success(t('saved'));
    },
    onError: (e: unknown) => toast.error(e instanceof ApiError ? e.code : 'error'),
  });

  return (
    <div className="ss-pane">
      <p className="ss-desc">{t('description')}</p>
      <div className="ss-grid">
        <NumberField label={t('minChars')} value={minChars} onChange={setMinChars} min={1} max={10} />
        <NumberField label={t('defaultLimit')} value={defLimit} onChange={setDefLimit} min={5} max={100} />
        <NumberField label={t('maxLimit')} hint={t('maxLimitHint')} value={maxLimit} onChange={setMaxLimit} min={10} max={500} />
        <NumberField label={t('pageDefault')} hint={t('pageHint')} value={pageDefault} onChange={setPageDefault} min={5} max={200} />
        <NumberField label={t('pageMax')} value={pageMax} onChange={setPageMax} min={10} max={500} />
        <NumberField label={t('exportCap')} hint={t('exportHint')} value={exportCap} onChange={setExportCap} min={100} max={1000000} suffix={t('rows')} />
      </div>
      {orderError ? (
        <p style={{ color: 'var(--color-danger, #ef4444)', fontSize: 12, margin: '4px 0 0' }}>{t('orderError')}</p>
      ) : null}
      <ActionBar
        primary={
          <button type="button" className="ss-btn-primary" disabled={mutate.isPending || orderError} onClick={() => mutate.mutate()}>
            {mutate.isPending ? t('saving') : t('save')}
          </button>
        }
      />
    </div>
  );
}
