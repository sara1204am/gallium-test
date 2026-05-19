import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { anonymizerQueue } from '@/server/queues/anonymizer.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SUPPORTED_ENTITIES = ['beneficiary'] as const;

const submitSchema = z.object({
  entityType: z.enum(SUPPORTED_ENTITIES),
  entityId: z.string().uuid(),
});

export const GET = withAuth(async ({ req, claims }) => {
  if (!claims.roles.includes('super_admin') && !claims.roles.includes('admin')) {
    throw new ForbiddenError();
  }

  const sp = new URL(req.url).searchParams;
  const entityId = sp.get('entityId') ?? undefined;
  const cursor = sp.get('cursor') ?? undefined;

  const where = entityId ? { entityId } : {};
  const take = 50;

  const logs = await prisma.anonymizer_log.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: take + 1,
    cursor: cursor ? { id: cursor } : undefined,
    skip: cursor ? 1 : 0,
  });

  const hasMore = logs.length > take;
  const items = hasMore ? logs.slice(0, take) : logs;

  return json({
    items,
    nextCursor: hasMore ? items[items.length - 1]!.id : null,
  });
});

export const POST = withAuth(async ({ req, claims }) => {
  if (!claims.roles.includes('super_admin')) throw new ForbiddenError();

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const { entityType, entityId } = submitSchema.parse(raw);

  const logEntry = await prisma.anonymizer_log.create({
    data: {
      entityType,
      entityId,
      requestedBy: claims.sub,
      status: 'PENDING',
    },
  });

  const job = await anonymizerQueue.add('anonymize', {
    logId: logEntry.id,
    entityType,
    entityId,
    requestedBy: claims.sub,
  });

  await prisma.anonymizer_log.update({
    where: { id: logEntry.id },
    data: { jobId: job.id },
  });

  return json({ logId: logEntry.id, jobId: job.id }, 202);
});
