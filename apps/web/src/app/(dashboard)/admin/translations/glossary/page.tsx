import { prisma } from '@/server/prisma';
import { TabsBar } from '../_components/TabsBar';
import { GlossaryClient } from '../_components/glossary/GlossaryClient';

export const metadata = { title: 'Glossary — Translation Manager' };
export const dynamic = 'force-dynamic';

export default async function GlossaryPage() {
  const languages = await prisma.translation_language.findMany({
    where: { isActive: true },
    orderBy: [{ isBase: 'desc' }, { code: 'asc' }],
    select: { code: true, name: true, flag: true, isBase: true },
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <TabsBar />
      <GlossaryClient languages={languages} />
    </div>
  );
}
