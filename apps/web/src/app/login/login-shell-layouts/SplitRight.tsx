import type { ReactNode } from 'react';
import { RandomImage } from './RandomImage';

interface LayoutProps {
  imageUrls: string[];
  overlayText: string;
  solidColor: string;
  brandingLogoH: string | null;
  children: ReactNode;
}

export function SplitRight({ imageUrls, overlayText, brandingLogoH, children }: LayoutProps) {
  return (
    <div style={{ minHeight: '100vh', display: 'flex' }}>
      {/* Form panel — left side */}
      <div
        style={{
          width: '40%',
          minWidth: 360,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          background: 'var(--color-bg)',
        }}
      >
        <div style={{ width: '100%', maxWidth: 400 }}>
          {brandingLogoH && (
            <img src={brandingLogoH} alt="" style={{ maxHeight: 40, marginBottom: 24 }} />
          )}
          {children}
        </div>
      </div>

      {/* Image panel — right side */}
      <div
        style={{
          flex: 1,
          position: 'relative',
          background: 'linear-gradient(135deg,#64748b,#94a3b8)',
          overflow: 'hidden',
        }}
      >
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
        {overlayText && (
          <div
            style={{
              position: 'absolute',
              left: '14%',
              top: '40%',
              width: '72%',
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
      </div>
    </div>
  );
}
