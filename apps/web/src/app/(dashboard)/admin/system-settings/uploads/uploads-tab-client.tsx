'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection } from '@/lib/api/system-settings';
import { ActionBar } from '../_components/ActionBar';
import { NumberField } from '../_components/NumberField';

export function UploadsTabClient() {
  const t = useTranslations('adminPages.systemSettings.uploads');
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });

  const [branding, setBranding] = useState(2);
  const [dms, setDms] = useState(100);
  const [avatar, setAvatar] = useState(5);

  useEffect(() => {
    if (!data) return;
    setBranding(data.runtime.upload_max_bytes_branding);
    setDms(data.runtime.upload_max_bytes_dms);
    setAvatar(data.runtime.upload_max_avatar_size);
  }, [data]);

  const mutate = useMutation({
    mutationFn: () =>
      putSection('uploads', {
        upload_max_bytes_branding: branding,
        upload_max_bytes_dms: dms,
        upload_max_avatar_size: avatar,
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
      <NumberField label={t('branding')} hint={t('brandingHint')} value={branding} onChange={setBranding} min={1} max={25} suffix="MB" />
      <NumberField label={t('dms')} hint={t('dmsHint')} value={dms} onChange={setDms} min={5} max={500} suffix="MB" />
      <NumberField label={t('avatar')} hint={t('avatarHint')} value={avatar} onChange={setAvatar} min={1} max={20} suffix="MB" />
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
