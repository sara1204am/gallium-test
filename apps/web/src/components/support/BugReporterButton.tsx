'use client';

// GA10 Task 3 — floating "Report a Bug" FAB + wizard host.
//
// Renders `SupportBotPanel` (which provides both the closed-state FAB and the
// open-state wizard). The FAB is hidden when the current route is the admin
// review UI (`/admin/bug-reports/*`), per reqs.md:2470. The "hide when wizard
// open" rule is handled inside the panel itself (the panel swaps between FAB
// and wizard based on `state.step`).
//
// This component is intentionally thin: all wizard logic lives in
// `SupportBotPanel` to avoid a duplicate `useSupportBot()` hook instance,
// which would otherwise desync state between FAB and wizard.
import { usePathname } from 'next/navigation';
import { SupportBotPanel } from '@/components/SupportBot/SupportBotPanel';

export function BugReporterButton() {
  const pathname = usePathname() ?? '';
  // Hide on the admin review surface — admins reviewing bug reports do not
  // need a meta-CTA pointing at the same flow.
  if (pathname.startsWith('/admin/bug-reports')) return null;
  return <SupportBotPanel />;
}
