import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { TooManyRequestsError } from '@/server/http/errors';
import type { ParameterDef } from '@ga10/shared';
import PublicReportViewer from './PublicReportViewer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface PublicReportConfig {
  isPublic: boolean;
  publicSlug?: string;
  paramsLocked?: boolean;
  showWatermark?: boolean;
  requireCaptcha?: boolean;
  rateLimitPerIp?: number;
  globalRateLimit?: number;
  expiresAt?: string;
  hiddenFields?: string[];
}

function getClientIp(headersList: Awaited<ReturnType<typeof headers>>): string {
  return (
    headersList.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    headersList.get('x-real-ip') ??
    'unknown'
  );
}

export default async function PublicReportPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const headersList = await headers();
  const ip = getClientIp(headersList);

  const template = await prisma.reportTemplate.findFirst({
    where: { slug, isPublished: true },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      parameters: true,
      publicConfig: true,
    },
  });

  if (!template) notFound();

  const publicConfig = (template.publicConfig as unknown as PublicReportConfig | null) ?? null;

  if (!publicConfig?.isPublic) notFound();

  if (publicConfig.expiresAt && new Date(publicConfig.expiresAt) < new Date()) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8 text-center">
        <p className="text-muted-foreground text-lg">This report is no longer available.</p>
      </div>
    );
  }

  // Rate limiting: per IP
  const ipLimit = publicConfig.rateLimitPerIp ?? 10;
  let rateLimited = false;
  try {
    await consumeRateLimit(redis, { name: `pub-report:${slug}`, points: ipLimit, duration: 3600 }, ip);
  } catch (e) {
    if (e instanceof TooManyRequestsError) rateLimited = true;
    else throw e;
  }

  // Rate limiting: global per report
  const globalLimit = publicConfig.globalRateLimit ?? Number(process.env.MAX_PUBLIC_REPORTS_PER_HOUR ?? 100);
  let globalRateLimited = false;
  if (!rateLimited) {
    try {
      await consumeRateLimit(redis, { name: `pub-report-global:${slug}`, points: globalLimit, duration: 3600 }, 'global');
    } catch (e) {
      if (e instanceof TooManyRequestsError) globalRateLimited = true;
      else throw e;
    }
  }

  const paramDefs = (template.parameters as unknown as ParameterDef[]) ?? [];

  return (
    <PublicReportViewer
      templateId={template.id}
      templateName={template.name}
      slug={slug}
      description={template.description ?? undefined}
      paramDefs={paramDefs}
      paramsLocked={publicConfig.paramsLocked ?? false}
      showWatermark={publicConfig.showWatermark ?? false}
      requireCaptcha={publicConfig.requireCaptcha ?? false}
      rateLimited={rateLimited || globalRateLimited}
    />
  );
}
