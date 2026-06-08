import { prisma } from '@/server/prisma';
import { aiEnv } from '@/server/ai/env';
import { TabsBar } from '../_components/TabsBar';
import { SettingsForm } from '../_components/settings/SettingsForm';

export const metadata = { title: 'Settings — Translation Manager' };
export const dynamic = 'force-dynamic';

export default async function TranslationsSettingsPage() {
  const settings = await prisma.translation_module_settings.findUnique({
    where: { id: 'singleton' },
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <TabsBar />
      <SettingsForm
        activeModel={aiEnv.AI_MODEL}
        initial={{
          appContext: settings?.appContext ?? null,
          appPreviewUrl: settings?.appPreviewUrl ?? null,
          previewQueryParam: settings?.previewQueryParam ?? '?locale=',
          bootstrapCompleted: settings?.bootstrapCompleted ?? false,
        }}
      />
    </div>
  );
}
