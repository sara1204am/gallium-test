// PortalAuthLayout — the two-variant auth shell.
//
// SplitCard: left brand panel (primary→navy gradient, logo, tagline, value props)
//            + right form panel (centered). Prototype: AuthLayout in screens-auth.jsx.
// CenteredCard: single centered card for simple status screens (check-email,
//               verify, forgot, reset). Prototype: CenteredCard in screens-auth.jsx.
//
// Responsive: below 920px the aside collapses; the card becomes single-column.
// Uses only portal CSS custom properties (no --g-* vars).
import { Icon, type IconName } from '@/components/portal/ui/Icon';

// ── Brand aside ─────────────────────────────────────────────────────────────

const VALUE_PROPS = [
  'Track your forms and deadlines',
  'Upload documents securely',
  'Chat with your assistant anytime',
] as const;

function AuthAside() {
  return (
    <div
      className="portal-auth-aside"
      style={{
        background: 'linear-gradient(150deg, var(--primary) 0%, #1e40af 55%, #172554 100%)',
        color: '#fff',
        padding: '44px 40px',
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* radial highlight */}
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

      {/* Logo mark */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, position: 'relative' }}>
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
        <div style={{ fontWeight: 750, fontSize: 17 }}>Gallium</div>
      </div>

      {/* Tagline + value props */}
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
          Your support, all in one place.
        </h1>
        <p style={{ fontSize: 15, lineHeight: 1.6, opacity: 0.85, margin: 0 }}>
          Manage your documents, forms and appointments, and reach your team — whenever you need to.
        </p>
        <div style={{ marginTop: 30, display: 'flex', flexDirection: 'column', gap: 13 }}>
          {VALUE_PROPS.map((text) => (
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
              {text}
            </div>
          ))}
        </div>
      </div>

      <div style={{ fontSize: 12, opacity: 0.6, position: 'relative' }}>
        © 2026 Gallium Foundation · Beneficiary Portal
      </div>
    </div>
  );
}

// ── SplitCard layout ─────────────────────────────────────────────────────────

export interface SplitCardLayoutProps {
  children: React.ReactNode;
}

export function SplitCardLayout({ children }: SplitCardLayoutProps) {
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
      {/* Responsive: single-col on mobile */}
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
        {/* Aside hidden below 920px */}
        <div className="portal-auth-aside" style={{ display: 'none' }}>
          <AuthAside />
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
        {/* Logo mark */}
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

        {/* Icon tile */}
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
