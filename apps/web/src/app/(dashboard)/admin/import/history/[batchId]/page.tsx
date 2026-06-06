import { ImportBatchDetailClient } from './import-batch-detail-client';

export default async function ImportBatchDetailPage({
  params,
}: {
  params: Promise<{ batchId: string }>;
}) {
  const { batchId } = await params;
  return <ImportBatchDetailClient batchId={batchId} />;
}
