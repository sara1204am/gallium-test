import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { QueueMonitorClient } from './QueueMonitorClient';

export default async function MonitorPage() {
  const t = await getTranslations('reports.admin.monitor');
  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t('title')}</h1>
        <Link
          href="/admin/queues"
          className="flex items-center gap-2 text-sm text-[var(--color-primary)] hover:underline"
        >
          <i className="pi pi-external-link" />
          {t('bullBoardLink')}
        </Link>
      </div>
      <QueueMonitorClient />
    </div>
  );
}
