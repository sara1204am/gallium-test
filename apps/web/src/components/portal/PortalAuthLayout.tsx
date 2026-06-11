'use client';

import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Icon, type IconName } from '@/components/portal/ui/Icon';

interface AuthAsideProps {
  gradientFrom?: string;
  gradientTo?: string;
  imageUrls?: string[];
  overlayText?: string | null;
  logoUrl?: string | null;
}

function AuthAside({
  gradientFrom = 'var(--primary)',
  gradientTo = '#172554',
  imageUrls = [],
  overlayText = null,
  logoUrl = null,
}: AuthAsideProps) {
  const t = useTranslations('accessPages.brandPanel.portal');
  const [currentImageIndex, setCurrentImageIndex] = useState(0);

  useEffect(() => {
    if (imageUrls.length <= 1) return;
    const id = setInterval(() => {
      setCurrentImageIndex((i) => (i + 1) % imageUrls.length);
    }, 5000);
    return () => clearInterval(id);
  }, [imageUrls.length]);

  const activeBg = imageUrls.length > 0 && imageUrls[currentImageIndex]
    ? `url(${imageUrls[currentImageIndex]}) center/cover`
    : `linear-gradient(150deg, ${gradientFrom} 0%, ${gradientTo} 100%)`;

  return (
    <div
      className="portal-auth-aside"
      style={{
        background: activeBg,
        color: '#fff',
        padding: '44px 40px',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <div
        aria-hidden
        style={{
          position: 'absolute',
          inset: 0,
          opacity: 0.16,
          background: 'radial-gradient(420px circle at 80% 10%, #fff, transparent 60%)',
          pointerEvents: 'none',
        }}
      />

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, position: 'relative' }}>
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="logo" style={{ height: 36, width: 'auto' }} />
        ) : (
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 9,
              background: 'rgba(255,255,255,0.16)',
              display: 'grid',
              placeItems: 'center',
              fontWeight: 800,
              fontSize: 20,
            }}
            aria-hidden
          >
            G
          </div>
        )}
        <div style={{ fontWeight: 750, fontSize: 17 }}>Gallium</div>
      </div>

      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          position: 'relative',
          maxWidth: 360,
        }}
      >
        <h1
          style={{
            fontSize: 30,
            lineHeight: 1.15,
            letterSpacing: '-0.03em',
            margin: '0 0 14px',
            fontWeight: 750,
            textWrap: 'balance',
          }}
        >
          {t('headline')}
        </h1>
        <p style={{ fontSize: 15, lineHeight: 1.6, opacity: 0.85, margin: 0 }}>
          {t('sub')}
        </p>
        <div style={{ marginTop: 30, display: 'flex', flexDirection: 'column', gap: 13 }}>
          {(
            [
              { text: t('stat1Label'), value: t('stat1Value') },
              { text: t('stat2Label'), value: t('stat2Value') },
              { text: t('stat3Label'), value: t('stat3Value') },
            ] as const
          ).map(({ text, value }) => (
            <div
              key={text}
              style={{ display: 'flex', alignItems: 'center', gap: 11, fontSize: 14, opacity: 0.92 }}
            >
              <span
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 7,
                  background: 'rgba(255,255,255,0.18)',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                <Icon name="check" size={14} />
              </span>
              <span style={{ display: 'flex', gap: 4 }}>
                <span style={{ fontWeight: 700 }}>{value}</span>
                <span>{text}</span>
              </span>
            </div>
          ))}
        </div>
      </div>

      {overlayText && (
        <div
          style={{
            position: 'absolute',
            left: 40,
            bottom: 40,
            right: 40,
            padding: '8px 12px',
            background: 'rgba(0,0,0,0.48)',
            backdropFilter: 'blur(6px)',
            color: '#fff',
            fontStyle: 'italic',
            fontSize: 13,
            textAlign: 'center',
            borderRadius: 4,
          }}
        >
          {overlayText}
        </div>
      )}

      <div style={{ fontSize: 12, opacity: 0.6, position: 'relative' }}>
        © 2026 Gallium Foundation · Beneficiary Portal
      </div>
    </div>
  );
}

// ── SplitCard layout ─────────────────────────────────────────────────────────

export interface SplitCardLayoutProps {
  children: React.ReactNode;
  asideProps?: AuthAsideProps;
}

export function SplitCardLayout({ children, asideProps }: SplitCardLayoutProps) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        gridTemplateColumns: '1fr',
        placeItems: 'center',
        padding: 24,
        background: 'var(--bg-canvas)',
      }}
    >
      <style>{`
        @media (min-width: 920px) {
          .portal-auth-grid {
            grid-template-columns: 1.05fr 1fr !important;
          }
          .portal-auth-aside {
            display: flex !important;
          }
        }
      `}</style>
      <div
        className="portal-auth-grid fade-route"
        style={{
          width: 'min(960px, 100%)',
          display: 'grid',
          gridTemplateColumns: '1fr',
          background: 'var(--bg-primary)',
          borderRadius: 'var(--r-xl)',
          overflow: 'hidden',
          boxShadow: 'var(--shadow-xl)',
          border: '1px solid var(--border)',
        }}
      >
        <div className="portal-auth-aside" style={{ display: 'none' }}>
          <AuthAside {...(asideProps ?? {})} />
        </div>
        <div
          style={{
            padding: '44px 40px',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

// ── CenteredCard layout ──────────────────────────────────────────────────────

export interface CenteredCardLayoutProps {
  /** Lucide icon name rendered in the icon tile. */
  icon: IconName;
  /** Override the tile background (e.g. var(--success) for verified). */
  iconBg?: string;
  title: string;
  children: React.ReactNode;
}

export function CenteredCardLayout({ icon, iconBg, title, children }: CenteredCardLayoutProps) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: 24,
        background: 'var(--bg-canvas)',
      }}
    >
      <div
        className="card card-pad fade-route"
        style={{
          width: 'min(460px, 100%)',
          padding: 40,
          textAlign: 'center',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                background: 'var(--primary)',
                display: 'grid',
                placeItems: 'center',
                fontWeight: 800,
                fontSize: 17,
                color: '#fff',
              }}
              aria-hidden
            >
              G
            </div>
            <span style={{ fontWeight: 700, fontSize: 15, color: 'var(--fg-primary)' }}>Gallium</span>
          </div>
        </div>

        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: 18,
            background: iconBg ?? 'var(--primary-soft)',
            color: iconBg ? '#fff' : 'var(--primary)',
            display: 'grid',
            placeItems: 'center',
            margin: '8px auto 18px',
          }}
        >
          <Icon name={icon} size={30} />
        </div>

        <h2
          style={{
            fontSize: 22,
            fontWeight: 700,
            marginBottom: 10,
            letterSpacing: '-0.015em',
            color: 'var(--fg-primary)',
          }}
        >
          {title}
        </h2>

        {children}
      </div>
    </div>
  );
}
