import { ConsentDetailBody } from '@/components/consent/ConsentDetailBody';
import { fullWidthPage } from '@/components/full-width-page';

export default async function ConsentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <main style={fullWidthPage}>
      <ConsentDetailBody id={id} />
    </main>
  );
}
