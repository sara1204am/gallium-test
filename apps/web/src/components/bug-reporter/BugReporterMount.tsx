'use client';

import { BugReporterFab } from './BugReporterFab';
import { BugReporterPanel } from './BugReporterPanel';

export default function BugReporterMount() {
  return (
    <>
      <BugReporterFab />
      <BugReporterPanel />
    </>
  );
}
