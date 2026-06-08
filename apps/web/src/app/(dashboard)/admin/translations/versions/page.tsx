import { TabsBar } from '../_components/TabsBar';
import { VersionsClient } from './_VersionsClient';
import { VersionsService } from '@/server/services/translations/versions.service';
import { buildContext } from '@/server/http/context';

export const metadata = { title: 'Versions — Translation Manager' };
export const dynamic = 'force-dynamic';

export default async function VersionsPage() {
  const ctx = buildContext({});
  const versions = await new VersionsService(ctx).listVersions();
  const diff = await new VersionsService(ctx).diffSummary();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <TabsBar />
      <VersionsClient
        initialVersions={versions.map((v) => ({
          ...v,
          publishedAt: v.publishedAt ? v.publishedAt.toISOString() : null,
          createdAt: v.createdAt.toISOString(),
        }))}
        pendingDrafts={diff.newKeys + diff.modifiedKeys + diff.deletedKeys}
      />
    </div>
  );
}
