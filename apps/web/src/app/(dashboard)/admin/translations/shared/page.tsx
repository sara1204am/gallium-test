import { TabsBar } from '../_components/TabsBar';
import { SharedClient } from './_SharedClient';
import { SharedService } from '@/server/services/translations/shared.service';
import { buildContext } from '@/server/http/context';

export const metadata = { title: 'Shared — Translation Manager' };
export const dynamic = 'force-dynamic';

export default async function SharedPage() {
  const ctx = buildContext({});
  const groups = await new SharedService(ctx).listGroups();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <TabsBar />
      <SharedClient
        initialGroups={groups.map((g) => ({
          id: g.id,
          name: g.name,
          description: g.description,
          keys: g.keys.map((k) => ({ id: k.id, keyPath: k.keyPath, code: k.code })),
        }))}
      />
    </div>
  );
}
