import { prisma } from '@/server/prisma';
import { TabsBar } from './_components/TabsBar';
import { BootstrapGate } from './_components/BootstrapGate';
import { TranslationsClient } from './_components/TranslationsClient';

export const metadata = {
  title: 'Translation Manager',
};

export const dynamic = 'force-dynamic';

/**
 * Translation Manager root page — gates on the bootstrap flag, then renders
 * the client-side editor shell (dashboard + toolbar + table + side panel +
 * all modals). RSC fetches the active languages once so the client doesn't
 * have to round-trip before showing the table column headers.
 */
export default async function TranslationsPage() {
  const settings = await prisma.translation_module_settings.findUnique({
    where: { id: 'singleton' },
    select: { bootstrapCompleted: true },
  });
  if (!settings?.bootstrapCompleted) {
    return <BootstrapGate />;
  }

  const langs = await prisma.translation_language.findMany({
    where: { isActive: true },
    orderBy: [{ isBase: 'desc' }, { code: 'asc' }],
    select: { code: true, name: true, flag: true, isBase: true },
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <TabsBar />
      <TranslationsClient languages={langs} />
    </div>
  );
}
