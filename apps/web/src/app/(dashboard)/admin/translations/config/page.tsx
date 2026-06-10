import { prisma } from '@/server/prisma';
import { aiEnv } from '@/server/ai/env';
import { buildContext } from '@/server/http/context';
import { LanguagesService } from '@/server/services/translations/languages.service';
import { TabsBar } from '../_components/TabsBar';
import { ConfigTabs } from '../_components/config/ConfigTabs';

export const metadata = { title: 'Configuration — Translation Manager' };
export const dynamic = 'force-dynamic';

/**
 * Config route — merges the former Languages and Settings pages into a single
 * tab with two internal sub-tabs. The RSC fetches the same data both old pages
 * loaded (language coverage + namespace coverage for Languages; module settings
 * + AI model for Settings) and hands it to the `ConfigTabs` client.
 */
export default async function TranslationsConfigPage() {
  const ctx = buildContext({});
  const service = new LanguagesService(ctx);
  const [coverage, namespaceCoverage, settings] = await Promise.all([
    service.coverageByLanguage(),
    service.coverageByNamespace(),
    prisma.translation_module_settings.findUnique({ where: { id: 'singleton' } }),
  ]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <TabsBar />
      <ConfigTabs
        languages={{
          initialCoverage: coverage.map((c) => ({
            id: c.language.id,
            code: c.language.code,
            name: c.language.name,
            flag: c.language.flag,
            isBase: c.language.isBase,
            isActive: c.language.isActive,
            coverage: c.coverage,
            total: c.total,
            complete: c.complete,
            draft: c.draft,
          })),
          namespaceCoverage,
        }}
        settings={{
          activeModel: aiEnv.AI_MODEL,
          initial: {
            appContext: settings?.appContext ?? null,
            appPreviewUrl: settings?.appPreviewUrl ?? null,
            previewQueryParam: settings?.previewQueryParam ?? '?locale=',
            bootstrapCompleted: settings?.bootstrapCompleted ?? false,
          },
        }}
      />
    </div>
  );
}
