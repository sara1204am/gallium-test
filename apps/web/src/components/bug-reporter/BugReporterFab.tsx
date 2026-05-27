'use client';

import { Button } from 'primereact/button';
import { Tooltip } from 'primereact/tooltip';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

interface BugReporterFabProps {
  onClick: () => void;
  visible: boolean;
}

export default function BugReporterFab({ onClick, visible }: BugReporterFabProps) {
  const t = useTranslations('bugReporter');
  const pathname = usePathname();

  if (!visible || pathname.startsWith('/admin/bug-reports')) return null;

  return (
    <>
      <Tooltip target=".bug-reporter-fab" />
      <Button
        className="bug-reporter-fab fixed bottom-4 right-4 z-50 shadow-lg !w-12 !h-12 focus-visible:ring-2"
        icon="pi pi-bug"
        size="small"
        severity="secondary"
        rounded
        raised
        onClick={onClick}
        tooltip={t('fabTooltip')}
        aria-label={t('fabAriaLabel')}
      />
    </>
  );
}
