/* Presign a direct (auth-free) download URL for a generated report (MinIO).
   Run: pnpm --filter @ga10/web exec dotenv -e ../../.env -- tsx scripts/presign-report.ts <reportId> */
import { PrismaClient } from '@prisma/client';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

async function main() {
  const id = process.argv[2] ?? 'c2020d2b-00f4-488e-ad02-dd68afadfce1';
  const prisma = new PrismaClient();
  const r = await prisma.generatedReport.findFirst({
    where: { OR: [{ id }, { jobId: id }] },
    select: { id: true, status: true, filePath: true, fileSize: true, output: true },
  });
  console.log('report:', JSON.stringify(r));
  await prisma.$disconnect();
  if (!r?.filePath) { console.log('no filePath — nothing to presign'); return; }

  const s3 = new S3Client({
    region: process.env.MINIO_REGION ?? 'us-east-1',
    endpoint: process.env.MINIO_ENDPOINT ?? 'http://localhost:9200',
    credentials: {
      accessKeyId: process.env.MINIO_ACCESS_KEY ?? '',
      secretAccessKey: process.env.MINIO_SECRET_KEY ?? '',
    },
    forcePathStyle: true,
  });
  const url = await getSignedUrl(
    s3,
    new GetObjectCommand({ Bucket: process.env.MINIO_BUCKET ?? 'ga10-dms', Key: r.filePath }),
    { expiresIn: 3600 },
  );
  console.log('\nPRESIGNED URL (valid 1h):\n' + url);
}

main().catch((e) => { console.error(e); process.exit(1); });
