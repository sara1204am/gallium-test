import type { ReactNode } from 'react';
import { PortalRoot } from '@/components/portal/PortalRoot';
import { PORTAL_MODE_INIT } from '@/components/portal/PortalThemeProvider';

// Portal layout root — wraps every (portal) route in <PortalRoot> which stamps
// `.portal-root` + `data-portal-mode` so the portal.css token layer is active.
// The inline blocking script avoids a flash before hydration.
export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <>
      {/* Stamp the portal mode before paint (FOUC avoidance). */}
      <script
        dangerouslySetInnerHTML={{ __html: PORTAL_MODE_INIT }}
        suppressHydrationWarning
      />
      <PortalRoot style={{ minHeight: '100vh' }}>{children}</PortalRoot>
    </>
  );
}
