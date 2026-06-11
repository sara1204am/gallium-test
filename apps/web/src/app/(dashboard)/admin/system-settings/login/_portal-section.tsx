'use client';

import { useTranslations } from 'next-intl';
import { PortalLayoutCard } from './PortalLayoutCard';
import { PortalImageCarousel } from './PortalImageCarousel';
import { PortalPreview } from './PortalPreview';
import { FieldLabel } from '../_components/FieldLabel';
import { ColorField } from '../_components/ColorField';
import { ToggleSwitch } from '../_components/ToggleSwitch';

export interface PortalSectionProps {
  layout: 'split-card' | 'centered-card';
  onLayoutChange: (v: 'split-card' | 'centered-card') => void;
  gradientFrom: string;
  onGradientFromChange: (v: string) => void;
  gradientTo: string;
  onGradientToChange: (v: string) => void;
  imageKeys: string[];
  imageUrls: string[];
  onImageAdd: (file: File) => void | Promise<void>;
  onImageRemove: (i: number) => void | Promise<void>;
  overlayText: string;
  onOverlayTextChange: (v: string) => void;
  showSignup: boolean;
  onShowSignupChange: (v: boolean) => void;
}

export function PortalSection({
  layout,
  onLayoutChange,
  gradientFrom,
  onGradientFromChange,
  gradientTo,
  onGradientToChange,
  imageUrls,
  onImageAdd,
  onImageRemove,
  overlayText,
  onOverlayTextChange,
  showSignup,
  onShowSignupChange,
}: PortalSectionProps) {
  const t = useTranslations('adminPages.systemSettings.login');

  return (
    <div style={{ display: 'flex', gap: 32, alignItems: 'flex-start' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <FieldLabel>{t('portal.layoutLabel')}</FieldLabel>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 1fr)',
            gap: 12,
            marginBottom: 20,
          }}
        >
          {(['split-card', 'centered-card'] as const).map((id) => (
            <PortalLayoutCard
              key={id}
              id={id}
              label={t(`portal.layouts.${id}`)}
              active={layout === id}
              onSelect={() => onLayoutChange(id)}
            />
          ))}
        </div>

        <div style={{ marginBottom: 16 }}>
          <FieldLabel>{t('portal.brandImages')}</FieldLabel>
          <PortalImageCarousel
            imageUrls={imageUrls}
            onAdd={onImageAdd}
            onRemove={onImageRemove}
            max={6}
          />
        </div>

        <div
          style={{
            marginBottom: 16,
            display: 'flex',
            gap: 12,
            maxWidth: 480,
          }}
        >
          <ColorField
            label={t('portal.gradientFrom')}
            value={gradientFrom}
            onChange={onGradientFromChange}
          />
          <ColorField
            label={t('portal.gradientTo')}
            value={gradientTo}
            onChange={onGradientToChange}
          />
        </div>

        <label>
          <FieldLabel>{t('portal.overlayLabel')}</FieldLabel>
          <input
            type="text"
            value={overlayText}
            onChange={(e) => onOverlayTextChange(e.target.value)}
            placeholder={t('portal.overlayPlaceholder')}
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
          <FieldLabel>{t('portal.featuresLabel')}</FieldLabel>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '9px 0',
              borderBottom: '1px solid var(--color-border)',
            }}
          >
            <span style={{ fontSize: 14 }}>{t('portal.showSignup')}</span>
            <ToggleSwitch
              checked={showSignup}
              onChange={onShowSignupChange}
              ariaLabel={t('portal.showSignup')}
            />
          </div>
        </div>
      </div>

      <div style={{ flexShrink: 0 }}>
        <FieldLabel>{t('previewLabel')}</FieldLabel>
        <PortalPreview
          layout={layout}
          gradientFrom={gradientFrom}
          gradientTo={gradientTo}
          imageUrls={imageUrls}
          overlayText={overlayText}
        />
      </div>
    </div>
  );
}
