import { TabsBar } from '../_components/TabsBar';
import { HistoryClient } from './_HistoryClient';
import { HistoryService } from '@/server/services/translations/history.service';
import { buildContext } from '@/server/http/context';

export const metadata = { title: 'History — Translation Manager' };
export const dynamic = 'force-dynamic';

export default async function HistoryPage() {
  const ctx = buildContext({});
  const { rows, total } = await new HistoryService(ctx).list({ page: 1, pageSize: 50 });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <TabsBar />
      <HistoryClient
        initialRows={rows.map((r) => ({
          ...r,
          date: r.date.toISOString(),
        }))}
        initialTotal={total}
      />
    </div>
  );
}
