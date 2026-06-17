'use client';

import { useTranslations } from 'next-intl';
import { usePathname } from 'next/navigation';
import { Button } from 'primereact/button';
import { useBugReporterStore } from '@/store/bug-reporter.store';
import { useFabDockStore } from '@/store/fab-dock.store';

export function BugReporterFab() {
  const t = useTranslations('bugReporter');
  const pathname = usePathname();
  const isOpen = useBugReporterStore((s) => s.isOpen);
  const open = useBugReporterStore((s) => s.open);
  const collapsed = useFabDockStore((s) => s.collapsed);

  if (pathname?.startsWith('/admin/bug-reports')) return null;
  if (isOpen) return null;
  if (collapsed) return null;

  return (
    <Button
      icon="pi pi-megaphone"
      rounded
      raised
      className="bug-reporter-fab fixed z-50 focus-visible:ring-2 shadow-lg"
      aria-label={t('fabAriaLabel')}
      tooltip={t('fabTooltip')}
      tooltipOptions={{ position: 'left' }}
      onClick={open}
      type="button"
    />
  );
}
