import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { getBroadcastDetail, setBroadcastStatus } from '@/server/services/report-broadcasting.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  status: z.enum(['paused', 'cancelled']),
}).strict();

export const GET = withAuth(async ({ params }) => {
  const { id } = await params as { id: string };
  const broadcasting = await getBroadcastDetail(id);
  return json(broadcasting);
}, { csrf: false, roles: ['admin', 'superadmin'] });

export const PATCH = withAuth(async ({ req, params }) => {
  const { id } = await params as { id: string };

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await req.json());
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
    throw e;
  }

  const updated = await setBroadcastStatus(id, body.status);
  return json(updated);
}, { csrf: true, roles: ['admin', 'superadmin'] });
