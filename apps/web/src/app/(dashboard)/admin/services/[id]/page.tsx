import { ServiceDetailClient } from './service-detail-client';

export const dynamic = 'force-dynamic';

export default async function ServiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main style={{ padding: 24 }}>
      <ServiceDetailClient id={id} />
    </main>
  );
}
