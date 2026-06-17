import { DonationItemDetailClient } from './donation-item-detail-client';

export const dynamic = 'force-dynamic';

export default async function DonationItemDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main style={{ padding: 24 }}>
      <DonationItemDetailClient id={id} />
    </main>
  );
}
