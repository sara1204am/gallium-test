'use client';

// Report Designer — the designer route's client entry.
//
// RD-1. Loads a `report_definition` by id (TanStack Query) and mounts the
// DesignerWorkspace. `id === 'new'` starts a blank report without a fetch.

import { useTranslations } from 'next-intl';
import { useQuery } from '@tanstack/react-query';
import { blankCanvas, getDefinition } from '@/lib/api/report-definition';
import { DesignerWorkspace } from './DesignerWorkspace';

interface ReportDesignerClientProps {
  /** The route param — a definition id, or the literal `'new'`. */
  id: string;
  featureQueryBuilder?: boolean;
}

/**
 * Resolves the report definition for the designer route and renders the
 * workspace. New reports skip the fetch and open a blank canvas.
 */
export function ReportDesignerClient({ id, featureQueryBuilder }: ReportDesignerClientProps) {
  const t = useTranslations('reportDesigner.designer');
  const isNew = id === 'new';

  const query = useQuery({
    queryKey: ['report-definition', id],
    queryFn: () => getDefinition(id),
    enabled: !isNew,
  });

  if (isNew) {
    return (
      <DesignerWorkspace
        definition={null}
        initialCanvas={blankCanvas()}
        featureQueryBuilder={featureQueryBuilder}
      />
    );
  }

  if (query.isPending) {
    return (
      <p className="px-6 py-12 text-center text-[14px] text-[var(--color-muted)]">
        …
      </p>
    );
  }

  if (query.isError || !query.data) {
    return (
      <p className="px-6 py-12 text-center text-[14px] text-[var(--color-danger)]">
        {t('loadError')}
      </p>
    );
  }

  return (
    <DesignerWorkspace
      definition={query.data}
      initialCanvas={query.data.canvas}
      featureQueryBuilder={featureQueryBuilder}
    />
  );
}
