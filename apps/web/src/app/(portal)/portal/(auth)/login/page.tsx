export const dynamic = 'force-dynamic';

import { buildContext } from '@/server/http/context';
import { getSystemPortalConfig, getSystemBranding } from '@/server/services/system-settings.service';
import { PortalAuthShell } from './_portal-auth-shell';

export default async function PortalLoginPage() {
  const ctx = buildContext({});
  const [portalConfig, branding] = await Promise.all([
    getSystemPortalConfig(ctx),
    getSystemBranding(ctx),
  ]);

  return <PortalAuthShell portalConfig={portalConfig} branding={branding} />;
}
