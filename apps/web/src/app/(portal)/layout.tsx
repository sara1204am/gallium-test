import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { PortalRoot } from '@/components/portal/PortalRoot';
import { PORTAL_MODE_INIT } from '@/components/portal/PortalThemeProvider';

// Portal layout root — wraps every (portal) route in <PortalRoot> which stamps
// `.portal-root` + `data-portal-mode` so the portal.css token layer is active.
// The inline blocking script avoids a flash before hydration.
export default async function PortalLayout({ children }: { children: ReactNode }) {
  // CRIT-4: carry the per-request CSP nonce so this blocking inline script is
  // not rejected by `script-src 'nonce-…' 'strict-dynamic'` in production.
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <>
      {/* Stamp the portal mode before paint (FOUC avoidance). */}
      <script
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: PORTAL_MODE_INIT }}
        suppressHydrationWarning
      />
      <PortalRoot style={{ minHeight: '100vh' }}>{children}</PortalRoot>
    </>
  );
}
