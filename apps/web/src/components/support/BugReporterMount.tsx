'use client';

// GA10 Task 3 — dynamic mount for the bug-reporter FAB + wizard.
// `ssr: false` avoids hydration mismatch (the FAB depends on
// `usePathname()` and pulls in `html2canvas` / `MediaRecorder` only on
// the client).
import dynamic from 'next/dynamic';

const BugReporterButton = dynamic(
  () => import('./BugReporterButton').then((m) => m.BugReporterButton),
  { ssr: false },
);

export default BugReporterButton;
