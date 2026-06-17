import { CenterDetailClient } from './center-detail-client';

export const dynamic = 'force-dynamic';

export default async function CenterDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main style={{ padding: 24 }}>
      <CenterDetailClient id={id} />
    </main>
  );
}
