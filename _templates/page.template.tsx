// Template: App Router page (Server Component)
// Save to: apps/web/src/app/(dashboard)/{{kebab-name}}/page.tsx

import { getTranslations } from 'next-intl/server';
import { getRequestContext } from '@/server/http/context';
import { {{Name}}Service } from '@/server/services/{{name}}.service';
import { {{Name}}List } from './_components/{{Name}}List';

export const dynamic = 'force-dynamic';

export default async function {{Name}}Page({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const t = await getTranslations('{{name}}.list');
  const sp = await searchParams;
  const ctx = await getRequestContext();
  const data = await new {{Name}}Service(ctx).getPaginated({
    page: Number(sp.page) || 1,
    take: 20,
  });

  return (
    <main className="p-6">
      <h1 className="text-2xl font-semibold mb-4">{t('title')}</h1>
      <{{Name}}List initialData={data} />
    </main>
  );
}
