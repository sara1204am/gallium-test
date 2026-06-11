'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { TabView, TabPanel } from 'primereact/tabview';
import { useToast } from '@/context/ToastContext';
import { ApiError, fetchAllSettings, putSection, uploadAsset, deleteAsset } from '@/lib/api/system-settings';
import { LayoutCard } from './layout-card';
import { LoginPreview } from './login-preview';
import { PortalSection } from './_portal-section';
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

  const [activeTab, setActiveTab] = useState<0 | 1>(0);

  // Staff state
  const [layout, setLayout] = useState<LoginLayout>('split-right');
  const [solidColor, setSolidColor] = useState('#2563eb');
  const [overlayText, setOverlayText] = useState('');
  const [imageKeys, setImageKeys] = useState<string[]>([]);
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [showPasskey, setShowPasskey] = useState(true);
  const [showForgot, setShowForgot] = useState(true);
  const [showRemember, setShowRemember] = useState(true);
  const [showBeneficiary, setShowBeneficiary] = useState(true);

  // Portal state
  const [portalLayout, setPortalLayout] = useState<'split-card' | 'centered-card'>('split-card');
  const [portalGradientFrom, setPortalGradientFrom] = useState('#2563eb');
  const [portalGradientTo, setPortalGradientTo] = useState('#172554');
  const [portalImageKeys, setPortalImageKeys] = useState<string[]>([]);
  const [portalImageUrls, setPortalImageUrls] = useState<string[]>([]);
  const [portalOverlayText, setPortalOverlayText] = useState('');
  const [portalShowSignup, setPortalShowSignup] = useState(false);

  // Sync from server data via useEffect to avoid calling setState during render
  useEffect(() => {
    if (!data) return;
    // Staff
    setLayout(data.login.layout);
    setSolidColor(data.login.solidColor);
    setOverlayText(data.login.overlayText);
    setImageUrls(data.login.imageUrls);
    setShowPasskey(data.login.showPasskey);
    setShowForgot(data.login.showForgot);
    setShowRemember(data.login.showRemember);
    setShowBeneficiary(data.login.showBeneficiary);
    // Portal
    setPortalLayout(data.portal.layout);
    setPortalGradientFrom(data.portal.gradientFrom);
    setPortalGradientTo(data.portal.gradientTo);
    setPortalImageUrls(data.portal.imageUrls);
    setPortalOverlayText(data.portal.overlayText);
    setPortalShowSignup(data.portal.showSignup);
  }, [data]);

  // Staff mutation
  const mutateStaff = useMutation({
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

  // Portal mutation
  const mutatePortal = useMutation({
    mutationFn: () =>
      putSection('portal', {
        layout: portalLayout,
        gradientFrom: portalGradientFrom,
        gradientTo: portalGradientTo,
        imageKeys: portalImageKeys,
        overlayText: portalOverlayText,
        showSignup: portalShowSignup,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['system-settings'] });
      toast.success(t('saved'));
    },
    onError: (e: unknown) => {
      toast.error(e instanceof ApiError ? e.code : 'error');
    },
  });

  // Staff image handlers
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

  // Portal image handlers
  async function addPortalImage(file: File) {
    if (portalImageUrls.length >= 6) return;
    try {
      const { key } = await uploadAsset('loginImage', file);
      setPortalImageKeys((k) => [...k, key]);
      setPortalImageUrls((u) => [...u, URL.createObjectURL(file)]);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.code : 'upload_failed');
    }
  }

  async function removePortalImage(i: number) {
    const k = portalImageKeys[i];
    if (k) await deleteAsset(k).catch(() => null);
    setPortalImageKeys((ks) => ks.filter((_, idx) => idx !== i));
    setPortalImageUrls((us) => us.filter((_, idx) => idx !== i));
  }

  const currentMutation = activeTab === 0 ? mutateStaff : mutatePortal;
  const onSave = () => currentMutation.mutate();

  const staffForm = (
    <>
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
              <div
                key={i}
                style={{
                  position: 'relative',
                  width: 82,
                  height: 60,
                  borderRadius: 4,
                  overflow: 'hidden',
                  border: '1px solid var(--color-border)',
                }}
              >
                <img src={u} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                <button
                  type="button"
                  onClick={() => removeImage(i)}
                  style={{
                    position: 'absolute',
                    top: 2,
                    right: 2,
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    background: 'var(--color-danger)',
                    color: '#fff',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 11,
                  }}
                >
                  ×
                </button>
              </div>
            ))}
            {imageUrls.length < 6 && (
              <label
                style={{
                  width: 82,
                  height: 60,
                  border: '2px dashed var(--color-border)',
                  borderRadius: 4,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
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
          style={{
            width: '100%',
            padding: '9px 12px',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius, 6px)',
            fontSize: 14,
          }}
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
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '9px 0',
              borderBottom: '1px solid var(--color-border)',
            }}
          >
            <span style={{ fontSize: 14 }}>{t(key)}</span>
            <ToggleSwitch checked={checked} onChange={set} ariaLabel={t(key)} />
          </div>
        ))}
      </div>
    </>
  );

  return (
    <div>
      <TabView
        activeIndex={activeTab}
        onTabChange={(e) => setActiveTab(e.index as 0 | 1)}
      >
        <TabPanel header={t('tabs.staff')}>
          <div style={{ display: 'flex', gap: 32, alignItems: 'flex-start', paddingTop: 4 }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              {staffForm}
            </div>
            <div style={{ flexShrink: 0 }}>
              <FieldLabel>{t('previewLabel')}</FieldLabel>
              <LoginPreview
                layout={layout}
                solidColor={solidColor}
                overlayText={overlayText}
                imageUrls={imageUrls}
              />
            </div>
          </div>
        </TabPanel>

        <TabPanel header={t('tabs.portal')}>
          <div style={{ paddingTop: 4 }}>
            <PortalSection
              layout={portalLayout}
              onLayoutChange={setPortalLayout}
              gradientFrom={portalGradientFrom}
              onGradientFromChange={setPortalGradientFrom}
              gradientTo={portalGradientTo}
              onGradientToChange={setPortalGradientTo}
              imageKeys={portalImageKeys}
              imageUrls={portalImageUrls}
              onImageAdd={addPortalImage}
              onImageRemove={removePortalImage}
              overlayText={portalOverlayText}
              onOverlayTextChange={setPortalOverlayText}
              showSignup={portalShowSignup}
              onShowSignupChange={setPortalShowSignup}
            />
          </div>
        </TabPanel>
      </TabView>

      <ActionBar
        primary={
          <button
            type="button"
            className="ss-btn-primary"
            disabled={currentMutation.isPending}
            onClick={onSave}
          >
            {currentMutation.isPending
              ? t('saving')
              : activeTab === 0
                ? t('save')
                : t('savePortal')}
          </button>
        }
      />
    </div>
  );
}
