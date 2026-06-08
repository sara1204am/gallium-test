'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection, uploadAsset, deleteAsset } from '@/lib/api/system-settings';
import { LayoutCard } from './layout-card';
import { LoginPreview } from './login-preview';
import { ColorField } from '../_components/ColorField';
import { FieldLabel } from '../_components/FieldLabel';
import { ActionBar } from '../_components/ActionBar';
import { ToggleSwitch } from '../_components/ToggleSwitch';

const LAYOUTS = ['split-left', 'split-right', 'fullbg-modal', 'solid-color-modal'] as const;
type LoginLayout = (typeof LAYOUTS)[number];

export function LoginTabClient() {
  const t = useTranslations('adminPages.systemSettings.login');
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });

  const [layout, setLayout] = useState<LoginLayout>('split-right');
  const [solidColor, setSolidColor] = useState('#2563eb');
  const [overlayText, setOverlayText] = useState('');
  const [imageKeys, setImageKeys] = useState<string[]>([]);
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [showPasskey, setShowPasskey] = useState(true);
  const [showForgot, setShowForgot] = useState(true);
  const [showRemember, setShowRemember] = useState(true);
  const [showBeneficiary, setShowBeneficiary] = useState(true);

  // Sync from server data via useEffect to avoid calling setState during render
  useEffect(() => {
    if (!data) return;
    setLayout(data.login.layout);
    setSolidColor(data.login.solidColor);
    setOverlayText(data.login.overlayText);
    setImageUrls(data.login.imageUrls);
    setShowPasskey(data.login.showPasskey);
    setShowForgot(data.login.showForgot);
    setShowRemember(data.login.showRemember);
    setShowBeneficiary(data.login.showBeneficiary);
  }, [data]);

  const mutate = useMutation({
    mutationFn: () =>
      putSection('login', {
        layout,
        solidColor,
        overlayText,
        imageKeys,
        showPasskey,
        showForgot,
        showRemember,
        showBeneficiary,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['system-settings'] });
      toast.success(t('saved'));
    },
    onError: (e: unknown) => {
      toast.error(e instanceof ApiError ? e.code : 'error');
    },
  });

  async function addImage(file: File) {
    if (imageUrls.length >= 6) return;
    try {
      const { key } = await uploadAsset('loginImage', file);
      setImageKeys((k) => [...k, key]);
      setImageUrls((u) => [...u, URL.createObjectURL(file)]);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.code : 'upload_failed');
    }
  }

  async function removeImage(i: number) {
    const k = imageKeys[i];
    if (k) await deleteAsset(k).catch(() => null);
    setImageKeys((ks) => ks.filter((_, idx) => idx !== i));
    setImageUrls((us) => us.filter((_, idx) => idx !== i));
  }

  return (
    <div style={{ display: 'flex', gap: 32, alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <FieldLabel>{t('layoutLabel')}</FieldLabel>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, marginBottom: 20 }}>
          {LAYOUTS.map((id) => (
            <LayoutCard
              key={id}
              id={id}
              label={t(`layouts.${id}`)}
              active={layout === id}
              onSelect={() => setLayout(id)}
            />
          ))}
        </div>

        {layout === 'solid-color-modal' && (
          <div style={{ marginBottom: 16, maxWidth: 320 }}>
            <ColorField label={t('solidColor')} value={solidColor} onChange={setSolidColor} />
          </div>
        )}

        {layout !== 'solid-color-modal' && (
          <div style={{ marginBottom: 16 }}>
            <FieldLabel>{t('imagesLabel')}</FieldLabel>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, 82px)', gap: 8 }}>
              {imageUrls.map((u, i) => (
                <div key={i} style={{ position: 'relative', width: 82, height: 60, borderRadius: 4, overflow: 'hidden', border: '1px solid var(--color-border)' }}>
                  <img src={u} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  <button
                    type="button"
                    onClick={() => removeImage(i)}
                    style={{ position: 'absolute', top: 2, right: 2, width: 20, height: 20, borderRadius: 10, background: 'var(--color-danger)', color: '#fff', border: 'none', cursor: 'pointer', fontSize: 11 }}
                  >×</button>
                </div>
              ))}
              {imageUrls.length < 6 && (
                <label style={{ width: 82, height: 60, border: '2px dashed var(--color-border)', borderRadius: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void addImage(f);
                      e.target.value = '';
                    }}
                  />
                  <i className="pi pi-plus" style={{ color: 'var(--color-muted)' }} />
                </label>
              )}
            </div>
          </div>
        )}

        <label>
          <FieldLabel>{t('overlayLabel')}</FieldLabel>
          <input
            type="text"
            value={overlayText}
            onChange={(e) => setOverlayText(e.target.value)}
            placeholder={t('overlayPlaceholder')}
            style={{ width: '100%', padding: '9px 12px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius, 6px)', fontSize: 14 }}
          />
        </label>

        <div style={{ marginTop: 20, marginBottom: 8 }}>
          <FieldLabel>{t('featuresLabel')}</FieldLabel>
          {(
            [
              ['showPasskey', showPasskey, setShowPasskey],
              ['showForgot', showForgot, setShowForgot],
              ['showRemember', showRemember, setShowRemember],
              ['showBeneficiary', showBeneficiary, setShowBeneficiary],
            ] as const
          ).map(([key, checked, set]) => (
            <div
              key={key}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '9px 0', borderBottom: '1px solid var(--color-border)' }}
            >
              <span style={{ fontSize: 14 }}>{t(key)}</span>
              <ToggleSwitch checked={checked} onChange={set} ariaLabel={t(key)} />
            </div>
          ))}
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
      <div style={{ flexShrink: 0 }}>
        <FieldLabel>{t('previewLabel')}</FieldLabel>
        <LoginPreview layout={layout} solidColor={solidColor} overlayText={overlayText} imageUrls={imageUrls} />
      </div>
    </div>
  );
}
