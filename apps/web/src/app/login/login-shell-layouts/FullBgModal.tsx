import type { ReactNode } from 'react';
import { RandomImage } from './RandomImage';
import { PresetLogoMark, type BrandingPreset } from '@/components/PresetLogoMark';

interface LayoutProps {
  imageUrls: string[];
  overlayText: string;
  solidColor: string;
  brandingLogoH: string | null;
  brandingPreset: BrandingPreset | null;
  platformName: string;
  children: ReactNode;
}

export function FullBgModal({ imageUrls, overlayText, brandingLogoH, brandingPreset, platformName, children }: LayoutProps) {
  return (
    <div
      style={{
        minHeight: '100vh',
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'linear-gradient(135deg,#64748b,#94a3b8)',
        overflow: 'hidden',
      }}
    >
      {/* Full bleed background image */}
      {imageUrls.length > 0 && (
        <RandomImage
          urls={imageUrls}
          alt=""
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
      )}

      {/* Dark scrim */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: 'rgba(0,0,0,0.45)',
        }}
      />

      {/* Overlay text */}
      {overlayText && (
        <div
          style={{
            position: 'absolute',
            bottom: '8%',
            left: '50%',
            transform: 'translateX(-50%)',
            width: '60%',
            padding: 16,
            background: 'rgba(0,0,0,0.48)',
            backdropFilter: 'blur(6px)',
            color: '#fff',
            fontStyle: 'italic',
            textAlign: 'center',
            borderRadius: 8,
          }}
        >
          {overlayText}
        </div>
      )}

      {/* Frosted card */}
      <div
        style={{
          position: 'relative',
          zIndex: 10,
          width: '100%',
          maxWidth: 420,
          background: 'rgba(255,255,255,0.85)',
          backdropFilter: 'blur(16px)',
          borderRadius: 16,
          padding: 32,
          boxShadow: '0 8px 40px rgba(0,0,0,0.3)',
        }}
      >
        {brandingLogoH ? (
          <img src={brandingLogoH} alt={platformName} style={{ maxHeight: 40, marginBottom: 24 }} />
        ) : brandingPreset ? (
          <div style={{ marginBottom: 24, display: 'flex', alignItems: 'center', gap: 12 }}>
            <PresetLogoMark preset={brandingPreset} size={40} letter={platformName.charAt(0).toUpperCase()} />
            <span style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-fg)' }}>{platformName}</span>
          </div>
        ) : (
          <h2 style={{ margin: '0 0 24px', fontSize: 28, fontWeight: 700, color: 'var(--color-fg)' }}>
            {platformName}
          </h2>
        )}
        {children}
      </div>
    </div>
  );
}
