'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection } from '@/lib/api/system-settings';
import { LocaleDropdown } from './locale-dropdown';
import { ActionBar } from '../_components/ActionBar';
import { FieldLabel } from '../_components/FieldLabel';

export function LanguageTabClient() {
  const t = useTranslations('adminPages.systemSettings.language');
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });

  const [locale, setLocale] = useState<string>('es');

  // Sync from server data via useEffect to avoid calling setState during render
  useEffect(() => {
    if (!data) return;
    setLocale(data.language.locale);
  }, [data]);

  const mutate = useMutation({
    mutationFn: () => putSection('language', { locale }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['system-settings'] });
      toast.success(t('saved'));
    },
    onError: (e: unknown) => {
      toast.error(e instanceof ApiError ? e.code : 'error');
    },
  });

  return (
    <div style={{ maxWidth: 520 }}>
      <p style={{ marginTop: 0, color: 'var(--color-muted)', fontSize: 13 }}>{t('description')}</p>
      <FieldLabel>{t('selectLabel')}</FieldLabel>
      <LocaleDropdown value={locale} onChange={setLocale} />
      <div style={{
        background: 'var(--color-surface, #f8fafc)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius, 6px)',
        padding: '11px 14px',
        marginTop: 16,
        fontSize: 13,
        color: 'var(--color-muted)',
      }}>
        <i className="pi pi-info-circle" style={{ color: 'var(--color-primary)', marginRight: 8 }} />
        {t('cacheInfo')}
      </div>
      <ActionBar
        primary={
          <button
            type="button"
            className="ss-btn-primary"
            disabled={mutate.isPending}
            onClick={() => mutate.mutate()}
          >
            {mutate.isPending ? t('saving') : t('save')}
          </button>
        }
      />
    </div>
  );
}
