import { ReportDesignerClient } from '@/components/report-designer';
import { env } from '@/server/env';

export const metadata = { title: 'Report Designer — Gallium' };

/**
 * The Report Designer authoring route — a full-page banded-canvas studio.
 * Rebuilds the primitive `reports-builder/[id]/page.tsx` (inline styles,
 * mouse-drag, text/table/chart only) on the Gallium stack: PrimeReact,
 * Tailwind v4, next-intl, TanStack Query, @dnd-kit.
 */
export default async function ReportDesignerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ReportDesignerClient id={id} featureQueryBuilder={env.FEATURE_DYNAMIC_QUERY_BUILDER} />;
}
