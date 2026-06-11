// Onboarding layout — full-screen, no PortalShell nav.
// Overrides the parent portal layout so the wizard renders uncluttered.
import type { ReactNode } from 'react';

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-canvas)' }}>
      {children}
    </div>
  );
}
