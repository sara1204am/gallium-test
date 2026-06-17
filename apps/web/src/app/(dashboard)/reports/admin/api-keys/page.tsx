import { getTranslations } from 'next-intl/server';
import ApiKeysPanel from './ApiKeysPanel';

export default async function ApiKeysPage() {
  const t = await getTranslations('reports.admin.apiKeys');
  return (
    <div className="p-6">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground mt-1 text-sm">{t('subtitle')}</p>
      <div className="mt-6">
        <ApiKeysPanel />
      </div>
    </div>
  );
}
