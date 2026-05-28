import type { ReactNode } from 'react';

interface LayoutProps {
  imageUrls: string[];
  overlayText: string;
  solidColor: string;
  brandingLogoH: string | null;
  children: ReactNode;
}

export function SolidColorModal({ solidColor, brandingLogoH, children }: LayoutProps) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: solidColor,
      }}
    >
      {/* White card centered */}
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          background: '#ffffff',
          borderRadius: 16,
          padding: 32,
          boxShadow: '0 8px 40px rgba(0,0,0,0.18)',
        }}
      >
        {brandingLogoH && (
          <img src={brandingLogoH} alt="" style={{ maxHeight: 40, marginBottom: 24 }} />
        )}
        {children}
      </div>
    </div>
  );
}
