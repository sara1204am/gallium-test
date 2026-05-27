'use client';

import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { Button } from 'primereact/button';
import { Tooltip } from 'primereact/tooltip';
import { useBugReporterStore } from '@/store/bug-reporter.store';

export function BugReporterFab() {
  const t = useTranslations('bugReporter');
  const pathname = usePathname();
  const isOpen = useBugReporterStore((s) => s.isOpen);
  const open = useBugReporterStore((s) => s.open);

  if (pathname?.startsWith('/admin/bug-reports')) return null;
  if (isOpen) return null;

  return (
    <>
      <Tooltip target=".bug-reporter-fab" content={t('fabTooltip')} position="left" />
      <Button
        icon="pi pi-bug"
        severity="secondary"
        rounded
        raised
        size="small"
        className="bug-reporter-fab fixed bottom-4 right-4 z-50 focus-visible:ring-2"
        aria-label={t('fabAriaLabel')}
        onClick={open}
        type="button"
      />
    </>
  );
}
