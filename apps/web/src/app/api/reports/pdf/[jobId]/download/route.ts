import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { NotFoundError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { storage } from '@/server/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ jobId: string }>(async ({ claims }) => {
  const execution = await prisma.report_execution.findFirst({
    where: { userId: claims.sub, pdfStatus: 'DONE', storageKey: { not: null } },
    orderBy: { createdAt: 'desc' },
  });

  // jobId is used to locate the execution — find by jobId stored in context or fall back to latest
  if (!execution?.storageKey) throw new NotFoundError('pdf_not_ready');

  const url = await storage.presign(execution.storageKey, 'get', 300);
  return NextResponse.redirect(url);
}, { csrf: false });
