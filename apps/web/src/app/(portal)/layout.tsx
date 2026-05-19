import type { ReactNode } from 'react';

// Minimal shell for the beneficiary portal. No staff nav, no sidebar — the
// portal is a small set of pages a beneficiary uses to access their own
// records, so the chrome stays out of the way.
export default function PortalLayout({ children }: { children: ReactNode }) {
  return (
    <div style={{ minHeight: '100vh', background: '#f9fafb' }}>{children}</div>
  );
}
