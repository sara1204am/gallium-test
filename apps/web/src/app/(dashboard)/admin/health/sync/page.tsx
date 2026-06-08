import type { Metadata } from 'next';
import { HealthSyncClient } from './health-sync-client';

export const metadata: Metadata = { title: 'Sync Health — Gallium' };

// TELE-003 — /admin/health/sync subroute. Reuses the /admin/health chrome
// (fullWidthPage layout, breadcrumb + refresh affordance) for a focused sync
// telemetry panel.
export default function HealthSyncPage() {
  return <HealthSyncClient />;
}
