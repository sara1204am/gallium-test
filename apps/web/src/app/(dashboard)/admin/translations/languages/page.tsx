import { TabsBar } from '../_components/TabsBar';
import { LanguagesClient } from './_LanguagesClient';
import { LanguagesService } from '@/server/services/translations/languages.service';
import { buildContext } from '@/server/http/context';

export const metadata = { title: 'Languages — Translation Manager' };
export const dynamic = 'force-dynamic';

export default async function LanguagesPage() {
  const ctx = buildContext({});
  const service = new LanguagesService(ctx);
  const [coverage, namespaceCoverage] = await Promise.all([
    service.coverageByLanguage(),
    service.coverageByNamespace(),
  ]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <TabsBar />
      <LanguagesClient
        initialCoverage={coverage.map((c) => ({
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
        }))}
        namespaceCoverage={namespaceCoverage}
      />
    </div>
  );
}
