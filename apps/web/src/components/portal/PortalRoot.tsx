// PortalRoot — the wrapper that every Beneficiary Portal v2 route lives inside.
//
// Renders `<div class="portal-root" data-portal-mode=...>` (the scope the
// portal.css token layer keys off) and mounts the cross-cutting providers:
//   - PortalThemeProvider — light/dark/system mode
//   - ToastProvider       — bottom-right toast stack + useToast()
//
// The `data-portal-mode` attribute is kept in sync with the resolved theme
// mode. To avoid a flash before hydration, the (portal) layout should also
// inline `PORTAL_MODE_INIT` (see PortalThemeProvider) which stamps the same
// attribute pre-paint; this component then takes over on hydration.
'use client';

import { PortalThemeProvider, type PortalModePreference, usePortalTheme } from './PortalThemeProvider';
import { ToastProvider } from './ui/Toast';

interface PortalRootShellProps {
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

/** Inner shell — reads the resolved mode and stamps the attribute. Split out so
 *  it can call `usePortalTheme()` under the provider. */
function PortalRootShell({ className = '', style, children }: PortalRootShellProps) {
  const { mode } = usePortalTheme();
  return (
    <div className={`portal-root ${className}`.trim()} data-portal-mode={mode} style={style}>
      <ToastProvider>{children}</ToastProvider>
    </div>
  );
}

export interface PortalRootProps {
  children: React.ReactNode;
  /** Server-seeded mode preference (e.g. from a cookie). Defaults to 'system'. */
  initialPreference?: PortalModePreference;
  className?: string;
  style?: React.CSSProperties;
}

export function PortalRoot({ children, initialPreference, className, style }: PortalRootProps) {
  return (
    <PortalThemeProvider initialPreference={initialPreference}>
      <PortalRootShell className={className} style={style}>
        {children}
      </PortalRootShell>
    </PortalThemeProvider>
  );
}
