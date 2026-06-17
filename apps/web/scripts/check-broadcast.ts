import { PrismaClient } from '@prisma/client';

async function main() {
  const bcId = process.argv[2] ?? 'e2bce8b9-4c93-4ef3-9e72-63b7c508fcab';
  const prisma = new PrismaClient();
  const rec = await prisma.broadcastRecipient.findFirst({
    where: { broadcastingId: bcId },
    select: { name: true, email: true, status: true, generatedId: true, errorMessage: true },
  });
  const bc = await prisma.broadcasting.findUnique({
    where: { id: bcId }, select: { status: true, sentCount: true, failedCount: true, totalCount: true },
  });
  const gr = await prisma.generatedReport.findFirst({
    where: { requestedBy: `broadcast:${bcId}` }, orderBy: { createdAt: 'desc' },
    select: { id: true, hash: true, status: true, fileSize: true },
  });
  console.log('recipient:', JSON.stringify(rec));
  console.log('broadcast:', JSON.stringify(bc));
  console.log('report:', JSON.stringify(gr));
  if (gr?.hash) console.log(`PUBLIC LINK:\n${process.env.NEXT_PUBLIC_APP_URL}/api/reports/download/public/${gr.hash}`);
  await prisma.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
