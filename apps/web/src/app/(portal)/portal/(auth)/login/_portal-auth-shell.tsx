'use client';

import type { PortalDto } from '@/server/services/system-settings.service';
import type { BrandingDto } from '@/server/services/system-settings.service';
import { SplitCardLayout } from '@/components/portal/PortalAuthLayout';
import { LoginForm } from './login-form';

export interface PortalAuthShellProps {
  portalConfig: PortalDto;
  branding: BrandingDto;
}

export function PortalAuthShell({ portalConfig, branding }: PortalAuthShellProps) {
  const asideProps =
    portalConfig.layout === 'split-card'
      ? {
          gradientFrom: portalConfig.gradientFrom,
          gradientTo: portalConfig.gradientTo,
          imageUrls: portalConfig.imageUrls,
          overlayText: portalConfig.overlayText || null,
          logoUrl: branding.logoH ?? null,
        }
      : undefined;

  return (
    <SplitCardLayout asideProps={asideProps}>
      <LoginForm portalConfig={portalConfig} branding={branding} />
    </SplitCardLayout>
  );
}
