import { TabsBar } from '../_components/TabsBar';
import { AIReportsClient } from '../_components/ai-reports/AIReportsClient';
import { prisma } from '@/server/prisma';

export const metadata = { title: 'AI Reports — Translation Manager' };
export const dynamic = 'force-dynamic';

export default async function AIReportsPage() {
  const languages = await prisma.translation_language.findMany({
    where: { isActive: true, isBase: false },
    orderBy: { code: 'asc' },
    select: { code: true, name: true },
  });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <TabsBar />
      <AIReportsClient targetLangs={languages} />
    </div>
  );
}
