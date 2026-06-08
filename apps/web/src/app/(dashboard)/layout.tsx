import type { ReactNode } from 'react';
import { AppShell } from '@/components/AppShell';
import { PageTrackingMount } from '@/components/tracking/PageTrackingMount';
import { ConsoleCaptureMount } from '@/components/tracking/ConsoleCaptureMount';
import BugReporterMount from '@/components/bug-reporter/BugReporterMount';
import { AssistantWidget } from '@/components/ai/assistant/AssistantWidget';

interface DashboardLayoutProps {
  children: ReactNode;
  /**
   * `@modal` parallel-route slot. Renders modal route interceptors
   * (`@modal/(.)…`) as an overlay sibling of the page content; empty by
   * default (`@modal/default.tsx` returns `null`).
   */
  modal: ReactNode;
}

export default function DashboardLayout({ children, modal }: DashboardLayoutProps) {
  return (
    <AppShell>
      {children}
      {modal}
      <PageTrackingMount />
      <ConsoleCaptureMount />
      <BugReporterMount />
      <AssistantWidget />
    </AppShell>
  );
}
