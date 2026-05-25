// Form Engine — Dashboard route (spec §4).
//
// Thin server wrapper. The section chrome (breadcrumb + H1 + sub-nav) is
// provided by `layout.tsx`; this page only mounts the interactive client
// Dashboard (project overview + components + publish-to-runtime) into the
// content area below the chrome.

import { Dashboard } from '@/components/form-engine/dashboard';

export default function AdminFormEnginePage() {
  return <Dashboard />;
}
