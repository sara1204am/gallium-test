import { TabsBar } from '../_components/TabsBar';
import { HistoryClient } from './_HistoryClient';
import { HistoryService, type ListHistoryFilters } from '@/server/services/translations/history.service';
import { buildContext } from '@/server/http/context';
import { prisma } from '@/server/prisma';
import type { ChangeType } from '@prisma/client';

export const metadata = { title: 'History — Translation Manager' };
export const dynamic = 'force-dynamic';

const CHANGE_TYPES: ChangeType[] = [
  'CREATE',
  'UPDATE',
  'DELETE',
  'IMPORT',
  'AI_GENERATED',
  'REVERT',
  'PUBLISH',
  'RESTORE',
];

const RANGE_DAYS: Record<string, number> = {
  '24h': 1,
  '7d': 7,
  '30d': 30,
};

interface HistorySearchParams {
  range?: string;
  lang?: string;
  type?: string;
}

export default async function HistoryPage({
  searchParams,
}: {
  searchParams: Promise<HistorySearchParams>;
}) {
  const sp = await searchParams;
  const ctx = buildContext({});

  const filters: ListHistoryFilters = { page: 1, pageSize: 50 };
  if (sp.lang) filters.languageCode = sp.lang;
  if (sp.type && (CHANGE_TYPES as string[]).includes(sp.type)) {
    filters.changeType = sp.type as ChangeType;
  }
  const rangeDays = sp.range ? RANGE_DAYS[sp.range] : undefined;
  if (rangeDays !== undefined) {
    const from = new Date();
    from.setDate(from.getDate() - rangeDays);
    filters.dateFrom = from.toISOString();
  }

  const [{ rows, total }, languages] = await Promise.all([
    new HistoryService(ctx).list(filters),
    prisma.translation_language.findMany({
      orderBy: [{ isBase: 'desc' }, { code: 'asc' }],
      select: { code: true, name: true },
    }),
  ]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <TabsBar />
      <HistoryClient
        initialRows={rows.map((r) => ({
          ...r,
          date: r.date.toISOString(),
        }))}
        initialTotal={total}
        languages={languages}
        changeTypes={CHANGE_TYPES}
        activeFilters={{
          range: sp.range ?? 'all',
          lang: sp.lang ?? 'all',
          type: sp.type ?? 'all',
        }}
      />
    </div>
  );
}
