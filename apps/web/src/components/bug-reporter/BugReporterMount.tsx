'use client';

import dynamic from 'next/dynamic';

const BugReporterPanel = dynamic(() => import('./BugReporterPanel'), { ssr: false });

export default function BugReporterMount() {
  return <BugReporterPanel />;
}
