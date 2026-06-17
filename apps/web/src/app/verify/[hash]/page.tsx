import { headers } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { TooManyRequestsError } from '@/server/http/errors';
import { VerifyResult } from '@/components/reports/verify/VerifyResult';

interface Props {
  params: Promise<{ hash: string }>;
}

export default async function VerifyPage({ params }: Props) {
  const { hash } = await params;
  const t = await getTranslations('reports.verify');

  const headerStore = await headers();
  const ip =
    headerStore.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    headerStore.get('x-real-ip') ??
    'unknown';

  let rateLimited = false;
  try {
    await consumeRateLimit(redis, { name: 'verify-doc', points: 10, duration: 3600 }, ip);
  } catch (err) {
    if (err instanceof TooManyRequestsError) {
      rateLimited = true;
    }
  }

  if (rateLimited) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6">
        <h1 className="text-2xl font-semibold mb-8">{t('title')}</h1>
        <VerifyResult data={null} rateLimited />
      </div>
    );
  }

  const report = await prisma.generatedReport.findUnique({
    where: { hash },
    select: {
      hash: true,
      createdAt: true,
      signedAt: true,
      filePath: true,
      template: { select: { name: true, verifyMode: true } },
    },
  });

  const data = report
    ? {
        templateName: report.template.name,
        generatedAt: report.createdAt.toISOString(),
        hash: report.hash ?? hash,
        signedAt: report.signedAt?.toISOString() ?? null,
        // §8.5: expose the document only when the template opts into preview mode
        // AND a stored file exists.
        previewAllowed: report.template.verifyMode === 'preview' && Boolean(report.filePath),
      }
    : null;

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6">
      <h1 className="text-2xl font-semibold mb-8">{t('title')}</h1>
      <VerifyResult data={data} />
    </div>
  );
}
