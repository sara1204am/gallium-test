import { ActivityDetailClient } from './activity-detail-client';

export const dynamic = 'force-dynamic';

export default async function ActivityDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main style={{ padding: 24 }}>
      <ActivityDetailClient id={id} />
    </main>
  );
}
