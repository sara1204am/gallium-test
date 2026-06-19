import { IndicatorDetailClient } from './indicator-detail-client';

export const dynamic = 'force-dynamic';

export default async function IndicatorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main style={{ padding: 24 }}>
      <IndicatorDetailClient id={id} />
    </main>
  );
}
