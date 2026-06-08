'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection, uploadAsset, deleteAsset } from '@/lib/api/system-settings';
import { ColorField } from '../_components/ColorField';
import { ToggleSwitch } from '../_components/ToggleSwitch';
import { UploadZone } from '../_components/UploadZone';
import { ActionBar } from '../_components/ActionBar';
import { FieldLabel } from '../_components/FieldLabel';
import { ConsentPreview } from './consent-preview';

const FONTS = [
  { id: 'system', css: 'system-ui, -apple-system, sans-serif', label: 'System UI' },
  { id: 'inter', css: '"Inter", sans-serif', label: 'Inter' },
  { id: 'lato', css: '"Lato", sans-serif', label: 'Lato' },
  { id: 'roboto', css: '"Roboto", sans-serif', label: 'Roboto' },
  { id: 'poppins', css: '"Poppins", sans-serif', label: 'Poppins' },
  { id: 'noto', css: '"Noto Sans", sans-serif', label: 'Noto Sans' },
] as const;

export function ConsentTabClient() {
  const t = useTranslations('adminPages.systemSettings.consent');
  const qc = useQueryClient();
  const toast = useToast();
  const { data } = useQuery({ queryKey: ['system-settings'], queryFn: fetchAllSettings });

  const [cardBg, setCardBg] = useState('#ffffff');
  const [cardFg, setCardFg] = useState('#0f172a');
  const [accentColor, setAccentColor] = useState('#2563eb');
  const [borderColor, setBorderColor] = useState('#e2e8f0');
  const [fontFamily, setFontFamily] = useState<string>(FONTS[0].css);
  const [showLogo, setShowLogo] = useState(true);
  const [bannerKey, setBannerKey] = useState<string | null>(null);
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);

  // Sync from server data via useEffect to avoid calling setState during render
  useEffect(() => {
    if (!data) return;
    setCardBg(data.consent.cardBg);
    setCardFg(data.consent.cardFg);
    setAccentColor(data.consent.accentColor);
    setBorderColor(data.consent.borderColor);
    setFontFamily(data.consent.fontFamily);
    setShowLogo(data.consent.showLogo);
    setBannerUrl(data.consent.bannerUrl);
  }, [data]);

  const mutate = useMutation({
    mutationFn: () =>
      putSection('consent', { cardBg, cardFg, accentColor, borderColor, fontFamily, showLogo, bannerKey }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['system-settings'] });
      toast.success(t('saved'));
    },
    onError: (e: unknown) => {
      toast.error(e instanceof ApiError ? e.code : 'error');
    },
  });

  async function uploadBanner(f: File) {
    try {
      const { key } = await uploadAsset('consentBanner', f);
      setBannerKey(key);
      setBannerUrl(URL.createObjectURL(f));
    } catch (e) {
      toast.error(e instanceof ApiError ? e.code : 'upload_failed');
    }
  }

  async function clearBanner() {
    if (bannerKey) await deleteAsset(bannerKey).catch(() => null);
    setBannerKey(null);
    setBannerUrl(null);
  }

  return (
    <div style={{ display: 'flex', gap: 36, alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <ColorField label={t('cardBg')} value={cardBg} onChange={setCardBg} />
          <ColorField label={t('cardFg')} value={cardFg} onChange={setCardFg} />
          <ColorField label={t('accentColor')} value={accentColor} onChange={setAccentColor} />
          <ColorField label={t('borderColor')} value={borderColor} onChange={setBorderColor} />
        </div>

        <div style={{ marginTop: 16 }}>
          <FieldLabel>{t('fontFamily')}</FieldLabel>
          <select
            value={fontFamily}
            onChange={(e) => setFontFamily(e.target.value)}
            style={{ width: '100%', padding: '9px 12px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius, 6px)', fontSize: 14 }}
          >
            {FONTS.map((f) => (
              <option key={f.id} value={f.css}>{f.label}</option>
            ))}
          </select>
        </div>

        <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <FieldLabel>{t('showLogo')}</FieldLabel>
          <ToggleSwitch checked={showLogo} onChange={setShowLogo} ariaLabel={t('showLogo')} />
        </div>

        <div style={{ marginTop: 16 }}>
          <FieldLabel>{t('bannerLabel')}</FieldLabel>
          <UploadZone
            label={t('bannerUpload')}
            accept="image/png,image/jpeg,image/webp"
            preview={bannerUrl}
            onFile={uploadBanner}
            onClear={clearBanner}
          />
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
        <ConsentPreview
          cardBg={cardBg}
          cardFg={cardFg}
          accentColor={accentColor}
          borderColor={borderColor}
          fontFamily={fontFamily}
          showLogo={showLogo}
          bannerUrl={bannerUrl}
        />
      </div>
    </div>
  );
}
