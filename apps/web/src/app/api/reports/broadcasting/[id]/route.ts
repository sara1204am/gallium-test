import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotFoundError, ValidationError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  status: z.enum(['paused', 'cancelled']),
}).strict();

export const GET = withAuth(async ({ params }) => {
  const { id } = await params as { id: string };

  const broadcasting = await prisma.broadcasting.findUnique({
    where: { id },
    include: {
      recipients: {
        select: {
          id: true,
          externalId: true,
          name: true,
          email: true,
          status: true,
          processedAt: true,
          errorMessage: true,
        },
        orderBy: { processedAt: 'asc' },
      },
    },
  });
  if (!broadcasting) throw new NotFoundError('broadcasting_not_found');

  return json(broadcasting);
}, { csrf: false, roles: ['admin', 'superadmin'] });

export const PATCH = withAuth(async ({ req, params }) => {
  const { id } = await params as { id: string };

  const broadcasting = await prisma.broadcasting.findUnique({ where: { id } });
  if (!broadcasting) throw new NotFoundError('broadcasting_not_found');

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await req.json());
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
    throw e;
  }

  const updated = await prisma.broadcasting.update({
    where: { id },
    data: { status: body.status },
  });

  return json(updated);
}, { csrf: true, roles: ['admin', 'superadmin'] });
