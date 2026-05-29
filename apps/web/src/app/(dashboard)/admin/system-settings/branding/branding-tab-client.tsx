'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { InputText } from 'primereact/inputtext';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection, uploadAsset, deleteAsset } from '@/lib/api/system-settings';
import { UploadZone } from '../_components/UploadZone';
import { ActionBar } from '../_components/ActionBar';
import { FieldLabel } from '../_components/FieldLabel';
import { PresetLogoCard, PRESET_MARKS } from './preset-logo-card';
import { FaviconSizePreview } from './favicon-size-preview';

const PRESETS = ['filled', 'outline', 'gradient', 'mono', 'rounded', 'sharp'] as const;

export function BrandingTabClient() {
  const t = useTranslations('adminPages.systemSettings.branding');
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });

  const [platformName, setPlatformName] = useState('Gallium');
  const [logoHKey, setLogoHKey] = useState<string | null>(null);
  const [logoVKey, setLogoVKey] = useState<string | null>(null);
  const [faviconKey, setFaviconKey] = useState<string | null>(null);
  const [presetId, setPresetId] = useState<string | null>(null);
  const [logoHUrl, setLogoHUrl] = useState<string | null>(null);
  const [logoVUrl, setLogoVUrl] = useState<string | null>(null);
  const [faviconUrl, setFaviconUrl] = useState<string | null>(null);

  // Sync from server data via useEffect to avoid calling setState during render
  useEffect(() => {
    if (!data) return;
    setPlatformName(data.branding.platformName ?? 'Gallium');
    setLogoHUrl(data.branding.logoH);
    setLogoVUrl(data.branding.logoV);
    setFaviconUrl(data.branding.favicon);
    setPresetId(data.branding.preset);
  }, [data]);

  const customLogoUploaded = Boolean(logoHKey ?? logoVKey ?? logoHUrl ?? logoVUrl);

  const mutate = useMutation({
    mutationFn: () =>
      putSection('branding', {
        platformName,
        logoHKey,
        logoVKey,
        faviconKey,
        presetId: customLogoUploaded ? null : presetId,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['system-settings'] });
      toast.success(t('saved'));
    },
    onError: (e: unknown) => {
      toast.error(e instanceof ApiError ? e.code : 'error');
    },
  });

  async function handleUpload(field: 'logoH' | 'logoV' | 'favicon', file: File) {
    try {
      const { key } = await uploadAsset(field, file);
      const obj = URL.createObjectURL(file);
      if (field === 'logoH') { setLogoHKey(key); setLogoHUrl(obj); }
      if (field === 'logoV') { setLogoVKey(key); setLogoVUrl(obj); }
      if (field === 'favicon') { setFaviconKey(key); setFaviconUrl(obj); }
    } catch (e) {
      toast.error(e instanceof ApiError ? e.code : 'upload_failed');
    }
  }

  async function handleClear(field: 'logoH' | 'logoV' | 'favicon') {
    const key = field === 'logoH' ? logoHKey : field === 'logoV' ? logoVKey : faviconKey;
    if (key) await deleteAsset(key).catch(() => null);
    if (field === 'logoH') { setLogoHKey(null); setLogoHUrl(null); }
    if (field === 'logoV') { setLogoVKey(null); setLogoVUrl(null); }
    if (field === 'favicon') { setFaviconKey(null); setFaviconUrl(null); }
  }

  return (
    <div>
      <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 600 }}>{t('platformNameTitle')}</h3>
      <div style={{ maxWidth: 420, marginBottom: 24 }}>
        <FieldLabel>{t('platformNameLabel')}</FieldLabel>
        <InputText
          value={platformName}
          onChange={(e) => setPlatformName(e.target.value)}
          maxLength={64}
          style={{ width: '100%' }}
        />
        <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--color-muted)' }}>
          {t('platformNameHint')}
        </p>
      </div>

      <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 600 }}>{t('logosTitle')}</h3>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <UploadZone
          label={t('uploadHorizontal')}
          sublabel={t('uploadHorizontalHint')}
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          preview={logoHUrl}
          onFile={(f) => handleUpload('logoH', f)}
          onClear={() => handleClear('logoH')}
        />
        <UploadZone
          label={t('uploadVertical')}
          sublabel={t('uploadVerticalHint')}
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          preview={logoVUrl}
          onFile={(f) => handleUpload('logoV', f)}
          onClear={() => handleClear('logoV')}
        />
      </div>

      <h3 style={{ margin: '24px 0 12px', fontSize: 15, fontWeight: 600 }}>{t('presetsTitle')}</h3>
      {customLogoUploaded && (
        <div style={{
          background: '#fef3c7', border: '1px solid #fcd34d', borderRadius: 6,
          padding: 10, marginBottom: 12, fontSize: 13, color: '#92400e',
        }}>
          <i className="pi pi-exclamation-triangle" style={{ marginRight: 8 }} />
          {t('presetsDisabledWarning')}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 12 }}>
        {PRESETS.map((p) => (
          <PresetLogoCard
            key={p}
            id={p}
            label={t(`presets.${p}`)}
            mark={PRESET_MARKS[p]}
            active={presetId === p}
            disabled={customLogoUploaded}
            onSelect={() => setPresetId(p === presetId ? null : p)}
          />
        ))}
      </div>

      <hr style={{ margin: '32px 0', border: 'none', borderTop: '1px solid var(--color-border)' }} />

      <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 600 }}>{t('faviconTitle')}</h3>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
        <UploadZone
          label={t('faviconUpload')}
          sublabel={t('faviconHint')}
          accept="image/png,image/jpeg"
          preview={faviconUrl}
          onFile={(f) => handleUpload('favicon', f)}
          onClear={() => handleClear('favicon')}
        />
        <FaviconSizePreview src={faviconUrl} />
      </div>

      <ActionBar
        secondary={
          <button
            type="button"
            className="ss-btn-secondary"
            onClick={() => qc.invalidateQueries({ queryKey: ['system-settings'] })}
          >
            {t('discard')}
          </button>
        }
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
